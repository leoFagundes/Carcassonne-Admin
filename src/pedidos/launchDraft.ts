/**
 * Rascunho da tela de lançar: os itens ainda não enviados ficam no aparelho
 * (por usuário), para a comanda voltar se a tela recarregar sem querer.
 * Enviar ou limpar a comanda apaga; outra comanda por cima substitui.
 */
import { MAX_COMANDA, MAX_ORDER_LINES, MAX_TABLE, sanitizeComandaOrder, type OrderLine } from "./orders";

export type LaunchDraft = { number: number; table: number | null; lines: OrderLine[]; savedAt: number };

/** Rascunho mais velho que isso não volta (outro turno). */
export const DRAFT_MAX_AGE_MS = 12 * 60 * 60 * 1000;

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export const draftKey = (uid: string) => `carcassonne.lancar.rascunho.${uid}`;

const int = (v: unknown, min: number, max: number) => (typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null);

/** Lê e confere o rascunho (o que não fecha é descartado). */
export function parseDraft(raw: unknown, now: number): LaunchDraft | null {
  if (!raw || typeof raw !== "object") return null;
  const x = raw as Record<string, unknown>;
  const number = int(x.number, 1, MAX_COMANDA);
  const savedAt = int(x.savedAt, 0, Number.MAX_SAFE_INTEGER);
  const items = Array.isArray(x.lines) ? x.lines.slice(0, MAX_ORDER_LINES) : [];
  if (number === null || savedAt === null || !items.length || now - savedAt > DRAFT_MAX_AGE_MS) return null;
  const lines = sanitizeComandaOrder("rascunho", { items }).items;
  if (!lines.length) return null;
  return { number, table: int(x.table, 1, MAX_TABLE), lines, savedAt };
}

export function readDraft(store: Store, uid: string, now: number): LaunchDraft | null {
  try {
    const draft = parseDraft(JSON.parse(store.getItem(draftKey(uid)) ?? "null"), now);
    if (!draft) store.removeItem(draftKey(uid));
    return draft;
  } catch {
    return null;
  }
}

export function writeDraft(store: Store, uid: string, draft: LaunchDraft): void {
  try {
    store.setItem(draftKey(uid), JSON.stringify(draft));
  } catch {
    // Sem espaço no navegador: só não guarda
  }
}

export function clearDraft(store: Store, uid: string): void {
  try {
    store.removeItem(draftKey(uid));
  } catch {
    // nada a fazer
  }
}
