/**
 * Tela de preparo: prontos, prioridades e itens riscados, os mesmos em todos os
 * aparelhos. Um documento por dia de trabalho (preparo/2026-12-18), com três
 * mapas; cada marca grava só a sua chave (merge), então dois tablets marcando
 * juntos não se atrapalham. Não mexe em comanda nem em conta.
 */
import { deleteField, doc, onSnapshot, setDoc } from "firebase/firestore";
import { db } from "@/services/firebaseConfig";
import { PREP_STATE_COLLECTION, sanitizePrepState, type PrepState } from "@/pedidos/preparo";
import { workdayDate } from "@/pedidos/workday";

export function subscribePrepState(day: string, onData: (s: PrepState) => void, onError: (e: Error) => void): () => void {
  return onSnapshot(doc(db, PREP_STATE_COLLECTION, day), (snap) => onData(sanitizePrepState(snap.exists() ? snap.data() : undefined)), onError);
}

/** Marca (hora) ou desmarca (null) chaves de um dos mapas de marcas. */
export async function setPrepMarks(day: string, field: "done" | "priority" | "checked", marks: Record<string, number | null>): Promise<void> {
  const value = Object.fromEntries(Object.entries(marks).map(([k, v]) => [k, v === null ? deleteField() : v]));
  await setDoc(doc(db, PREP_STATE_COLLECTION, day), { [field]: value }, { merge: true });
}

/**
 * Cancelar comanda / Reabrir: avisa a tela de preparo (do dia de trabalho de
 * agora). Melhor esforço: roda depois de a conta gravar e nunca desfaz o
 * cancelamento se falhar (ex.: regras do banco ainda sem a tela de preparo).
 */
export async function markPrepComandasCanceled(comandaIds: string[], reason: string | null): Promise<void> {
  if (!comandaIds.length) return;
  const at = Date.now();
  const value = Object.fromEntries(comandaIds.map((id) => [id, reason === null ? deleteField() : { at, reason: reason.slice(0, 80) }]));
  try {
    await setDoc(doc(db, PREP_STATE_COLLECTION, workdayDate(at)), { canceled: value }, { merge: true });
  } catch (e) {
    console.error("Erro ao avisar a tela de preparo:", e);
  }
}
