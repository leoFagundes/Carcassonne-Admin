/**
 * Estatísticas do Caixa num período (Configurações → Estatísticas): totais,
 * evolução por mês, média por dia da semana, tipos de pagamento e os melhores
 * dias. Dia sem valor, sem repique e sem clientes não conta.
 */
import { dayTotals, type DayTotals } from "./calc";
import { monthOf } from "./dates";
import { CASH_KINDS, type CashDay, type CashKind } from "./types";

export type CashStats = {
  total: number;
  sales: number;
  repique: number;
  fees: number;
  customers: number;
  /** Total ÷ clientes (null sem clientes). */
  ticket: number | null;
  openDays: number;
  byMonth: { ym: string; total: number; sales: number; customers: number; days: number; ticket: number | null }[];
  /** 0 = domingo. Média dos dias com movimento. */
  byWeekday: { weekday: number; days: number; avgTotal: number; avgCustomers: number }[];
  byKind: { kind: CashKind; label: string; cents: number }[];
  bestDays: { date: string; total: number; customers: number }[];
};

const weekdayOf = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();
const ratio = (a: number, b: number) => (b > 0 ? Math.round(a / b) : null);

export function cashStats(days: CashDay[]): CashStats {
  const totals: DayTotals[] = days
    .map(dayTotals)
    .filter((t) => t.total > 0 || t.repique > 0 || t.customers > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
  const sum = (list: DayTotals[], f: (t: DayTotals) => number) => list.reduce((s, t) => s + f(t), 0);

  const months = new Map<string, DayTotals[]>();
  for (const t of totals) months.set(monthOf(t.date), [...(months.get(monthOf(t.date)) ?? []), t]);
  const byMonth = [...months].map(([ym, list]) => {
    const total = sum(list, (t) => t.total);
    const customers = sum(list, (t) => t.customers);
    return { ym, total, sales: sum(list, (t) => t.sales), customers, days: list.length, ticket: ratio(total, customers) };
  });

  const byWeekday = Array.from({ length: 7 }, (_, weekday) => {
    const list = totals.filter((t) => weekdayOf(t.date) === weekday);
    const n = list.length;
    return { weekday, days: n, avgTotal: n ? Math.round(sum(list, (t) => t.total) / n) : 0, avgCustomers: n ? Math.round((sum(list, (t) => t.customers) / n) * 10) / 10 : 0 };
  });

  const total = sum(totals, (t) => t.total);
  const customers = sum(totals, (t) => t.customers);
  return {
    total,
    sales: sum(totals, (t) => t.sales),
    repique: sum(totals, (t) => t.repique),
    fees: sum(totals, (t) => t.fees),
    customers,
    ticket: ratio(total, customers),
    openDays: totals.length,
    byMonth,
    byWeekday,
    byKind: CASH_KINDS.map((k) => ({ kind: k.id, label: k.label, cents: sum(totals, (t) => t.byKind[k.id]) })),
    bestDays: [...totals]
      .sort((a, b) => b.total - a.total || a.date.localeCompare(b.date))
      .slice(0, 5)
      .map((t) => ({ date: t.date, total: t.total, customers: t.customers })),
  };
}
