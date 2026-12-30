import { describe, expect, it } from "vitest";
import { computeBill, type BillComanda } from "../bill";
import { DEFAULT_CLOSING_RULES } from "../closingRules";
import { contaDocFrom, dayTotalCents, sanitizeConta, type Conta } from "../contas";
import { daySummary } from "../daySummary";
import type { ComandaOrder } from "../orders";
import { pedidosStats } from "../stats";
import { sanitizeDeletedConta, testCleanupPlan, testeProblem } from "../testContas";

const conta = (over: Partial<Conta>) =>
  ({ id: "x", numbers: [1001], tables: [], testeByName: "", comandaIds: ["c1"], rows: [], payments: [], adjustments: [], contaAdjustments: [], serviceCents: 0, totalCents: 0, reopenedAt: null, canceled: null, teste: false, closedByName: "Caixa", workday: "2026-11-06", closedAt: Date.parse("2026-11-06T23:00:00-03:00"), ...over }) as unknown as Conta;
const order = (comandaId: string) =>
  ({ id: `o-${comandaId}`, comandaId, number: 1001, table: 1, treino: false, createdAt: Date.parse("2026-11-06T22:00:00-03:00"), createdBy: "u", waiterName: "Ana", totalCents: 1000, items: [], printJobIds: [], canceled: {}, moved: {}, transfer: null }) as unknown as ComandaOrder;

const real = conta({ id: "r", comandaIds: ["c1"], numbers: [1001], totalCents: 5000 });
const test = conta({ id: "t", comandaIds: ["c9"], numbers: [1009], totalCents: 7000, teste: true });

describe("comanda de teste", () => {
  it("fica fora do total do dia e do resumo do dia", () => {
    expect(dayTotalCents([real, test])).toBe(5000);
    expect(daySummary([real, test]).totalCents).toBe(5000);
    expect(daySummary([real, test]).comandas).toBe(1);
  });

  it("fica fora das estatísticas, com os envios dela", () => {
    const s = pedidosStats([real, test], [order("c1"), order("c9")]);
    expect(s.summary.totalCents).toBe(5000);
    expect(s.byDay).toEqual([{ date: "2026-11-06", totalCents: 5000, comandas: 1 }]);
    expect(s.launchByHour.reduce((n, h) => n + h.orders, 0)).toBe(1);
  });

  it("é gravada marcada e lida do banco", () => {
    const c: BillComanda = { id: "c9", number: 1009, table: 5, openedAt: 1, lines: [] };
    const bill = computeBill([c], DEFAULT_CLOSING_RULES, [], { service: true, autoCombos: true });
    const base = {
      bill,
      treino: false,
      comandas: [{ id: "c9", number: 1009, table: 5 }],
      workday: "2026-11-06",
      options: { service: true, autoCombos: true },
      rules: DEFAULT_CLOSING_RULES,
      adjustments: [],
      split: { mode: "livre" as const, shares: [] },
      payments: [],
      closedBy: "u",
      closedByName: "Leo",
    };
    expect(contaDocFrom({ ...base, teste: true }).teste).toBe(true);
    expect("teste" in contaDocFrom(base)).toBe(false);
    expect(sanitizeConta("t", { teste: true }).teste).toBe(true);
    expect(sanitizeConta("t", { teste: "sim" }).teste).toBe(false);
  });

  it("apagar: a conta e, se não foi reaberta, as comandas dela", () => {
    const reopened = conta({ id: "t2", comandaIds: ["c5"], teste: true, reopenedAt: 1 });
    const plan = testCleanupPlan([real, test, reopened]);
    expect(plan.map((p) => [p.contaId, p.comandaIds])).toEqual([
      ["t", ["c9"]],
      // Reaberta: as comandas já são de outra conta
      ["t2", []],
    ]);
    // Fica um registro mínimo de cada conta excluída
    expect(plan[0].record).toEqual({ numbers: [1009], tables: [], workday: "2026-11-06", totalCents: 7000, closedByName: "Caixa", closedAt: Date.parse("2026-11-06T23:00:00-03:00"), testeByName: "" });
  });
});

describe("testeProblem (marcar ou desmarcar como teste)", () => {
  const closedAt = Date.parse("2026-11-06T23:00:00-03:00");
  const c = { closedAt };
  it("só no mesmo dia de trabalho do fechamento (até a virada, 6h)", () => {
    expect(testeProblem(c, Date.parse("2026-11-07T05:59:00-03:00"), false)).toBeNull();
    expect(testeProblem(c, Date.parse("2026-11-07T06:00:00-03:00"), false)).toMatch(/mesmo dia de trabalho/);
    expect(testeProblem({ closedAt: null }, closedAt, false)).toMatch(/sendo gravada/);
  });
  it("o master pode em qualquer dia", () => {
    expect(testeProblem(c, Date.parse("2026-12-20T20:00:00-03:00"), true)).toBeNull();
  });
});

describe("sanitizeDeletedConta", () => {
  it("lê o registro da conta de teste excluída", () => {
    const r = sanitizeDeletedConta("t", { numbers: [1009, "x"], tables: [5], workday: "2026-11-06", totalCents: 7000, closedByName: "Caixa", closedAt: 5, testeByName: "Bia", deletedByName: "Leo", deletedAt: { toMillis: () => 9 } });
    expect(r).toEqual({ id: "t", numbers: [1009], tables: [5], workday: "2026-11-06", totalCents: 7000, closedByName: "Caixa", closedAt: 5, testeByName: "Bia", deletedByName: "Leo", deletedAt: 9 });
  });
});
