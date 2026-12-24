/**
 * Rascunho da tela de lançar: os itens ainda não enviados ficam no aparelho
 * (por usuário), para a comanda voltar se a tela recarregar sem querer.
 * Enviar ou limpar a comanda apaga; outra comanda por cima substitui.
 */
import { cleanCustomerName, MAX_COMANDA, MAX_ORDER_LINES, MAX_TABLE, sanitizeComandaOrder, type OrderLine } from "./orders";
import { MAX_JOINED_TABLES, MAX_MESA_COMANDAS, type MesaGroup } from "./tableLaunch";

/**
 * `sendingId`: o envio que estava saindo quando o rascunho foi gravado (a tela
 * fechou antes da resposta). Ao voltar, se esse envio já chegou, o rascunho não
 * volta; se não chegou, volta e o reenvio usa o mesmo id (o banco não duplica).
 */
export type LaunchDraft = { number: number; table: number | null; lines: OrderLine[]; savedAt: number; customerName?: string; sendingId?: string };

const ORDER_ID = /^[A-Za-z0-9_-]{6,64}$/;

/** Assinatura dos itens (para saber se o rascunho recuperado mudou antes do reenvio). */
export const linesSig = (lines: OrderLine[]) => JSON.stringify(lines);

/** Id do envio: o do envio que não respondeu, se os itens são os mesmos; senão, um novo. */
export function resendOrderId(resend: { id: string; sig: string } | null, lines: OrderLine[], fresh: () => string): string {
  return resend && resend.sig === linesSig(lines) ? resend.id : fresh();
}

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
  const customerName = cleanCustomerName(x.customerName);
  const sendingId = typeof x.sendingId === "string" && ORDER_ID.test(x.sendingId) ? x.sendingId : null;
  return { number, table: int(x.table, 1, MAX_TABLE), lines, savedAt, ...(customerName ? { customerName } : {}), ...(sendingId ? { sendingId } : {}) };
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

// ── Rascunho da mesa ("m42"): à parte, para não misturar com o de uma comanda ──

/** `tables`: a mesa ou as mesas juntas (ex.: [1, 2]). */
export type MesaDraft = { tables: number[]; groups: MesaGroup[]; savedAt: number };
export const mesaDraftKey = (uid: string) => `carcassonne.lancar.mesa.${uid}`;

export function parseMesaDraft(raw: unknown, now: number): MesaDraft | null {
  if (!raw || typeof raw !== "object") return null;
  const x = raw as Record<string, unknown>;
  // Formato antigo: uma mesa só em `mesa`
  const rawTables = Array.isArray(x.tables) ? x.tables : [x.mesa];
  const tables = [...new Set(rawTables.map((t) => int(t, 1, MAX_TABLE)))];
  const savedAt = int(x.savedAt, 0, Number.MAX_SAFE_INTEGER);
  if (!tables.length || tables.length > MAX_JOINED_TABLES || tables.includes(null) || savedAt === null || now - savedAt > DRAFT_MAX_AGE_MS) return null;
  const seen = new Set<number>();
  const groups: MesaGroup[] = [];
  for (const g of Array.isArray(x.groups) ? x.groups.slice(0, MAX_MESA_COMANDAS) : []) {
    const r = (g && typeof g === "object" ? g : {}) as Record<string, unknown>;
    const number = int(r.number, 1, MAX_COMANDA);
    if (number === null || seen.has(number)) continue;
    seen.add(number);
    const items = Array.isArray(r.lines) ? r.lines.slice(0, MAX_ORDER_LINES) : [];
    groups.push({ number, lines: items.length ? sanitizeComandaOrder("rascunho", { items }).items : [] });
  }
  if (!groups.some((g) => g.lines.length)) return null;
  return { tables: tables as number[], groups, savedAt };
}

export function readMesaDraft(store: Store, uid: string, now: number): MesaDraft | null {
  try {
    const draft = parseMesaDraft(JSON.parse(store.getItem(mesaDraftKey(uid)) ?? "null"), now);
    if (!draft) store.removeItem(mesaDraftKey(uid));
    return draft;
  } catch {
    return null;
  }
}

export function writeMesaDraft(store: Store, uid: string, draft: MesaDraft): void {
  try {
    store.setItem(mesaDraftKey(uid), JSON.stringify(draft));
  } catch {
    // Sem espaço no navegador: só não guarda
  }
}

export function clearMesaDraft(store: Store, uid: string): void {
  try {
    store.removeItem(mesaDraftKey(uid));
  } catch {
    // nada a fazer
  }
}
