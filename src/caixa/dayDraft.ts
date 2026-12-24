/**
 * Rascunho do fechamento do dia: o que foi digitado e ainda não foi salvo fica
 * no aparelho (um por data), para voltar ao sair da tela, trocar de dia ou
 * recarregar. Salvar o dia, resetar ou descartar apaga.
 */
import { staffSnap } from "./defaults";
import { sanitizeStaffCharges } from "./staffCharges";
import type { CashStaffCharge, CashStaffSnap } from "./types";

export type CashDayDraft = {
  date: string;
  /** `updatedAt` do fechamento quando o rascunho começou (null = dia ainda sem fechamento). */
  basedOn: number | null;
  savedAt: number;
  amounts: Record<string, string>;
  repique: string;
  customers: string;
  staff: CashStaffSnap[];
  staffCharges: CashStaffCharge[];
};

/** Rascunho mais velho que isso não volta. */
export const DAY_DRAFT_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;
const PREFIX = "carcassonne.caixa.rascunho.";
export const dayDraftKey = (date: string) => `${PREFIX}${date}`;

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
type ListStore = Store & Pick<Storage, "length" | "key">;

const MAX_TEXT = 200;
const text = (v: unknown) => (typeof v === "string" ? v.slice(0, MAX_TEXT) : null);
const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
const time = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null);

export function parseDayDraft(raw: unknown, date: string, now: number): CashDayDraft | null {
  if (!raw || typeof raw !== "object") return null;
  const x = raw as Record<string, unknown>;
  const savedAt = time(x.savedAt);
  const repique = text(x.repique);
  const customers = text(x.customers);
  if (x.date !== date || !isDate(date) || savedAt === null || now - savedAt > DAY_DRAFT_MAX_AGE_MS) return null;
  if (!x.amounts || typeof x.amounts !== "object" || Array.isArray(x.amounts) || repique === null || customers === null) return null;
  const amounts: Record<string, string> = {};
  for (const [id, v] of Object.entries(x.amounts as Record<string, unknown>).slice(0, 100)) {
    const t = text(v);
    if (id && t !== null) amounts[id.slice(0, 60)] = t;
  }
  const staff = (Array.isArray(x.staff) ? x.staff.slice(0, 100) : []).map(staffSnap).filter((s): s is CashStaffSnap => !!s);
  return {
    date,
    basedOn: time(x.basedOn),
    savedAt,
    amounts,
    repique,
    customers,
    staff,
    staffCharges: sanitizeStaffCharges(x.staffCharges),
  };
}

export function readDayDraft(store: Store, date: string, now: number): CashDayDraft | null {
  try {
    const draft = parseDayDraft(JSON.parse(store.getItem(dayDraftKey(date)) ?? "null"), date, now);
    if (!draft) store.removeItem(dayDraftKey(date));
    return draft;
  } catch {
    return null;
  }
}

export function writeDayDraft(store: Store, draft: CashDayDraft): void {
  try {
    store.setItem(dayDraftKey(draft.date), JSON.stringify(draft));
  } catch {
    // Sem espaço no navegador: só não guarda
  }
}

export function clearDayDraft(store: Store, date: string): void {
  try {
    store.removeItem(dayDraftKey(date));
  } catch {
    // nada a fazer
  }
}

/** Datas com rascunho válido, em ordem. */
export function draftDates(store: ListStore, now: number): string[] {
  const out: string[] = [];
  try {
    const keys: string[] = [];
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i);
      if (k?.startsWith(PREFIX)) keys.push(k);
    }
    for (const k of keys) {
      const date = k.slice(PREFIX.length);
      if (readDayDraft(store, date, now)) out.push(date);
    }
  } catch {
    return [];
  }
  return out.sort();
}
