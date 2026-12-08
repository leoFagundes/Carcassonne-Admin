import { addDoc, collection, deleteDoc, doc, limit, onSnapshot, query, runTransaction, serverTimestamp, setDoc, where } from "firebase/firestore";
import { auth, db } from "@/services/firebaseConfig";
import { CLOSING_RULES_DOC, sanitizeClosingRules, type ClosingRules } from "@/pedidos/closingRules";
import { PEDIDOS_CONFIG_COLLECTION } from "@/pedidos/config";
import { billFallbackItems, CONTAS, MAX_COMANDAS_PER_CONTA, sanitizeConta, type Conta, type ContaDoc } from "@/pedidos/contas";
import { sanitizeComanda, type Comanda } from "@/pedidos/orders";
import { PRINT_JOBS_COLLECTION, type BillPrintRow } from "@/pedidos/printJobs";
import type { CashMethod } from "@/caixa/types";
import CashRepository from "./CashRepository";
import { COMANDAS, COMANDAS_ABERTAS, TREINO } from "./ComandaRepository";

// Fechar a conta (Pedidos, etapa 3). As regras (firestore.rules) conferem quem
// fecha (pedidos.fechar) e quem dá desconto (pedidos.desconto); o cálculo é o
// da tela (src/pedidos/bill.ts), gravado congelado na conta.

/** Sem campos `undefined` (o Firestore recusa). */
const plain = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const me = () => {
  const user = auth.currentUser;
  if (!user) throw new Error("Sem login");
  return { uid: user.uid, name: user.displayName || user.email || "Admin" };
};

/** Regras do fechamento (entrada, serviço, consumo, combos), ao vivo. */
export function subscribeClosingRules(onData: (r: ClosingRules) => void, onError: (e: Error) => void): () => void {
  return onSnapshot(doc(db, PEDIDOS_CONFIG_COLLECTION, CLOSING_RULES_DOC), (snap) => onData(sanitizeClosingRules(snap.exists() ? snap.data() : undefined)), onError);
}

export async function saveClosingRules(rules: ClosingRules): Promise<void> {
  await setDoc(doc(db, PEDIDOS_CONFIG_COLLECTION, CLOSING_RULES_DOC), plain(sanitizeClosingRules(rules)));
}

/**
 * Fecha a conta numa transação: confere que cada comanda segue aberta e sem
 * pedido novo desde o cálculo, grava a conta e fecha as comandas. Depois tira
 * os ponteiros de "comanda aberta" (cada um numa escrita; se falhar, o ponteiro
 * para comanda fechada já é ignorado).
 */
export async function closeConta(input: { comandas: Comanda[]; doc: Omit<ContaDoc, "closedBy" | "closedByName"> }): Promise<string> {
  const user = me();
  if (!input.comandas.length) throw new Error("Nenhuma comanda para fechar.");
  if (input.comandas.length > MAX_COMANDAS_PER_CONTA) throw new Error(`No máximo ${MAX_COMANDAS_PER_CONTA} comandas numa conta.`);

  const contaId = await runTransaction(db, async (tx) => {
    for (const c of input.comandas) {
      const snap = await tx.get(doc(db, COMANDAS, c.id));
      const now = snap.exists() ? sanitizeComanda(snap.id, snap.data()) : null;
      if (!now || now.status !== "aberta") throw new Error(`A comanda ${c.number} já foi fechada.`);
      if (now.orderCount !== c.orderCount) throw new Error(`Chegou pedido novo na comanda ${c.number}. Confira a conta antes de fechar.`);
    }
    const ref = doc(collection(db, CONTAS));
    tx.set(ref, { ...plain(input.doc), treino: TREINO, closedAt: serverTimestamp(), closedBy: user.uid, closedByName: user.name });
    for (const c of input.comandas) {
      tx.update(doc(db, COMANDAS, c.id), { status: "fechada", closedAt: serverTimestamp(), closedBy: user.uid, closedByName: user.name, contaId: ref.id });
    }
    return ref.id;
  });

  await Promise.allSettled(input.comandas.map((c) => deleteDoc(doc(db, COMANDAS_ABERTAS, c.key))));
  return contaId;
}

/** Manda a conta para a impressora do setor escolhido (treino sai como TESTE). */
export async function printConta(input: { sector: string; numbers: number[]; tables: number[]; rows: BillPrintRow[]; contaId?: string }): Promise<string> {
  const user = me();
  const ref = await addDoc(collection(db, PRINT_JOBS_COLLECTION), {
    kind: "teste",
    sector: input.sector,
    comanda: input.numbers.join(", "),
    table: [...new Set(input.tables)].join(", "),
    items: billFallbackItems(input.rows),
    bill: plain(input.rows),
    ...(input.contaId ? { contaId: input.contaId } : {}),
    status: "pendente",
    attempts: 0,
    createdAt: serverTimestamp(),
    createdBy: user.uid,
    createdByName: user.name,
  });
  return ref.id;
}

/** Contas de um dia de trabalho ("AAAA-MM-DD"), ao vivo (mais nova primeiro).
 * Igualdade num campo só: não precisa de índice composto; a ordem é feita aqui. */
export function subscribeContasOfDay(date: string, onData: (c: Conta[]) => void, onError: (e: Error) => void, max = 500): () => void {
  return onSnapshot(
    query(collection(db, CONTAS), where("workday", "==", date), limit(max)),
    (snap) => {
      const list = snap.docs.map((d) => sanitizeConta(d.id, d.data({ serverTimestamps: "estimate" })));
      onData(list.sort((a, b) => (b.closedAt ?? Infinity) - (a.closedAt ?? Infinity)));
    },
    onError,
  );
}

/** Formas de pagamento ativas do Caixa (mesmos ids, para o Caixa somar depois), ao vivo. */
export function subscribePaymentMethods(onData: (m: CashMethod[]) => void, onError: (e: Error) => void): () => void {
  return CashRepository.subscribeSettings((s) => onData(s.methods.filter((m) => m.active).sort((a, b) => a.order - b.order)), onError);
}
