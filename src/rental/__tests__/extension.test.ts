import { describe, expect, it } from "vitest";
import { mergeRentalSettings } from "../defaults";
import {
  extraPeriodPrice,
  extraRuleText,
  maxPeriodsFor,
  periodLabel,
  periodPricing,
  periodsOf,
  sanitizeExtension,
} from "../extension";
import { buildOrderRecords, planOrder } from "../orders";
import { bk, makeCtx, withBooking, withSettings } from "./fixtures";

const on = { enabled: true, maxPeriods: 3, kind: "percent" as const, value: 50 };
const game = { price: 3000, rentalDays: 7 };
const today = "2026-11-05";

describe("mais tempo de aluguel: configuração", () => {
  it("ausente ou inválida fica desligada e dentro dos limites", () => {
    expect(sanitizeExtension(undefined)).toEqual({ enabled: false, maxPeriods: 3, kind: "percent", value: 50 });
    expect(sanitizeExtension({ enabled: "sim", maxPeriods: 9, kind: "percent", value: 900 })).toEqual({
      enabled: false,
      maxPeriods: 4,
      kind: "percent",
      value: 200,
    });
    expect(sanitizeExtension({ enabled: true, maxPeriods: 1, kind: "amount", value: -5 })).toEqual({
      enabled: true,
      maxPeriods: 2,
      kind: "amount",
      value: 0,
    });
    expect(mergeRentalSettings({}).extension).toEqual(sanitizeExtension(undefined));
  });

  it("jogo pode ficar de fora; desligado em Regras, só o prazo normal", () => {
    expect(maxPeriodsFor({}, { extension: on })).toBe(3);
    expect(maxPeriodsFor({ allowExtension: false }, { extension: on })).toBe(1);
    expect(maxPeriodsFor({}, { extension: { ...on, enabled: false } })).toBe(1);
    expect(maxPeriodsFor({}, null)).toBe(1);
  });

  it("períodos pedidos: ausente = 1; fora do limite ou quebrado = inválido", () => {
    expect(periodsOf(undefined, 3)).toBe(1);
    expect(periodsOf(2, 3)).toBe(2);
    expect(periodsOf(4, 3)).toBeNull();
    expect(periodsOf(0, 3)).toBeNull();
    expect(periodsOf(1.5, 3)).toBeNull();
    expect(periodsOf("2", 3)).toBeNull();
  });
});

describe("mais tempo de aluguel: preço e prazo", () => {
  it("porcentagem do preço por período a mais", () => {
    expect(periodPricing(game, { extension: on }, today, 1)).toMatchObject({ price: 3000, days: 7, extra: 0, periods: 1 });
    expect(periodPricing(game, { extension: on }, today, 2)).toMatchObject({ price: 4500, days: 14, extra: 1500 });
    expect(periodPricing(game, { extension: on }, today, 3)).toMatchObject({ price: 6000, days: 21, extra: 3000 });
  });

  it("valor fixo por período a mais", () => {
    const fixed = { ...on, kind: "amount" as const, value: 1000 };
    expect(periodPricing(game, { extension: fixed }, today, 3)).toMatchObject({ price: 5000, extra: 2000 });
  });

  it("promoção vale para o aluguel todo (o preço cheio também mostra os períodos)", () => {
    const promo = { allGames: { kind: "percent" as const, value: 20 } };
    expect(periodPricing(game, { extension: on, promotion: promo }, today, 2)).toMatchObject({ price: 3600, listPrice: 4500 });
  });

  it("textos", () => {
    expect(periodLabel(7)).toBe("1 semana");
    expect(periodLabel(21)).toBe("3 semanas");
    expect(periodLabel(10)).toBe("10 dias");
    expect(periodLabel(1)).toBe("1 dia");
    expect(extraRuleText({ kind: "percent", value: 50 })).toBe("+50% do preço por período a mais");
    expect(extraRuleText({ kind: "amount", value: 0 })).toBe("sem custo a mais");
    expect(extraPeriodPrice(2999, { kind: "percent", value: 50 })).toBe(1500);
  });
});

describe("mais tempo de aluguel: pedido", () => {
  const ctx = withSettings(makeCtx(), { extension: on });
  const input = (periods?: Record<string, number>) => ({ gameIds: ["g1"], startDate: "2026-11-05", rulesVersion: 1, ...(periods ? { periods } : {}) });

  it("dois períodos: devolução, dias e preço do período todo", () => {
    const plan = planOrder(input({ g1: 2 }), ctx);
    expect(plan).toMatchObject({ ok: true, items: [{ gameId: "g1", dueDate: "2026-11-19", rentalDays: 14, periods: 2, price: 6750 }] });
  });

  it("sem escolher, o prazo normal (como sempre)", () => {
    expect(planOrder(input(), ctx)).toMatchObject({ ok: true, items: [{ dueDate: "2026-11-12", rentalDays: 7, periods: 1, price: 4500 }] });
  });

  it("período não permitido é recusado (desligado, acima do máximo ou jogo de fora)", () => {
    expect(planOrder(input({ g1: 2 }), makeCtx())).toEqual({ ok: false, code: "period_not_allowed", gameId: "g1" });
    expect(planOrder(input({ g1: 4 }), ctx)).toMatchObject({ code: "period_not_allowed" });
    const out = { ...ctx, games: { ...ctx.games, g1: { ...ctx.games.g1, allowExtension: false } } };
    expect(planOrder(input({ g1: 2 }), out)).toMatchObject({ code: "period_not_allowed" });
  });

  it("a cópia precisa estar livre o período todo", () => {
    const later = withBooking(ctx, "g1", bk("u1", "2026-11-15", "2026-11-22", "reserved"));
    expect(planOrder(input(), later)).toMatchObject({ ok: true });
    expect(planOrder(input({ g1: 2 }), later)).toMatchObject({ ok: false, code: "game_unavailable" });
  });

  it("o aluguel gravado guarda os períodos", () => {
    const plan = planOrder(input({ g1: 3 }), ctx);
    if (!plan.ok) throw new Error("plano recusado");
    const { rentals, bookingsByGame } = buildOrderRecords(plan.items, {
      orderId: "o1",
      code: "ABC123",
      rentalIds: ["r1"],
      customerUid: "c1",
      customer: { name: "Ana", email: "a@a.com", phone: "61999999999" },
      gameNames: { g1: "Azul" },
      rulesVersion: 1,
    });
    expect(rentals[0]).toMatchObject({ periods: 3, rentalDays: 21, dueDate: "2026-11-26" });
    expect(bookingsByGame.g1[0]).toMatchObject({ startDate: "2026-11-05", dueDate: "2026-11-26" });
  });
});
