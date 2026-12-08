import { describe, expect, it } from "vitest";
import type { CashDay } from "../types";
import { cashStats } from "../stats";

const methods = [
  { id: "pix", name: "Pix", kind: "pix" as const, feeBps: 0 },
  { id: "visa", name: "Visa", kind: "credito" as const, feeBps: 300 },
];
const day = (date: string, pix: number, visa: number, customers: number, repique = 0): CashDay => ({
  date,
  amounts: { pix, visa },
  methods,
  repique,
  customers,
  staff: [],
});

describe("estatísticas do Caixa", () => {
  const days = [day("2026-10-02", 10000, 0, 10), day("2026-11-06", 20000, 10000, 20, 3000), day("2026-11-07", 5000, 5000, 5), day("2026-11-13", 0, 0, 0)];
  const s = cashStats(days);
  it("totais do período (dia sem movimento não conta)", () => {
    expect(s.total).toBe(50000);
    expect(s.customers).toBe(35);
    expect(s.openDays).toBe(3);
    expect(s.repique).toBe(3000);
    expect(s.sales).toBe(47000);
    expect(s.ticket).toBe(Math.round(50000 / 35));
  });
  it("por mês, em ordem", () => {
    expect(s.byMonth).toEqual([
      { ym: "2026-10", total: 10000, sales: 10000, customers: 10, days: 1, ticket: 1000 },
      { ym: "2026-11", total: 40000, sales: 37000, customers: 25, days: 2, ticket: 1600 },
    ]);
  });
  it("média por dia da semana", () => {
    expect(s.byWeekday.find((w) => w.weekday === 5)).toEqual({ weekday: 5, days: 2, avgTotal: 20000, avgCustomers: 15 });
    expect(s.byWeekday.find((w) => w.weekday === 6)).toEqual({ weekday: 6, days: 1, avgTotal: 10000, avgCustomers: 5 });
  });
  it("por tipo de pagamento e melhores dias", () => {
    expect(s.byKind.find((k) => k.kind === "pix")?.cents).toBe(35000);
    expect(s.byKind.find((k) => k.kind === "credito")?.cents).toBe(15000);
    // empate de valor: o dia mais antigo primeiro
    expect(s.bestDays.map((d) => d.date)).toEqual(["2026-11-06", "2026-10-02", "2026-11-07"]);
    expect(s.fees).toBe(450);
  });
});
