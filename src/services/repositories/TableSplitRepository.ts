import { collection, deleteDoc, doc, onSnapshot, orderBy, query, runTransaction, serverTimestamp, Timestamp, where } from "firebase/firestore";
import { db } from "@/services/firebaseConfig";
import { COMANDAS } from "./ComandaRepository";
import { mergePayments, type TablePayment } from "@/pedidos/tablePay";
import { DIVISOES_MESA, sanitizeTableSplit, tableSplitId, type TableSplit, type TableSplitDoc } from "@/pedidos/tableSplit";

// Divisão da mesa (Lançar → Dividir conta). As regras (firestore.rules) deixam
// o garçom (pedidos.lancar) mandar e quem fecha (pedidos.fechar) ler e apagar.

/** Sem campos `undefined` (o Firestore recusa). */
const plain = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** A conta fechou enquanto a divisão esperava para ir: não há mais o que mandar. */
export class SplitClosedError extends Error {}

/**
 * Grava a divisão destas comandas, juntando com o que outro aparelho recebeu na
 * mesma conta (`base` = os pagamentos que os dois já conheciam). `replaces`:
 * divisões destas comandas que ela substitui (a conta mudou de comandas); os
 * pagamentos delas entram aqui, menos os já vistos (`seen`) e apagados neste aparelho. Numa transação: dois garçons ao mesmo tempo não
 * se apagam, e sem internet dá erro na hora (a tela tenta de novo sozinha).
 */
export async function sendTableSplit(data: TableSplitDoc, { base = [], replaces = [], seen = [] }: { base?: string[]; replaces?: string[]; seen?: string[] } = {}): Promise<{ id: string; payments: TablePayment[] }> {
  const id = tableSplitId(data.comandaIds, data.emptyNumbers);
  const old = [...new Set(replaces)].filter((x) => x !== id);
  return runTransaction(db, async (tx) => {
    const comandas = await Promise.all(data.comandaIds.map((c) => tx.get(doc(db, COMANDAS, c))));
    if (comandas.some((c) => !c.exists() || c.data().status !== "aberta")) throw new SplitClosedError("A conta já foi fechada.");
    let payments = data.payments;
    const olds = [];
    for (const x of [id, ...old]) {
      const snap = await tx.get(doc(db, DIVISOES_MESA, x));
      if (!snap.exists()) continue;
      if (x !== id) olds.push(snap.ref);
      const there = sanitizeTableSplit(x, snap.data()).payments;
      // Da que está sendo substituída só entra o que falta: nada daqui sai por causa dela
      payments = x === id ? mergePayments(payments, there, base) : mergePayments(payments, there.filter((p) => !seen.includes(p.id)), []);
    }
    tx.set(doc(db, DIVISOES_MESA, id), { ...plain({ ...data, payments }), sentAt: serverTimestamp() });
    olds.forEach((ref) => tx.delete(ref));
    return { id, payments };
  });
}

/**
 * As divisões que citam esta comanda, ao vivo (a mais nova primeiro).
 * `fromServer` falso: é o que o aparelho lembrava, pode estar velho.
 */
export function subscribeTableSplits(comandaId: string, onData: (list: TableSplit[], fromServer: boolean) => void, onError: (e: Error) => void): () => void {
  return onSnapshot(
    query(collection(db, DIVISOES_MESA), where("comandaIds", "array-contains", comandaId)),
    { includeMetadataChanges: true },
    (snap) => onData(snap.docs.map((d) => sanitizeTableSplit(d.id, d.data({ serverTimestamps: "estimate" }))).sort((a, b) => (b.sentAt ?? 0) - (a.sentAt ?? 0)), !snap.metadata.fromCache),
    onError,
  );
}

/** Todas as divisões de um dia para cá (aviso no Ao vivo). */
export function subscribeRecentTableSplits(onData: (list: TableSplit[]) => void, onError: (e: Error) => void): () => void {
  return onSnapshot(
    query(collection(db, DIVISOES_MESA), where("sentAt", ">=", Timestamp.fromMillis(Date.now() - 24 * 3_600_000)), orderBy("sentAt", "desc")),
    (snap) => onData(snap.docs.map((d) => sanitizeTableSplit(d.id, d.data({ serverTimestamps: "estimate" })))),
    onError,
  );
}

export async function deleteTableSplit(id: string): Promise<void> {
  await deleteDoc(doc(db, DIVISOES_MESA, id));
}
