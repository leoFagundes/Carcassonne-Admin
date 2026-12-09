import { collection, deleteDoc, doc, onSnapshot, query, serverTimestamp, setDoc, where } from "firebase/firestore";
import { db } from "@/services/firebaseConfig";
import { DIVISOES_MESA, sanitizeTableSplit, tableSplitId, type TableSplit, type TableSplitDoc } from "@/pedidos/tableSplit";

// Divisão da mesa (Calculadora → fechamento). As regras (firestore.rules)
// deixam o garçom (pedidos.lancar) mandar e quem fecha (pedidos.fechar) apagar.

/** Sem campos `undefined` (o Firestore recusa). */
const plain = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** Grava (ou substitui) a divisão destas comandas. */
export async function sendTableSplit(data: TableSplitDoc): Promise<string> {
  const id = tableSplitId(data.comandaIds, data.emptyNumbers);
  await setDoc(doc(db, DIVISOES_MESA, id), { ...plain(data), sentAt: serverTimestamp() });
  return id;
}

/** As divisões que citam esta comanda, ao vivo (a mais nova primeiro). */
export function subscribeTableSplits(comandaId: string, onData: (list: TableSplit[]) => void, onError: (e: Error) => void): () => void {
  return onSnapshot(
    query(collection(db, DIVISOES_MESA), where("comandaIds", "array-contains", comandaId)),
    (snap) => onData(snap.docs.map((d) => sanitizeTableSplit(d.id, d.data({ serverTimestamps: "estimate" }))).sort((a, b) => (b.sentAt ?? 0) - (a.sentAt ?? 0))),
    onError,
  );
}

export async function deleteTableSplit(id: string): Promise<void> {
  await deleteDoc(doc(db, DIVISOES_MESA, id));
}
