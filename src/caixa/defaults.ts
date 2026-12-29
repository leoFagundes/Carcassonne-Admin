import { CASH_KINDS, type CashActor, type CashManagerBonus, type ManagerBonusBase, type CashDay, type CashKind, type CashMethod, type CashMethodSnap, type CashMonth, type CashParticipation, type CashSettings, type CashStaff, type CashStaffSnap } from "./types";
import { sanitizeStaffBalances, sanitizeStaffCharges } from "./staffCharges";

/** Coleções do caixa no Firestore. */
export const CASH_COLLECTIONS = {
  config: "cash-config",
  settingsDoc: "settings",
  /** Regra geral do bônus do gerente (vale em todos os meses, menos os travados). */
  bonusDoc: "managerBonus",
  days: "cash-days",
  history: "history",
  months: "cash-months",
} as const;

/**
 * Formas da planilha antiga, com os mesmos códigos e as taxas por bandeira da
 * aba "Mês". Débito Amex nunca foi usado: fica desligado (dá para ligar).
 */
export const DEFAULT_METHODS: CashMethod[] = [
  { id: "dinheiro", name: "Dinheiro", code: 1, kind: "dinheiro", feeBps: 0, active: true, order: 0 },
  { id: "credito-visa", name: "Crédito Visa", code: 3, kind: "credito", feeBps: 250, active: true, order: 1 },
  { id: "credito-master", name: "Crédito Master", code: 4, kind: "credito", feeBps: 250, active: true, order: 2 },
  { id: "credito-amex", name: "Crédito Amex", code: 5, kind: "credito", feeBps: 417, active: true, order: 3 },
  { id: "credito-elo", name: "Crédito Elo", code: 6, kind: "credito", feeBps: 306, active: true, order: 4 },
  { id: "debito-visa", name: "Débito Visa", code: 7, kind: "debito", feeBps: 130, active: true, order: 5 },
  { id: "debito-master", name: "Débito Master", code: 8, kind: "debito", feeBps: 130, active: true, order: 6 },
  { id: "debito-amex", name: "Débito Amex", code: 9, kind: "debito", feeBps: 130, active: false, order: 7 },
  { id: "debito-elo", name: "Débito Elo", code: 10, kind: "debito", feeBps: 164, active: true, order: 8 },
  { id: "pix", name: "Pix", code: 100, kind: "pix", feeBps: 0, active: true, order: 9 },
];

export const DEFAULT_CASH_SETTINGS: CashSettings = {
  methods: DEFAULT_METHODS,
  staff: [],
  // Nenhuma porcentagem por padrão: só aparece no Mês quem for cadastrado
  participations: [],
  defaultGoal: 0,
  weekStartsOn: 1,
  dayTurnHour: 6,
};

/** Regra inicial do bônus do gerente: 1% da arrecadação, dividido entre 2. */
export const DEFAULT_MANAGER_BONUS: CashManagerBonus = { bps: 100, base: "total", managers: 2, requireGoal: false };
export const MAX_MANAGERS = 10;

export const MAX_NAME = 40;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const isCashDate = (v: unknown): v is string => typeof v === "string" && DATE_RE.test(v);

const KIND_IDS = new Set<CashKind>(CASH_KINDS.map((k) => k.id));
const obj = (v: unknown): Record<string, unknown> | null => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const str = (v: unknown, max = MAX_NAME) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const int = (v: unknown, min: number, max: number): number | null =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null;
const cents = (v: unknown) => int(v, 0, 1_000_000_000) ?? 0;

function method(raw: unknown, index: number): CashMethod | null {
  const r = obj(raw);
  const id = str(r?.id, 60);
  const name = str(r?.name);
  if (!r || !id || !name) return null;
  const code = int(r.code, 1, 9999);
  return {
    id,
    name,
    ...(code !== null ? { code } : {}),
    kind: KIND_IDS.has(r.kind as CashKind) ? (r.kind as CashKind) : "outro",
    feeBps: int(r.feeBps, 0, 10000) ?? 0,
    active: r.active !== false,
    order: typeof r.order === "number" && Number.isFinite(r.order) ? r.order : index,
  };
}

export const cleanShares = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.min(10, Math.round(v * 100) / 100) : 1;

function staff(raw: unknown): CashStaff | null {
  const r = obj(raw);
  const id = str(r?.id, 60);
  const name = str(r?.name);
  if (!r || !id || !name) return null;
  const weekdays = Array.isArray(r.weekdays)
    ? [...new Set(r.weekdays.filter((d): d is number => int(d, 0, 6) !== null))].sort()
    : [];
  return { id, name, active: r.active !== false, weekdays, shares: cleanShares(r.shares) };
}

function participation(raw: unknown): CashParticipation | null {
  const r = obj(raw);
  const id = str(r?.id, 60);
  const name = str(r?.name);
  if (!r || !id || !name) return null;
  const bps = int(r.bps, 0, 10000) ?? 0;
  // A "Participação 1%" que vinha pronta da planilha antiga (ninguém sabia para
  // quem era): deixa de valer. Uma porcentagem cadastrada de propósito continua.
  if (id === LEGACY_PARTICIPATION.id && name === LEGACY_PARTICIPATION.name && bps === LEGACY_PARTICIPATION.bps) return null;
  return { id, name, bps };
}

const LEGACY_PARTICIPATION = { id: "participacao", name: "Participação", bps: 100 };

const list = <T,>(v: unknown, map: (x: unknown, i: number) => T | null): T[] =>
  Array.isArray(v) ? v.map(map).filter((x): x is T => x !== null) : [];

/** Configuração lida do banco; o que faltar vem do padrão. Nunca salvo → padrão. */
export function sanitizeCashSettings(raw: unknown): CashSettings {
  const r = obj(raw);
  if (!r) return DEFAULT_CASH_SETTINGS;
  return {
    methods: Array.isArray(r.methods) ? list(r.methods, method).sort((a, b) => a.order - b.order) : DEFAULT_METHODS,
    staff: list(r.staff, staff),
    participations: Array.isArray(r.participations) ? list(r.participations, participation) : DEFAULT_CASH_SETTINGS.participations,
    defaultGoal: cents(r.defaultGoal),
    weekStartsOn: int(r.weekStartsOn, 0, 6) ?? DEFAULT_CASH_SETTINGS.weekStartsOn,
    dayTurnHour: int(r.dayTurnHour, 0, 12) ?? DEFAULT_CASH_SETTINGS.dayTurnHour,
  };
}

function methodSnap(raw: unknown): CashMethodSnap | null {
  const m = method(raw, 0);
  return m ? { id: m.id, name: m.name, ...(m.code !== undefined ? { code: m.code } : {}), kind: m.kind, feeBps: m.feeBps } : null;
}

export function staffSnap(raw: unknown): CashStaffSnap | null {
  const r = obj(raw);
  const id = str(r?.id, 60);
  const name = str(r?.name);
  return r && id && name ? { id, name, shares: cleanShares(r.shares) } : null;
}

function actor(raw: unknown): CashActor | undefined {
  const r = obj(raw);
  const uid = str(r?.uid, 128);
  return r && uid ? { uid, name: str(r.name, 80) || "Admin" } : undefined;
}

const millis = (v: unknown): number | undefined => {
  if (typeof v === "number") return v;
  const t = v as { toMillis?: () => number } | null;
  return typeof t?.toMillis === "function" ? t.toMillis() : undefined;
};

/** Um dia lido do banco (id = data). Inválido → null. */
export function sanitizeCashDay(id: string, raw: unknown): CashDay | null {
  const r = obj(raw);
  if (!r || !isCashDate(id)) return null;
  const amounts: Record<string, number> = {};
  for (const [key, value] of Object.entries(obj(r.amounts) ?? {})) {
    const c = int(value, 0, 1_000_000_000);
    if (c) amounts[key] = c;
  }
  const createdBy = actor(r.createdBy);
  const updatedBy = actor(r.updatedBy);
  const createdAt = millis(r.createdAt);
  const updatedAt = millis(r.updatedAt);
  return {
    date: id,
    amounts,
    methods: list(r.methods, methodSnap),
    repique: cents(r.repique),
    customers: int(r.customers, 0, 100000) ?? 0,
    staff: list(r.staff, staffSnap),
    ...(Array.isArray(r.staffCharges) ? { staffCharges: sanitizeStaffCharges(r.staffCharges) } : {}),
    ...(createdBy ? { createdBy } : {}),
    ...(updatedBy ? { updatedBy } : {}),
    ...(createdAt !== undefined ? { createdAt } : {}),
    ...(updatedAt !== undefined ? { updatedAt } : {}),
  };
}

const BONUS_BASES = new Set<ManagerBonusBase>(["total", "net", "sales"]);

/** Regra do bônus lida do banco; inválida ou ausente → null. */
export function sanitizeManagerBonus(raw: unknown): CashManagerBonus | null {
  const r = obj(raw);
  if (!r) return null;
  const bps = int(r.bps, 0, 10000);
  const managers = int(r.managers, 1, MAX_MANAGERS);
  if (bps === null || managers === null || !BONUS_BASES.has(r.base as ManagerBonusBase)) return null;
  // Regra salva antes da opção da meta: independente da meta
  return { bps, base: r.base as ManagerBonusBase, managers, requireGoal: r.requireGoal === true };
}

export function sanitizeCashMonth(raw: unknown): CashMonth {
  const r = obj(raw);
  if (!r) return {};
  const goal = int(r.goal, 0, 1_000_000_000);
  const lockedBy = actor(r.lockedBy);
  const lockedAt = millis(r.lockedAt);
  const staffBalances = sanitizeStaffBalances(r.staffBalances);
  const managerBonus = sanitizeManagerBonus(r.managerBonus);
  return {
    ...(goal !== null ? { goal } : {}),
    ...(managerBonus ? { managerBonus } : {}),
    ...(staffBalances ? { staffBalances } : {}),
    ...(r.locked === true ? { locked: true } : {}),
    ...(lockedBy ? { lockedBy } : {}),
    ...(lockedAt !== undefined ? { lockedAt } : {}),
  };
}

/** Id novo curto para forma, funcionário ou participação. */
export function newCashId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-3)}`;
}
