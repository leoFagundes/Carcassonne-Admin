/**
 * "Ocultar por hoje" no popup do cardápio. Para um pub, "hoje" é a noite:
 * quem esconde às 23h ou à 0h30 não vê de novo até as 6h da manhã. Cada
 * popup é escondido sozinho — um aviso novo ainda aparece.
 */

/** Hora em que a noite termina e os popups escondidos voltam. */
const NIGHT_ENDS_AT = 6;

/** Até quando fica escondido: as próximas 6h da manhã. */
export function hiddenUntilEndOfNight(now: Date = new Date()): Date {
  const until = new Date(now.getFullYear(), now.getMonth(), now.getDate(), NIGHT_ENDS_AT, 0, 0, 0);
  if (now.getHours() >= NIGHT_ENDS_AT) until.setDate(until.getDate() + 1);
  return until;
}

/** Chave no aparelho para este popup. */
export const popupHideKey = (popupId: string) => `popupHiddenUntil:${popupId}`;

/** O valor guardado ainda esconde o popup? */
export function isPopupHidden(stored: string | null, now: Date = new Date()): boolean {
  if (!stored) return false;
  const until = new Date(stored);
  return !Number.isNaN(until.getTime()) && now < until;
}
