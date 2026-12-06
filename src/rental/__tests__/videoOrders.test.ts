import { describe, expect, it } from "vitest";
import { buildOrderRecords, buildRentalOrderDoc, planOrder } from "../orders";
import { planAdminOrder } from "../adminOrders";
import { checkoutItemsFor, refundForRental, rentalPrice } from "../payments";
import { makeCtx, withSettings } from "./fixtures";

const base = makeCtx();
const videos = { defaultPrice: 500, askBeforePayment: true, allowBuyLater: true, legacyAccess: "free" as const };
const ctx = withSettings(
  { ...base, games: { ...base.games, g1: { ...base.games.g1, videoCount: 2 } } },
  { videos },
);
const input = (gameIds: string[], chosen?: string[]) => ({
  gameIds,
  startDate: "2026-11-05",
  rulesVersion: 1,
  ...(chosen ? { videos: chosen } : {}),
});
const meta = (rentalIds: string[]) => ({
  orderId: "o1",
  code: "ABC123",
  rentalIds,
  customerUid: "c1",
  customer: { name: "Ana", email: "a@a.com", phone: "61999999999" },
  gameNames: { g1: "Azul", g2: "Catan" },
  rulesVersion: 1,
});

describe("pedido com vídeos de como jogar", () => {
  it("marcado: o aluguel guarda a compra e o pedido cobra jogo + vídeos", () => {
    const plan = planOrder(input(["g1", "g2"], ["g1"]), ctx);
    if (!plan.ok) throw new Error("plano recusado");
    expect(plan.items[0]).toMatchObject({ gameId: "g1", videoPrice: 500, video: { status: "included", price: 500, source: "order" } });
    // Jogo sem vídeo: nada de vídeo
    expect(plan.items[1]).toMatchObject({ gameId: "g2", videoPrice: 0 });
    expect(plan.items[1].video).toBeUndefined();

    const { rentals } = buildOrderRecords(plan.items, meta(["r1", "r2"]));
    expect(rentals[0].video).toEqual({ status: "included", price: 500, source: "order" });
    // O preço do aluguel continua sendo só o do jogo
    expect(rentals[0].price).toBe(plan.items[0].price);

    const order = buildRentalOrderDoc(rentals, { ...meta(["r1", "r2"]) });
    expect(order.items[0]).toMatchObject({ rentalId: "r1", price: plan.items[0].price + 500, videoPrice: 500 });
    expect(order.total).toBe(plan.items[0].price + 500 + plan.items[1].price);
  });

  it("não marcado: fica registrado como oferecido, sem cobrar", () => {
    const plan = planOrder(input(["g1"]), ctx);
    if (!plan.ok) throw new Error("plano recusado");
    expect(plan.items[0]).toMatchObject({ videoPrice: 0, video: { status: "declined", price: 500 } });
    const { rentals } = buildOrderRecords(plan.items, meta(["r1"]));
    expect(buildRentalOrderDoc(rentals, meta(["r1"])).total).toBe(plan.items[0].price);
  });

  it("vídeos grátis no jogo: incluídos sem custo, mesmo sem marcar", () => {
    const free = { ...ctx, games: { ...ctx.games, g1: { ...ctx.games.g1, videoPack: { pricing: "free" as const } } } };
    const plan = planOrder(input(["g1"]), free);
    expect(plan).toMatchObject({ ok: true, items: [{ videoPrice: 0, video: { status: "included", price: 0, source: "free" } }] });
  });

  it("promoção não vale para os vídeos", () => {
    const promo = withSettings(ctx, { promotion: { allGames: { kind: "percent", value: 50 } } });
    const plan = planOrder(input(["g1"], ["g1"]), promo);
    if (!plan.ok) throw new Error("plano recusado");
    expect(plan.items[0].videoPrice).toBe(500);
    expect(plan.items[0].listPrice).toBeDefined();
  });

  it("pagamento: os vídeos vão como item próprio; reembolso do jogo devolve os vídeos junto", () => {
    const items = [{ rentalId: "r1", gameId: "g1", gameName: "Azul", price: 5000, videoPrice: 500 }];
    expect(checkoutItemsFor(items)).toEqual([
      { id: "r1", title: "Aluguel: Azul", unitPrice: 4500 },
      { id: "r1-videos", title: "Vídeos de como jogar: Azul", unitPrice: 500 },
    ]);
    expect(rentalPrice({ items }, "r1")).toBe(5000);
    expect(refundForRental({ items, total: 5000 }, "r1", "full", 0)).toBe(5000);
  });

  it("balcão: o admin marca os vídeos (origem balcão)", () => {
    const admin = { today: ctx.today, settings: ctx.settings, customer: ctx.customer, activeGamesCount: 0, games: ctx.games };
    expect(planAdminOrder({ gameIds: ["g1"], startDate: "2026-11-05", overrides: [], videos: ["g1"] }, admin)).toMatchObject({
      ok: true,
      items: [{ videoPrice: 500, video: { status: "included", source: "counter" } }],
    });
  });
});
