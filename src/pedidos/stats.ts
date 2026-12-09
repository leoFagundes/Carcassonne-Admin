/**
 * Estatísticas de Pedidos num período (Configurações → Estatísticas): contas
 * fechadas por dia, dia da semana e hora, quem fechou, e os envios do Lançar
 * por garçom e por hora. Formas de pagamento, descontos, cancelamentos e mais
 * pedidos vêm do resumo do dia (`daySummary`), que vale para qualquer lista.
 */
import type { Conta } from "./contas";
import { daySummary, type DaySummary } from "./daySummary";
import { liveLines, type ComandaOrder } from "./orders";

export type PedidosStats = {
  summary: DaySummary;
  /** Dias com conta fechada. */
  days: number;
  byDay: { date: string; totalCents: number; comandas: number }[];
  /** 0 = domingo. Média só dos dias com movimento. */
  byWeekday: { weekday: number; days: number; avgCents: number; avgComandas: number }[];
  closeByHour: { hour: number; contas: number }[];
  closers: { name: string; contas: number; totalCents: number }[];
  waiters: { name: string; orders: number; items: number; comandas: number }[];
  launchByHour: { hour: number; orders: number }[];
};

const hourFmt = new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", hour: "numeric", hourCycle: "h23" });
/** Hora (0–23) em Brasília. */
export const hourSP = (ms: number) => Number(hourFmt.format(ms)) % 24;
const weekdayOf = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();
const hours = () => Array.from({ length: 24 }, (_, hour) => hour);

export function pedidosStats(contas: Conta[], orders: ComandaOrder[]): PedidosStats {
  const valid = contas.filter((c) => c.reopenedAt === null && !c.canceled && !c.teste);

  const dayMap = new Map<string, { totalCents: number; comandas: number }>();
  for (const c of valid) {
    const x = dayMap.get(c.workday) ?? { totalCents: 0, comandas: 0 };
    dayMap.set(c.workday, { totalCents: x.totalCents + c.totalCents, comandas: x.comandas + c.numbers.length });
  }
  const byDay = [...dayMap].map(([date, x]) => ({ date, ...x })).sort((a, b) => a.date.localeCompare(b.date));

  const byWeekday = Array.from({ length: 7 }, (_, weekday) => {
    const list = byDay.filter((d) => weekdayOf(d.date) === weekday);
    const n = list.length;
    return {
      weekday,
      days: n,
      avgCents: n ? Math.round(list.reduce((s, d) => s + d.totalCents, 0) / n) : 0,
      avgComandas: n ? Math.round((list.reduce((s, d) => s + d.comandas, 0) / n) * 10) / 10 : 0,
    };
  });

  const closeCount = new Map<number, number>();
  for (const c of valid) if (c.closedAt !== null) closeCount.set(hourSP(c.closedAt), (closeCount.get(hourSP(c.closedAt)) ?? 0) + 1);
  const closeByHour = hours().map((hour) => ({ hour, contas: closeCount.get(hour) ?? 0 }));

  const closerMap = new Map<string, { contas: number; totalCents: number }>();
  for (const c of valid) {
    const name = c.closedByName || "Sem nome";
    const x = closerMap.get(name) ?? { contas: 0, totalCents: 0 };
    closerMap.set(name, { contas: x.contas + 1, totalCents: x.totalCents + c.totalCents });
  }
  const closers = [...closerMap].map(([name, x]) => ({ name, ...x })).sort((a, b) => b.totalCents - a.totalCents || a.name.localeCompare(b.name));

  // Envios do Lançar: transferência não é lançamento novo; treino e comanda de teste não contam
  const testIds = new Set(contas.filter((c) => c.teste).flatMap((c) => c.comandaIds));
  const real = orders.filter((o) => !o.treino && !o.transfer && !testIds.has(o.comandaId));
  const waiterMap = new Map<string, { orders: number; items: number; comandas: Set<string> }>();
  const launchCount = new Map<number, number>();
  for (const o of real) {
    const name = o.waiterName || "Sem nome";
    const x = waiterMap.get(name) ?? { orders: 0, items: 0, comandas: new Set<string>() };
    x.orders += 1;
    x.items += liveLines(o).reduce((s, l) => s + (l.tag === "obs" ? 0 : l.qty), 0);
    x.comandas.add(o.comandaId);
    waiterMap.set(name, x);
    if (o.createdAt !== null) launchCount.set(hourSP(o.createdAt), (launchCount.get(hourSP(o.createdAt)) ?? 0) + 1);
  }
  const waiters = [...waiterMap]
    .map(([name, x]) => ({ name, orders: x.orders, items: x.items, comandas: x.comandas.size }))
    .sort((a, b) => b.items - a.items || a.name.localeCompare(b.name));
  const launchByHour = hours().map((hour) => ({ hour, orders: launchCount.get(hour) ?? 0 }));

  return { summary: daySummary(contas), days: byDay.length, byDay, byWeekday, closeByHour, closers, waiters, launchByHour };
}
