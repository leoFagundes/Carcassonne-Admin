import { addDoc, collection, doc, limit, onSnapshot, orderBy, query, serverTimestamp, updateDoc } from "firebase/firestore";
import { auth, db } from "@/services/firebaseConfig";
import {
  PRINT_AGENTS_COLLECTION,
  PRINT_JOBS_COLLECTION,
  sanitizePrintAgent,
  sanitizePrintJob,
  testJobItems,
  type PrintAgentInfo,
  type PrintJob,
} from "@/pedidos/printJobs";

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
    status: "pendente",
    attempts: 0,
    createdAt: serverTimestamp(),
    createdBy: me.uid,
    createdByName: me.name,
    resentFrom: job.resentFrom ?? job.id,
  });
  return ref.id;
}

/** Os últimos pedidos de impressão, ao vivo (mais novos primeiro). */
export function subscribeRecentJobs(count: number, onData: (jobs: PrintJob[]) => void, onError: (e: Error) => void) {
  const q = query(collection(db, PRINT_JOBS_COLLECTION), orderBy("createdAt", "desc"), limit(count));
  // Pedido recém-criado aparece já (com a hora ainda vazia) enquanto o servidor grava
  return onSnapshot(q, { includeMetadataChanges: false }, (snap) => onData(snap.docs.map((d) => sanitizePrintJob(d.id, d.data({ serverTimestamps: "estimate" })))), onError);
}

/** Computadores com o programa de impressão (sinal de vida), ao vivo. */
export function subscribeAgents(onData: (agents: PrintAgentInfo[]) => void, onError: (e: Error) => void) {
  return onSnapshot(
    collection(db, PRINT_AGENTS_COLLECTION),
    (snap) => onData(snap.docs.map((d) => sanitizePrintAgent(d.id, d.data({ serverTimestamps: "estimate" })))),
    onError,
  );
}
