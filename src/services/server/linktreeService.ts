import "server-only";
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { linktreeDay, type LinktreeEvent } from "@/utils/linktree";

/**
 * Conta um acesso à página /linktree ou um clique num link: +1 no total e +1
 * no dia de Brasília (pelo relógio do servidor, não do aparelho).
 * Clique num link que não existe (apagado, id inventado) não cria nada.
 * Devolve false quando o link não existe.
 */
export async function recordLinktreeEvent(db: Firestore, event: LinktreeEvent, now: Date = new Date()): Promise<boolean> {
  const day = linktreeDay(now);
  if (event.kind === "view") {
    await db
      .doc("linktreeStats/page")
      .set({ views: FieldValue.increment(1), viewsByDay: { [day]: FieldValue.increment(1) } }, { merge: true });
    return true;
  }
  try {
    // update() falha em documento que não existe: não nasce link de lixo
    await db.doc(`links/${event.id}`).update({
      clicks: FieldValue.increment(1),
      [`clicksByDay.${day}`]: FieldValue.increment(1),
    });
    return true;
  } catch (error) {
    if ((error as { code?: number }).code === 5) return false; // NOT_FOUND
    throw error;
  }
}
