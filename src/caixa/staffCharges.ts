import type { CashActor, CashMonth, CashStaffCharge, StaffBalanceDecision, StaffChargeItem, StaffChargeOrigin } from "./types";

/**
 * Consumo da equipe: o que um funcionário consumiu e vai ser descontado do
 * repique dele no fim do mês. Lançado no Fechar o dia do Caixa (ou trazido do
 * Fechar conta de Pedidos, forma "Descontar do repique"). Não entra no total
 * do dia (não entrou dinheiro); sai do repique de cada um na aba Repique.
 * Saldo negativo no mês: o gerente decide se passa para o mês seguinte ou se
 * é acertado por fora (cash-months/AAAA-MM.staffBalances).
 */

const obj = (v: unknown): Record<string, unknown> | null => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const str = (v: unknown, max = 60) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const posInt = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v > 0 && v <= 1_000_000_000 ? v : 0);

export const MAX_STAFF_CHARGES = 200;
/** Limites da origem (o dia é um documento só no banco). */
export const MAX_ORIGINS = 30;
export const MAX_ORIGIN_ITEMS = 60;

const ints = (v: unknown, max: number) =>
  Array.isArray(v) ? v.filter((n): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 1_000_000).slice(0, max) : [];

function originItem(raw: unknown): StaffChargeItem | null {
  const r = obj(raw);
  const label = str(r?.label, 80);
  const detail = str(r?.detail, 120);
  const qty = posInt(r?.qty);
  const cents = typeof r?.cents === "number" && Number.isInteger(r.cents) && Math.abs(r.cents) <= 1_000_000_000 ? r.cents : null;
  return r && label && qty && cents !== null ? { label, ...(detail ? { detail } : {}), qty, cents } : null;
}

export function sanitizeStaffOrigins(raw: unknown): StaffChargeOrigin[] {
  if (!Array.isArray(raw)) return [];
  const out: StaffChargeOrigin[] = [];
  for (const item of raw.slice(0, MAX_ORIGINS)) {
    const r = obj(item);
    const contaId = str(r?.contaId, 64);
    const cents = posInt(r?.cents);
    if (!r || !contaId || !cents) continue;
    const totalCents = typeof r.totalCents === "number" && Number.isInteger(r.totalCents) && r.totalCents >= 0 ? r.totalCents : 0;
    const closedByName = str(r.closedByName, 80);
    const part = str(r.part, 40);
    out.push({
      contaId,
      numbers: ints(r.numbers, 10),
      tables: ints(r.tables, 10),
      ...(typeof r.workday === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.workday) ? { workday: r.workday } : {}),
      ...(typeof r.closedAt === "number" && Number.isFinite(r.closedAt) ? { closedAt: r.closedAt } : {}),
      ...(closedByName ? { closedByName } : {}),
      ...(part ? { part } : {}),
      cents,
      totalCents,
      items: (Array.isArray(r.items) ? r.items.slice(0, MAX_ORIGIN_ITEMS) : []).map(originItem).filter((x): x is StaffChargeItem => !!x),
    });
  }
  return out;
}

export function sanitizeStaffCharges(raw: unknown): CashStaffCharge[] {
  if (!Array.isArray(raw)) return [];
  const out: CashStaffCharge[] = [];
  for (const item of raw.slice(0, MAX_STAFF_CHARGES)) {
    const r = obj(item);
    const staffId = str(r?.staffId, 64);
    const name = str(r?.name);
    const cents = posInt(r?.cents);
    if (!r || !staffId || !name || !cents) continue;
    const from = sanitizeStaffOrigins(r.from);
    const originalCents = posInt(r.originalCents);
    out.push({
      id: str(r.id, 40) || `${staffId}-${out.length}`,
      staffId,
      name,
      cents,
      ...(from.length ? { from } : {}),
      ...(originalCents && originalCents !== cents ? { originalCents } : {}),
    });
  }
  return out;
}

/**
 * Corrigir um consumo já lançado (outra pessoa ou outro valor). O que veio de
 * Pedidos continua com as contas e guarda o valor original; voltar ao valor
 * original tira a marca.
 */
export function editStaffCharge(charge: CashStaffCharge, next: { staffId: string; name: string; cents: number }): CashStaffCharge {
  const { originalCents: _old, ...rest } = charge;
  void _old;
  const original = charge.originalCents ?? (charge.from?.length ? charge.cents : undefined);
  return {
    ...rest,
    staffId: next.staffId,
    name: next.name,
    cents: next.cents,
    ...(original !== undefined && original !== next.cents ? { originalCents: original } : {}),
  };
}

/** Consumo de uma pessoa no mês, dia a dia (para ver de onde veio). */
export function staffChargesOf<D extends { date: string; staffCharges?: CashStaffCharge[] }>(days: D[], staffId: string): { date: string; charge: CashStaffCharge }[] {
  return [...days]
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    .flatMap((d) => (d.staffCharges ?? []).filter((c) => c.staffId === staffId).map((charge) => ({ date: d.date, charge })));
}

/** O dia pode ser salvo com algum valor lançado ou só com consumo da equipe. */
export const canCloseDay = (day: { total: number; staffCharges?: CashStaffCharge[] }) => day.total > 0 || (day.staffCharges?.length ?? 0) > 0;

export const staffChargesTotal = (list: CashStaffCharge[] | undefined) => (list ?? []).reduce((s, c) => s + c.cents, 0);

export type StaffAmounts = Record<string, { name: string; cents: number }>;

/** Consumo de cada pessoa somando os dias (o nome mais recente vale). */
export function monthStaffCharges(days: { date: string; staffCharges?: CashStaffCharge[] }[]): StaffAmounts {
  const out: StaffAmounts = {};
  for (const d of [...days].sort((a, b) => (a.date < b.date ? -1 : 1)))
    for (const c of d.staffCharges ?? []) out[c.staffId] = { name: c.name, cents: (out[c.staffId]?.cents ?? 0) + c.cents };
  return out;
}

function actor(raw: unknown): CashActor | undefined {
  const r = obj(raw);
  const uid = str(r?.uid, 128);
  return r && uid ? { uid, name: str(r.name, 80) || "Admin" } : undefined;
}

export function sanitizeStaffBalances(raw: unknown): Record<string, StaffBalanceDecision> | null {
  const r = obj(raw);
  if (!r) return null;
  const out: Record<string, StaffBalanceDecision> = {};
  for (const [id, value] of Object.entries(r)) {
    const v = obj(value);
    const action = v?.action === "carry" || v?.action === "settled" ? v.action : null;
    const cents = posInt(v?.cents);
    if (!v || !action || !cents || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) continue;
    const by = actor(v.by);
    const at = typeof v.at === "number" ? v.at : typeof (v.at as { toMillis?: () => number })?.toMillis === "function" ? (v.at as { toMillis: () => number }).toMillis() : undefined;
    out[id] = { action, cents, name: str(v.name) || "Sem nome", ...(by ? { by } : {}), ...(at !== undefined ? { at } : {}) };
  }
  return Object.keys(out).length ? out : null;
}

/** O que o mês anterior passou para este (dívida a descontar). */
export function carriedInto(previous: CashMonth): StaffAmounts {
  const out: StaffAmounts = {};
  for (const [id, d] of Object.entries(previous.staffBalances ?? {})) if (d.action === "carry") out[id] = { name: d.name, cents: d.cents };
  return out;
}

export type RepiqueBalance = {
  id: string;
  name: string;
  days: number;
  /** Parte do repique no mês. */
  repique: number;
  /** Consumo do mês. */
  consumo: number;
  /** Dívida passada do mês anterior. */
  carried: number;
  /** A receber (negativo = deve). */
  net: number;
};

/** Repique de cada pessoa com o consumo e o que veio do mês anterior descontados. */
export function repiqueBalances(staff: { id: string; name: string; days: number; amount: number }[], consumo: StaffAmounts, carried: StaffAmounts): RepiqueBalance[] {
  const rows: RepiqueBalance[] = staff.map((p) => ({ id: p.id, name: p.name, days: p.days, repique: p.amount, consumo: 0, carried: 0, net: 0 }));
  const row = (id: string, name: string) => {
    let r = rows.find((x) => x.id === id);
    if (!r) rows.push((r = { id, name, days: 0, repique: 0, consumo: 0, carried: 0, net: 0 }));
    return r;
  };
  for (const [id, c] of Object.entries(consumo)) row(id, c.name).consumo = c.cents;
  for (const [id, c] of Object.entries(carried)) row(id, c.name).carried = c.cents;
  return rows.map((r) => ({ ...r, net: r.repique - r.consumo - r.carried }));
}
