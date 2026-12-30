import { addDoc, collection, deleteDoc, doc, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, Timestamp, updateDoc, where, writeBatch, type QueryConstraint } from "firebase/firestore";
import { auth, db } from "@/services/firebaseConfig";
import { noticeItems } from "@/pedidos/notice";
import {
  PRINT_AGENTS_COLLECTION,
  PRINT_JOBS_COLLECTION,
  sanitizePrintAgent,
  sanitizePrintJob,
  testJobItems,
  type PrintAgentInfo,
  type PrintJob,
} from "@/pedidos/printJobs";
import { PRINT_AGENT_COMMANDS_COLLECTION, sanitizePrinterCommand, toRemote, type PrinterCommand, type RemotePrinter } from "@/pedidos/agentPrinters";

// Fila de impressão das comandas e os computadores com o programa de impressão.
// As regras (firestore.rules) conferem pedidos.ver / pedidos.imprimir.

/** Manda uma comanda de teste para a fila (o programa do pub imprime). */
export async function sendTestJob(sector: string): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error("Sem login");
  const ref = await addDoc(collection(db, PRINT_JOBS_COLLECTION), {
    kind: "teste",
    sector,
    comanda: "000",
    table: "Teste",
    waiter: (user.displayName || user.email || "Admin").split(/[ @]/)[0],
    items: testJobItems(sector),
    status: "pendente",
    attempts: 0,
    createdAt: serverTimestamp(),
    createdBy: user.uid,
    createdByName: user.displayName || user.email || "Admin",
  });
  return ref.id;
}

/** Aviso escrito no site: um papel em cada setor escolhido (todos ou nenhum). */
export async function sendNotice(text: string, sectors: string[]): Promise<void> {
  const me = who();
  const items = noticeItems(text);
  if (items.length < 2 || !sectors.length) throw new Error("Aviso vazio.");
  const batch = writeBatch(db);
  for (const sector of sectors)
    batch.set(doc(collection(db, PRINT_JOBS_COLLECTION)), {
      kind: "comanda",
      notice: true,
      sector,
      items,
      status: "pendente",
      attempts: 0,
      createdAt: serverTimestamp(),
      createdBy: me.uid,
      createdByName: me.name,
    });
  await batch.commit();
}

const who = () => {
  const user = auth.currentUser;
  if (!user) throw new Error("Sem login");
  return { uid: user.uid, name: user.displayName || user.email || "Admin" };
};

/** Cancela no site o que ainda não saiu (aguardando ou com erro). As regras recusam se já estiver imprimindo. */
export async function cancelJob(jobId: string): Promise<void> {
  const me = who();
  await updateDoc(doc(db, PRINT_JOBS_COLLECTION, jobId), {
    status: "cancelado",
    canceledBy: me.uid,
    canceledByName: me.name,
    canceledAt: serverTimestamp(),
  });
}

/**
 * Reenvia: cria um pedido novo com o mesmo conteúdo (o original fica no
 * histórico). A comanda sai marcada como REENVIO.
 */
export async function resendJob(job: PrintJob): Promise<string> {
  const me = who();
  const optional = Object.fromEntries((["comanda", "table", "waiter", "notes"] as const).filter((k) => job[k]).map((k) => [k, job[k]]));
  const ref = await addDoc(collection(db, PRINT_JOBS_COLLECTION), {
    kind: job.kind,
    sector: job.sector,
    ...optional,
    items: job.items,
    // Conta para o cliente: reenvia as linhas da conta junto
    ...(job.bill?.length ? { bill: job.bill } : {}),
    ...(job.contaId ? { contaId: job.contaId } : {}),
    ...(job.notice ? { notice: true } : {}),
    status: "pendente",
    attempts: 0,
    createdAt: serverTimestamp(),
    createdBy: me.uid,
    createdByName: me.name,
    resentFrom: job.resentFrom ?? job.id,
  });
  return ref.id;
}

/**
 * Pedidos de impressão de um período (mais novos primeiro), ao vivo. Filtro e
 * ordem no mesmo campo: não precisa de índice composto.
 */
export function subscribeJobsBetween(startMs: number, endMs: number | null, max: number, onData: (jobs: PrintJob[]) => void, onError: (e: Error) => void) {
  const parts: QueryConstraint[] = [where("createdAt", ">=", Timestamp.fromMillis(startMs))];
  if (endMs !== null) parts.push(where("createdAt", "<", Timestamp.fromMillis(endMs)));
  const q = query(collection(db, PRINT_JOBS_COLLECTION), ...parts, orderBy("createdAt", "desc"), limit(max));
  return onSnapshot(q, (snap) => onData(snap.docs.map((d) => sanitizePrintJob(d.id, d.data({ serverTimestamps: "estimate" })))), onError);
}

/** O que ainda não saiu (aguardando, imprimindo ou com erro), de qualquer dia, ao vivo. */
export function subscribeOpenJobs(max: number, onData: (jobs: PrintJob[]) => void, onError: (e: Error) => void) {
  const q = query(collection(db, PRINT_JOBS_COLLECTION), where("status", "in", ["pendente", "imprimindo", "erro"]), limit(max));
  return onSnapshot(q, (snap) => onData(snap.docs.map((d) => sanitizePrintJob(d.id, d.data({ serverTimestamps: "estimate" })))), onError);
}

/** Cancela vários de uma vez; devolve quantos deram certo. */
export async function cancelJobs(ids: string[]): Promise<{ ok: number; failed: number }> {
  const results = await Promise.allSettled(ids.map((id) => cancelJob(id)));
  const ok = results.filter((r) => r.status === "fulfilled").length;
  return { ok, failed: results.length - ok };
}

/** Computadores com o programa de impressão (sinal de vida), ao vivo. */
export function subscribeAgents(onData: (agents: PrintAgentInfo[]) => void, onError: (e: Error) => void) {
  return onSnapshot(
    collection(db, PRINT_AGENTS_COLLECTION),
    (snap) => onData(snap.docs.map((d) => sanitizePrintAgent(d.id, d.data({ serverTimestamps: "estimate" })))),
    onError,
  );
}

/** Pedidos de mudança de impressoras ainda não aplicados (por computador), ao vivo. */
export function subscribeAgentCommands(onData: (commands: Record<string, PrinterCommand>) => void, onError: (e: Error) => void) {
  return onSnapshot(
    collection(db, PRINT_AGENT_COMMANDS_COLLECTION),
    (snap) => {
      const out: Record<string, PrinterCommand> = {};
      for (const d of snap.docs) {
        const cmd = sanitizePrinterCommand(d.data({ serverTimestamps: "estimate" }));
        if (cmd) out[d.id] = cmd;
      }
      onData(out);
    },
    onError,
  );
}

/** Manda para o computador a lista de impressoras desejada (o programa aplica sozinho). */
export async function sendPrinterCommand(agentId: string, change: { baseKey: string; printers: RemotePrinter[]; paused: boolean; by: string }): Promise<void> {
  await setDoc(doc(db, PRINT_AGENT_COMMANDS_COLLECTION, agentId), {
    baseKey: change.baseKey,
    printers: change.printers.map(toRemote),
    paused: change.paused,
    by: change.by.slice(0, 60),
    sentAt: serverTimestamp(),
  });
}

/** Desiste do pedido de mudança que o computador ainda não aplicou. */
export async function cancelPrinterCommand(agentId: string): Promise<void> {
  await deleteDoc(doc(db, PRINT_AGENT_COMMANDS_COLLECTION, agentId));
}

/** Tira da lista um computador desligado (se o programa abrir de novo, ele volta sozinho). */
export async function forgetAgent(agentId: string): Promise<void> {
  await deleteDoc(doc(db, PRINT_AGENTS_COLLECTION, agentId));
}
