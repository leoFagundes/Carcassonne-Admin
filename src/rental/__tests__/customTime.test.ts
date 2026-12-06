import { describe, expect, it } from "vitest";
import {
  MAX_EXTRA_CHARGE,
  MAX_EXTRA_DAYS,
  customTimeLabel,
  extraCharge,
  parseCustomTimes,
  suggestedPerDay,
} from "../customTime";
import { planAdminOrder } from "../adminOrders";
import { planItems } from "../orders";
import { bk, makeCtx, withSettings } from "./fixtures";

const ctx = makeCtx();
const admin = { today: ctx.today, settings: ctx.settings, customer: ctx.customer, activeGamesCount: 0, games: ctx.games };

describe("tempo combinado no balcão", () => {
  it("cobra por dia ou um valor fechado", () => {
    expect(extraCharge({ extraDays: 5, charge: "per_day", amount: 500 })).toBe(2500);
    expect(extraCharge({ extraDays: 5, charge: "total", amount: 2000 })).toBe(2000);
    expect(customTimeLabel({ extraDays: 5, charge: "per_day", amount: 500 }, (c) => `R$${c / 100}`)).toBe("+5 dias × R$5");
    expect(customTimeLabel({ extraDays: 1, charge: "total", amount: 2000 }, (c) => `R$${c / 100}`)).toBe("+1 dia por R$20");
  });

  it("sugere o preço do jogo dividido pelos dias do prazo", () => {
    expect(suggestedPerDay({ price: 4500, rentalDays: 7 })).toBe(643);
    expect(suggestedPerDay({ price: 4500, rentalDays: 0 })).toBe(0);
  });

  it("lê do pedido só o que é válido", () => {
    const ok = parseCustomTimes({ g1: { extraDays: 3, charge: "total", amount: 0 } }, ["g1"]);
    expect(ok).toEqual({ g1: { extraDays: 3, charge: "total", amount: 0 } });
    expect(parseCustomTimes(undefined, ["g1"])).toBeUndefined();
    expect(parseCustomTimes({ g2: { extraDays: 3, charge: "total", amount: 0 } }, ["g1"])).toBeNull();
    expect(parseCustomTimes({ g1: { extraDays: 0, charge: "total", amount: 0 } }, ["g1"])).toBeNull();
    expect(parseCustomTimes({ g1: { extraDays: MAX_EXTRA_DAYS + 1, charge: "total", amount: 0 } }, ["g1"])).toBeNull();
    expect(parseCustomTimes({ g1: { extraDays: 2.5, charge: "total", amount: 0 } }, ["g1"])).toBeNull();
    expect(parseCustomTimes({ g1: { extraDays: 2, charge: "x", amount: 0 } }, ["g1"])).toBeNull();
    expect(parseCustomTimes({ g1: { extraDays: 2, charge: "per_day", amount: -1 } }, ["g1"])).toBeNull();
    // O total a mais tem teto (erro de digitação não vira cobrança enorme)
    expect(parseCustomTimes({ g1: { extraDays: 60, charge: "per_day", amount: MAX_EXTRA_CHARGE } }, ["g1"])).toBeNull();
  });

  it("balcão: mais dias e o valor a mais no aluguel, com a devolução mais tarde", () => {
    const normal = planAdminOrder({ gameIds: ["g1"], startDate: "2026-11-05", overrides: [] }, admin);
    const longer = planAdminOrder(
      { gameIds: ["g1"], startDate: "2026-11-05", overrides: [], customTime: { g1: { extraDays: 5, charge: "per_day", amount: 500 } } },
      admin,
    );
    if (!normal.ok || !longer.ok) throw new Error("plano recusado");
    const [a] = normal.items;
    const [b] = longer.items;
    expect(b.rentalDays).toBe(a.rentalDays + 5);
    expect(b.price).toBe(a.price + 2500);
    expect(b.dueDate > a.dueDate).toBe(true);
    expect(b.periods).toBe(1);
    expect(b.extraTime).toEqual({ days: 5, charge: "per_day", amount: 500, total: 2500 });
  });

  it("promoção vale só sobre o aluguel, nunca sobre os dias a mais", () => {
    const promo = withSettings(ctx, { promotion: { allGames: { kind: "percent", value: 50 } } });
    const plan = planAdminOrder(
      { gameIds: ["g1"], startDate: "2026-11-05", overrides: [], customTime: { g1: { extraDays: 2, charge: "total", amount: 1000 } } },
      { ...admin, settings: promo.settings },
    );
    if (!plan.ok) throw new Error("plano recusado");
    const base = Math.round(ctx.games.g1.price / 2);
    expect(plan.items[0].price).toBe(base + 1000);
    expect(plan.items[0].listPrice).toBe(ctx.games.g1.price + 1000);
  });

  it("vale mesmo com o mais tempo desligado no jogo; o site não pode usar", () => {
    const off = { ...admin, games: { ...admin.games, g1: { ...admin.games.g1, allowExtension: false } } };
    const plan = planAdminOrder(
      { gameIds: ["g1"], startDate: "2026-11-05", overrides: [], customTime: { g1: { extraDays: 1, charge: "total", amount: 0 } } },
      off,
    );
    expect(plan.ok).toBe(true);
    const site = planItems(["g1"], "2026-11-05", ctx, undefined, undefined, "order", { g1: { extraDays: 1, charge: "total", amount: 0 } });
    expect(site).toMatchObject({ ok: false, code: "period_not_allowed" });
  });

  it("não junta com o mais tempo das Regras no mesmo jogo", () => {
    const plan = planAdminOrder(
      {
        gameIds: ["g1"],
        startDate: "2026-11-05",
        overrides: [],
        periods: { g1: 2 },
        customTime: { g1: { extraDays: 1, charge: "total", amount: 0 } },
      },
      admin,
    );
    expect(plan).toMatchObject({ ok: false, code: "period_not_allowed" });
  });

  it("a cópia precisa estar livre nos dias a mais", () => {
    const busy = {
      ...admin,
      games: {
        ...admin.games,
        g1: {
          ...admin.games.g1,
          bookings: [bk("u1", "2026-11-14", "2026-11-20", "reserved")],
        },
      },
    };
    const fits = planAdminOrder({ gameIds: ["g1"], startDate: "2026-11-05", overrides: [] }, busy);
    const tooLong = planAdminOrder(
      { gameIds: ["g1"], startDate: "2026-11-05", overrides: [], customTime: { g1: { extraDays: 10, charge: "total", amount: 0 } } },
      busy,
    );
    expect(fits.ok).toBe(true);
    expect(tooLong).toMatchObject({ ok: false, code: "game_unavailable" });
  });
});
