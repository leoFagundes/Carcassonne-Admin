import { weekdayOf } from "@/rental/dates";
import type { PubCalendar } from "./pubDays";
import { monthDates, monthOf, weeksOfMonth } from "./dates";
import { CASH_KINDS, type CashDay, type CashManagerBonus, type ManagerBonusBase, type CashKind, type CashParticipation, type CashStaff, type CashStaffSnap } from "./types";

// Contas do fechamento de caixa. Tudo em centavos, sem efeitos colaterais.

const emptyKinds = (): Record<CashKind, number> =>
  Object.fromEntries(CASH_KINDS.map((k) => [k.id, 0])) as Record<CashKind, number>;

/** Taxa da maquininha sobre um valor. */
export const feeOf = (gross: number, feeBps: number) => Math.round((gross * feeBps) / 10000);

export interface MethodLine {
  id: string;
  name: string;
  code?: number;
  kind: CashKind;
  feeBps: number;
  gross: number;
  fee: number;
}

export interface DayTotals {
  date: string;
  lines: MethodLine[];
  byKind: Record<CashKind, number>;
  /** Tudo o que entrou (com o repique). */
  total: number;
  /** Taxas das maquininhas. */
  fees: number;
  /** O que sobra depois das taxas. */
  net: number;
  repique: number;
  /** Total − repique. */
  sales: number;
  customers: number;
  /** Ticket médio: total (com repique) ÷ clientes (null sem clientes). */
  ticket: number | null;
  /** Ticket real: venda (sem repique) ÷ clientes (null sem clientes). */
  ticketReal: number | null;
  staff: CashStaffSnap[];
}

/** Os números de um dia, pelas formas como estavam quando ele foi fechado. */
export function dayTotals(day: CashDay): DayTotals {
  const snaps = new Map(day.methods.map((m) => [m.id, m]));
  const lines: MethodLine[] = [];
  const byKind = emptyKinds();
  // Na ordem do instantâneo; valor de uma forma que sumiu do instantâneo vai em "Outros", sem taxa
  const ids = [...day.methods.map((m) => m.id), ...Object.keys(day.amounts).filter((id) => !snaps.has(id))];
  for (const id of ids) {
    const gross = day.amounts[id] ?? 0;
    if (!gross) continue;
    const snap = snaps.get(id) ?? { id, name: "Forma removida", kind: "outro" as const, feeBps: 0 };
    const fee = feeOf(gross, snap.feeBps);
    lines.push({ ...snap, gross, fee });
    byKind[snap.kind] += gross;
  }
  const total = lines.reduce((s, l) => s + l.gross, 0);
  const fees = lines.reduce((s, l) => s + l.fee, 0);
  return {
    date: day.date,
    lines,
    byKind,
    total,
    fees,
    net: total - fees,
    repique: day.repique,
    sales: total - day.repique,
    customers: day.customers,
    ticket: day.customers > 0 ? Math.round(total / day.customers) : null,
    ticketReal: day.customers > 0 ? Math.round((total - day.repique) / day.customers) : null,
    staff: day.staff,
  };
}

export interface MonthSummary {
  month: string;
  days: DayTotals[];
  total: number;
  fees: number;
  net: number;
  repique: number;
  sales: number;
  customers: number;
  byKind: Record<CashKind, number>;
  byMethod: { id: string; name: string; kind: CashKind; gross: number; fee: number }[];
  /** Dias com fechamento (total > 0). */
  openDays: number;
  /** Dias com o número de clientes preenchido: as médias por cliente usam só estes. */
  customerDays: number;
  /** Clientes ÷ dias com clientes. */
  customersPerDay: number | null;
  /** Total (com repique) ÷ clientes, só nos dias com clientes. */
  ticket: number | null;
  /** Venda (sem repique) ÷ clientes, só nos dias com clientes. */
  ticketReal: number | null;
  goal: number;
  /** Venda ÷ meta (null sem meta). */
  goalRatio: number | null;
  participations: (CashParticipation & { amount: number })[];
  weeks: { start: string; end: string; total: number; sales: number; repique: number; days: number }[];
}

export function monthSummary(
  days: CashDay[],
  opts: { month: string; goal: number; participations: CashParticipation[]; weekStartsOn: number },
): MonthSummary {
  const rows = days
    .filter((d) => monthOf(d.date) === opts.month)
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .map(dayTotals);
  const sum = (pick: (d: DayTotals) => number) => rows.reduce((s, d) => s + pick(d), 0);
  const byKind = emptyKinds();
  const methods = new Map<string, MonthSummary["byMethod"][number]>();
  for (const d of rows) {
    for (const k of CASH_KINDS) byKind[k.id] += d.byKind[k.id];
    for (const l of d.lines) {
      const cur = methods.get(l.id) ?? { id: l.id, name: l.name, kind: l.kind, gross: 0, fee: 0 };
      // O nome mais recente vale
      methods.set(l.id, { ...cur, name: l.name, kind: l.kind, gross: cur.gross + l.gross, fee: cur.fee + l.fee });
    }
  }
  const total = sum((d) => d.total);
  const sales = sum((d) => d.sales);
  const customers = sum((d) => d.customers);
  const openDays = rows.filter((d) => d.total > 0).length;
  // Dia sem clientes preenchidos não entra nas médias por cliente (somaria dinheiro sem pessoas)
  const withCustomers = rows.filter((d) => d.customers > 0);
  const customerTotal = withCustomers.reduce((s, d) => s + d.total, 0);
  const customerSales = withCustomers.reduce((s, d) => s + d.sales, 0);
  const weeks = weeksOfMonth(opts.month, opts.weekStartsOn).map((w) => {
    const inWeek = rows.filter((d) => d.date >= w.start && d.date <= w.end);
    return {
      ...w,
      total: inWeek.reduce((s, d) => s + d.total, 0),
      sales: inWeek.reduce((s, d) => s + d.sales, 0),
      repique: inWeek.reduce((s, d) => s + d.repique, 0),
      days: inWeek.filter((d) => d.total > 0).length,
    };
  });
  return {
    month: opts.month,
    days: rows,
    total,
    fees: sum((d) => d.fees),
    net: sum((d) => d.net),
    repique: sum((d) => d.repique),
    sales,
    customers,
    byKind,
    byMethod: [...methods.values()].sort((a, b) => b.gross - a.gross),
    openDays,
    customerDays: withCustomers.length,
    customersPerDay: withCustomers.length ? customers / withCustomers.length : null,
    ticket: customers ? Math.round(customerTotal / customers) : null,
    ticketReal: customers ? Math.round(customerSales / customers) : null,
    goal: opts.goal,
    goalRatio: opts.goal > 0 ? sales / opts.goal : null,
    participations: opts.participations.map((p) => ({ ...p, amount: Math.round((sales * p.bps) / 10000) })),
    weeks,
  };
}

/** Quem trabalha nesta data pela escala (para já vir marcado no fechamento). */
export function staffForDate(staff: CashStaff[], date: string): CashStaffSnap[] {
  const wd = weekdayOf(date);
  return staff.filter((s) => s.active && s.weekdays.includes(wd)).map((s) => ({ id: s.id, name: s.name, shares: s.shares }));
}

/**
 * Divide um valor pelas partes, centavo a centavo (maior resto): a soma dá
 * exatamente o valor. Empate no resto: a partir da posição `start` da lista
 * (girando a cada dia, o centavo de sobra não cai sempre na mesma pessoa).
 */
export function splitByShares(amount: number, shares: number[], start = 0): number[] {
  const weights = shares.map((s) => Math.max(0, Math.round(s * 100)));
  const total = weights.reduce((a, b) => a + b, 0);
  if (!total || amount <= 0) return shares.map(() => 0);
  const exact = weights.map((w) => (amount * w) / total);
  const out = exact.map(Math.floor);
  let left = amount - out.reduce((a, b) => a + b, 0);
  const n = shares.length;
  const turn = (i: number) => (((i - start) % n) + n) % n;
  const order = exact.map((e, i) => ({ i, r: e - Math.floor(e) })).sort((a, b) => b.r - a.r || turn(a.i) - turn(b.i));
  for (const { i } of order) {
    if (left <= 0) break;
    out[i]++;
    left--;
  }
  return out;
}

/** Quem começa a receber o centavo de sobra neste dia (gira pelo dia do mês). */
export const dayTurn = (date: string) => Number(date.slice(8)) - 1;

export interface RepiqueDay {
  date: string;
  repique: number;
  parts: (CashStaffSnap & { amount: number })[];
  /** Repique sem ninguém marcado na equipe do dia. */
  unassigned: boolean;
}

export interface RepiqueSplit {
  days: RepiqueDay[];
  staff: { id: string; name: string; days: number; amount: number }[];
  total: number;
  /** Repique de dias sem equipe marcada (não dividido). */
  unassigned: number;
}

/** Cada dia dividido entre a equipe daquele dia, pelas partes; somado por pessoa. */
export function splitRepique(days: CashDay[]): RepiqueSplit {
  const people = new Map<string, RepiqueSplit["staff"][number]>();
  const out: RepiqueDay[] = [];
  let unassigned = 0;
  for (const day of [...days].sort((a, b) => (a.date < b.date ? -1 : 1))) {
    if (!day.repique) continue;
    const amounts = splitByShares(day.repique, day.staff.map((s) => s.shares), dayTurn(day.date));
    const parts = day.staff.map((s, i) => ({ ...s, amount: amounts[i] }));
    const none = parts.every((p) => p.amount === 0);
    if (none) unassigned += day.repique;
    for (const p of parts) {
      const cur = people.get(p.id) ?? { id: p.id, name: p.name, days: 0, amount: 0 };
      people.set(p.id, { ...cur, name: p.name, days: cur.days + 1, amount: cur.amount + p.amount });
    }
    out.push({ date: day.date, repique: day.repique, parts, unassigned: none });
  }
  return {
    days: out,
    staff: [...people.values()].sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name)),
    total: out.reduce((s, d) => s + d.repique, 0),
    unassigned,
  };
}

/** Nome de cada base do bônus do gerente ("1% da arrecadação"). */
export const MANAGER_BONUS_BASES: { id: ManagerBonusBase; label: string; of: string; hint: string }[] = [
  { id: "total", label: "Arrecadação", of: "da arrecadação", hint: "Tudo o que entrou, com o repique." },
  { id: "net", label: "Líquido", of: "do líquido", hint: "Arrecadação menos as taxas das maquininhas." },
  { id: "sales", label: "Venda", of: "da venda", hint: "Arrecadação menos o repique." },
];

/**
 * Situação do bônus quanto à meta: livre = independente da meta; batida = só
 * com a meta e ela foi batida; nao-batida = só com a meta e ainda não foi;
 * sem-meta = só com a meta e o mês não tem meta.
 */
export type BonusGoalStatus = "livre" | "batida" | "nao-batida" | "sem-meta";

export interface ManagerBonusResult {
  /** O número do mês sobre o qual a porcentagem é calculada. */
  base: number;
  /** Bônus inteiro pela regra (antes de dividir), batendo ou não a meta. */
  total: number;
  /** Parte de cada gerente pela regra (arredondada ao centavo). */
  each: number;
  status: BonusGoalStatus;
  /** O que é pago de fato: o total, ou 0 se a regra pede a meta e ela não foi batida. */
  paid: number;
  paidEach: number;
}

/** Bônus do gerente no mês: porcentagem da base escolhida, dividida entre os gerentes. */
export function managerBonus(month: Pick<MonthSummary, "total" | "net" | "sales" | "goal">, rule: CashManagerBonus): ManagerBonusResult {
  const base = rule.base === "net" ? month.net : rule.base === "sales" ? month.sales : month.total;
  const total = Math.round((Math.max(0, base) * rule.bps) / 10000);
  const each = Math.round(total / Math.max(1, rule.managers));
  // A meta é comparada com a venda, como no painel da meta
  const status: BonusGoalStatus = !rule.requireGoal ? "livre" : month.goal <= 0 ? "sem-meta" : month.sales >= month.goal ? "batida" : "nao-batida";
  const pays = status === "livre" || status === "batida";
  return { base, total, each, status, paid: pays ? total : 0, paidEach: pays ? each : 0 };
}

/** De onde veio a regra do bônus: guardada no mês travado, a regra geral ou a inicial. */
export type BonusSource = "travado" | "geral" | "inicial";

/**
 * A regra do bônus é geral: vale em todos os meses. Mês travado fica com a
 * regra de quando foi travado (mudar a regra geral não mexe nele).
 */
export function resolveManagerBonus(
  month: { locked?: boolean; managerBonus?: CashManagerBonus },
  general: CashManagerBonus | null,
  initial: CashManagerBonus,
): { rule: CashManagerBonus; source: BonusSource } {
  if (month.locked && month.managerBonus) return { rule: month.managerBonus, source: "travado" };
  if (general) return { rule: general, source: "geral" };
  return { rule: initial, source: "inicial" };
}

/** De onde veio a meta mostrada no mês. */
export type GoalSource = "mes" | "anterior" | "padrao" | "nenhuma";

/**
 * A meta é de cada mês. Mês sem meta própria mostra a do mês anterior (para
 * confirmar); sem nenhuma das duas, a meta padrão antiga das Configurações.
 */
export function resolveGoal(own: number | undefined, previous: number | undefined, legacyDefault: number): { goal: number; source: GoalSource } {
  if (own !== undefined) return { goal: own, source: own > 0 ? "mes" : "nenhuma" };
  if (previous !== undefined && previous > 0) return { goal: previous, source: "anterior" };
  if (legacyDefault > 0) return { goal: legacyDefault, source: "padrao" };
  return { goal: 0, source: "nenhuma" };
}

export interface GoalPace {
  /** Quanto falta para a meta (0 se já bateu). */
  remaining: number;
  /** Dias em que o pub abre, de hoje ao fim do mês, ainda sem fechamento. */
  daysLeft: number;
  /** Venda necessária por dia nos dias que faltam (null sem dias ou já batida). */
  perDay: number | null;
  /** No ritmo da média dos dias fechados, quanto o mês deve vender (null sem dias fechados). */
  projection: number | null;
}

/** Ritmo até a meta do mês. Mês passado: só o que faltou (sem dias pela frente). */
export function goalPace(o: {
  goal: number;
  sales: number;
  ym: string;
  today: string;
  closedDates: string[];
  closedWeekdays: ReadonlySet<number>;
  /** Dias fechados e abertos extras (Configurações → Geral). */
  pub?: PubCalendar;
}): GoalPace | null {
  if (o.goal <= 0) return null;
  const remaining = Math.max(0, o.goal - o.sales);
  const done = new Set(o.closedDates);
  const isPast = o.ym < monthOf(o.today);
  const daysLeft = isPast
    ? 0
    : monthDates(o.ym).filter(
        (d) => d >= o.today && !done.has(d) && !o.pub?.closed.has(d) && (!!o.pub?.extra.has(d) || !o.closedWeekdays.has(weekdayOf(d))),
      ).length;
  const avg = done.size ? o.sales / done.size : null;
  return {
    remaining,
    daysLeft,
    perDay: remaining > 0 && daysLeft > 0 ? Math.ceil(remaining / daysLeft) : null,
    projection: avg === null ? null : Math.round(o.sales + avg * daysLeft),
  };
}
