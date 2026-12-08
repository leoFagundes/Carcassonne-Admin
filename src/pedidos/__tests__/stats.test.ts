import { describe, expect, it } from "vitest";
import type { Conta } from "../contas";
import type { ComandaOrder } from "../orders";
import { pedidosStats } from "../stats";

const row = (label: string, qty: number, gross: number) => ({ key: label, type: "item", label, detail: "", qty, grossCents: gross, discountCents: 0, netCents: gross, adjust: null, adjustAmount: 0, reason: "", auto: null, comandaId: "c" });
const conta = (over: Partial<Conta>) =>
  ({ id: "x", numbers: [1001], rows: [], payments: [], adjustments: [], contaAdjustments: [], serviceCents: 0, totalCents: 0, reopenedAt: null, canceled: null, closedByName: "Caixa", workday: "2026-11-06", closedAt: null, ...over }) as unknown as Conta;
// 2026-11-06 é sexta; 23h em Brasília = 02h UTC do dia seguinte
const at = (iso: string) => new Date(iso).getTime();
const line = (key: string, qty: number) => ({ key, kind: "item", refId: key, optionId: null, code: 1, name: key, qty, unitCents: 1000, addons: [], side: null, notes: "", sector: "cozinha" });
const order = (over: Partial<ComandaOrder>) =>
  ({ id: "o", comandaId: "c1", number: 1001, table: 1, treino: false, createdAt: at("2026-11-06T23:00:00-03:00"), createdBy: "u", waiterName: "Ana", totalCents: 0, items: [], printJobIds: [], canceled: {}, moved: {}, transfer: null, ...over }) as unknown as ComandaOrder;

const CONTAS = [
  conta({ workday: "2026-11-06", numbers: [1001, 1002], totalCents: 10000, closedAt: at("2026-11-06T23:10:00-03:00"), rows: [row("Chopp", 3, 6000)] as never }),
  conta({ workday: "2026-11-06", totalCents: 5000, closedAt: at("2026-11-07T01:30:00-03:00"), closedByName: "Gerente" }),
  conta({ workday: "2026-11-13", totalCents: 3000, closedAt: at("2026-11-13T20:05:00-03:00") }),
  conta({ workday: "2026-11-07", totalCents: 8000, closedAt: at("2026-11-07T22:00:00-03:00") }),
  conta({ workday: "2026-11-07", totalCents: 9999, reopenedAt: 1 }),
  conta({ workday: "2026-11-07", totalCents: 0, canceled: { reason: "x" } }),
];

describe("estatísticas de Pedidos", () => {
  const s = pedidosStats(CONTAS, []);
  it("por dia, em ordem, só contas que valem", () => {
    expect(s.byDay).toEqual([
      { date: "2026-11-06", totalCents: 15000, comandas: 3 },
      { date: "2026-11-07", totalCents: 8000, comandas: 1 },
      { date: "2026-11-13", totalCents: 3000, comandas: 1 },
    ]);
    expect(s.days).toBe(3);
    expect(s.summary.totalCents).toBe(26000);
  });
  it("média por dia da semana (dias com movimento)", () => {
    const sexta = s.byWeekday.find((w) => w.weekday === 5)!;
    expect(sexta).toEqual({ weekday: 5, days: 2, avgCents: 9000, avgComandas: 2 });
    expect(s.byWeekday.find((w) => w.weekday === 6)).toMatchObject({ days: 1, avgCents: 8000 });
    expect(s.byWeekday.find((w) => w.weekday === 1)).toMatchObject({ days: 0, avgCents: 0 });
  });
  it("hora do fechamento em Brasília", () => {
    expect(s.closeByHour.find((h) => h.hour === 23)?.contas).toBe(1);
    expect(s.closeByHour.find((h) => h.hour === 1)?.contas).toBe(1);
    expect(s.closeByHour.find((h) => h.hour === 20)?.contas).toBe(1);
  });
  it("quem fechou", () => {
    expect(s.closers).toEqual([
      { name: "Caixa", contas: 3, totalCents: 21000 },
      { name: "Gerente", contas: 1, totalCents: 5000 },
    ]);
  });
});

describe("lançamentos por garçom", () => {
  const orders = [
    order({ items: [line("a", 2), line("b", 1)] as never }),
    order({ comandaId: "c2", items: [line("a", 3)] as never, canceled: { a: [{ qty: 1, byName: "G", at: 1 }] } as never }),
    order({ waiterName: "Davi", items: [line("a", 1)] as never, createdAt: at("2026-11-06T20:15:00-03:00") }),
    order({ waiterName: "Davi", items: [line("a", 1)] as never, transfer: { fromNumber: 1, fromOrderId: "x" } }),
    order({ waiterName: "Treino", treino: true, items: [line("a", 9)] as never }),
  ];
  const s = pedidosStats([], orders);
  it("envios, itens (sem cancelados) e comandas por pessoa; transferência e treino não contam", () => {
    expect(s.waiters).toEqual([
      { name: "Ana", orders: 2, items: 5, comandas: 2 },
      { name: "Davi", orders: 1, items: 1, comandas: 1 },
    ]);
  });
  it("envios por hora", () => {
    expect(s.launchByHour.find((h) => h.hour === 23)?.orders).toBe(2);
    expect(s.launchByHour.find((h) => h.hour === 20)?.orders).toBe(1);
  });
});
