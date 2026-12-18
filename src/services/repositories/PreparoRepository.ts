/**
 * Tela de preparo: prontos, prioridades e itens riscados, os mesmos em todos os
 * aparelhos. Um documento por dia de trabalho (preparo/2026-12-18), com três
 * mapas; cada marca grava só a sua chave (merge), então dois tablets marcando
 * juntos não se atrapalham. Não mexe em comanda nem em conta.
 */
import { deleteField, doc, onSnapshot, setDoc } from "firebase/firestore";
import { db } from "@/services/firebaseConfig";
import { PREP_STATE_COLLECTION, sanitizePrepState, type PrepState } from "@/pedidos/preparo";

export function subscribePrepState(day: string, onData: (s: PrepState) => void, onError: (e: Error) => void): () => void {
  return onSnapshot(doc(db, PREP_STATE_COLLECTION, day), (snap) => onData(sanitizePrepState(snap.exists() ? snap.data() : undefined)), onError);
}

/** Marca (hora) ou desmarca (null) chaves de um dos mapas. */
export async function setPrepMarks(day: string, field: keyof PrepState, marks: Record<string, number | null>): Promise<void> {
  const value = Object.fromEntries(Object.entries(marks).map(([k, v]) => [k, v === null ? deleteField() : v]));
  await setDoc(doc(db, PREP_STATE_COLLECTION, day), { [field]: value }, { merge: true });
}
