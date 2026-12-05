import { describe, expect, it } from "vitest";
import { buildOrderRecords, buildRentalOrderDoc, planOrder } from "../orders";
import { planAdminOrder } from "../adminOrders";
import { extensionFor, maxPeriodsFor, periodPricing } from "../extension";
import { makeCtx, withSettings } from "./fixtures";

const base = makeCtx();
const testCtx = (isStaff: boolean) => ({
  ...base,
  isStaff,
  games: { ...base.games, g1: { ...base.games.g1, testOnly: true } },
});
const input = (gameIds: string[], periods?: Record<string, number>) => ({
  gameIds,
  startDate: "2026-11-05",
  rulesVersion: 1,
  ...(periods ? { periods } : {}),
});

describe("jogo de teste: quem pode alugar", () => {
  it("cliente comum não aluga (para ele o jogo não está disponível)", () => {
    expect(planOrder(input(["g1"]), testCtx(false))).toEqual({ ok: false, code: "game_inactive", gameId: "g1" });
  });

  it("admin aluga e o pedido sai marcado como teste", () => {
    expect(planOrder(input(["g1"]), testCtx(true))).toMatchObject({ ok: true, isTest: true, items: [{ gameId: "g1" }] });
  });

  it("não mistura com jogo de verdade", () => {
    expect(planOrder(input(["g1", "g2"]), testCtx(true))).toEqual({ ok: false, code: "test_mixed", gameId: "g1" });
  });

  it("pedido sem jogo de teste continua igual (sem marca)", () => {
    const plan = planOrder(input(["g2"]), testCtx(false));
    expect(plan).toMatchObject({ ok: true });
    expect(plan).not.toHaveProperty("isTest");
  });

  it("balcão: o admin cria com jogo de teste; misturado, não", () => {
    const ctx = testCtx(false);
    const admin = { today: ctx.today, settings: ctx.settings, customer: ctx.customer, activeGamesCount: 0, games: ctx.games };
    expect(planAdminOrder({ gameIds: ["g1"], startDate: "2026-11-05", overrides: [] }, admin)).toMatchObject({ ok: true, isTest: true });
    expect(planAdminOrder({ gameIds: ["g1", "g2"], startDate: "2026-11-05", overrides: [] }, admin)).toMatchObject({
      ok: false,
      code: "test_mixed",
    });
  });

  it("aluguel e pedido gravados levam a marca de teste", () => {
    const plan = planOrder(input(["g1"]), testCtx(true));
    if (!plan.ok) throw new Error("plano recusado");
    const meta = {
      orderId: "o1",
      code: "ABC123",
      rentalIds: ["r1"],
      customerUid: "c1",
      customer: { name: "Ana", email: "a@a.com", phone: "61999999999" },
      gameNames: { g1: "Azul" },
      rulesVersion: 1,
      isTest: plan.isTest,
    };
    const { rentals } = buildOrderRecords(plan.items, meta);
    expect(rentals[0].isTest).toBe(true);
    expect(buildRentalOrderDoc(rentals, { ...meta, isTest: true }).isTest).toBe(true);
  });
});

describe("jogo de teste: regras próprias de mais tempo", () => {
  const own = { enabled: true, maxPeriods: 4, kind: "amount" as const, value: 1000 };
  const game = { price: 3000, rentalDays: 7, testOnly: true, testRules: { extension: own } };

  it("valem só no jogo de teste, mesmo com o geral desligado", () => {
    expect(maxPeriodsFor(game, null)).toBe(4);
    expect(periodPricing(game, null, "2026-11-05", 4)).toMatchObject({ price: 6000, days: 28 });
    // Sem ser de teste, as regras próprias não valem
    expect(maxPeriodsFor({ ...game, testOnly: false }, null)).toBe(1);
    expect(extensionFor({ ...game, testOnly: false }, null).enabled).toBe(false);
  });

  it("sem regras próprias, o jogo de teste segue as gerais", () => {
    const general = { extension: { enabled: true, maxPeriods: 2, kind: "percent" as const, value: 50 } };
    expect(maxPeriodsFor({ testOnly: true, testRules: null }, general)).toBe(2);
  });

  it("o pedido do admin usa as regras próprias (4 semanas com o geral desligado)", () => {
    const ctx = {
      ...testCtx(true),
      games: { ...base.games, g1: { ...base.games.g1, testOnly: true, testRules: { extension: own } } },
    };
    expect(planOrder(input(["g1"], { g1: 4 }), withSettings(ctx, {}))).toMatchObject({
      ok: true,
      isTest: true,
      items: [{ periods: 4, rentalDays: 28, dueDate: "2026-12-03" }],
    });
  });
});
