import { describe, expect, it } from "vitest";
import type { RentalOrderType, RentalType, VideoPurchase } from "@/types";
import { paymentFees, purchasesFrom, rentalSummary, videoStats } from "@/rental/stats";

function rental(over: Partial<RentalType> = {}): RentalType {
  return {
    orderId: "o1",
    code: "AB12",
    customerUid: "u1",
    customer: { name: "Ana", email: "a@a.com", phone: "11999999999" },
    gameId: "g1",
    gameName: "Catan",
    unitId: "c1",
    unitLabel: "Cópia 1",
    price: 1000,
    rentalDays: 7,
    startDate: "2026-11-01",
    dueDate: "2026-11-08",
    status: "reserved",
    rulesVersion: 1,
    ...over,
  };
}

type Purchase = Pick<VideoPurchase, "amount" | "status" | "providerPaymentId" | "paidAt" | "fee" | "netAmount" | "refundedAt" | "createdAt">;
const purchase = (over: Partial<Purchase> = {}): Purchase => ({
  amount: 500,
  status: "approved",
  providerPaymentId: "mp1",
  paidAt: Date.parse("2026-11-03T15:00:00Z"),
  createdAt: Date.parse("2026-11-03T14:50:00Z"),
  ...over,
});

describe("vídeos nas estatísticas", () => {
  const rentals = [
    rental({ video: { status: "included", price: 500, source: "order" } }),
    rental({ gameId: "g2", gameName: "Azul", video: { status: "included", price: 700, source: "later", purchaseId: "vp1" } }),
    rental({ video: { status: "declined", price: 500 } }),
    rental({ gameId: "g2", gameName: "Azul", video: { status: "included", price: 0, source: "free" } }),
    rental({ video: { status: "included", price: 500, source: "counter" } }),
    // Cancelado: não conta
    rental({ status: "canceled", video: { status: "included", price: 500, source: "order" } }),
    // Jogo sem vídeos
    rental({ gameId: "g3", gameName: "Ticket" }),
  ];

  it("receita: jogo e vídeos separados, total soma os dois", () => {
    const summary = rentalSummary(rentals, [], null);
    expect(summary.rentalRevenue).toBe(6000);
    expect(summary.videoRevenue).toBe(1700);
    expect(summary.revenue).toBe(7700);
  });

  it("adesão: vendidos sobre oferecidos pagos (grátis fica fora da conta)", () => {
    const v = videoStats(rentals);
    expect(v).toMatchObject({ revenue: 1700, paid: 3, free: 1, declined: 1, attachRate: 75 });
    expect(v.bySource).toEqual({ order: 1, counter: 1, later: 1 });
    expect(v.games[0]).toEqual({ name: "Catan", vendas: 2, recusas: 1, receita: 1000 });
    expect(v.games[1]).toEqual({ name: "Azul", vendas: 1, recusas: 0, receita: 700 });
    expect(videoStats([])).toMatchObject({ paid: 0, attachRate: 0 });
  });

  it("compras avulsas entram nas taxas do Mercado Pago e nos reembolsos", () => {
    const orders: Pick<RentalOrderType, "paymentMode" | "payment" | "total">[] = [];
    const list = [purchase({ fee: 25, netAmount: 475 }), purchase({ status: "pending", providerPaymentId: undefined, paidAt: undefined })];
    expect(paymentFees(orders, list)).toMatchObject({ paidOnline: 1, gross: 500, fees: 25, net: 475, missing: 0 });

    const refunded = [purchase({ status: "refunded", refundedAt: Date.parse("2026-11-04T15:00:00Z") })];
    expect(rentalSummary([], [], "2026-11-01", refunded).refunded).toBe(500);
    expect(rentalSummary([], [], "2026-11-05", refunded).refunded).toBe(0);
  });

  it("compras no período pela data do pagamento (ou da criação)", () => {
    const list = [purchase(), purchase({ paidAt: Date.parse("2026-10-03T15:00:00Z") }), purchase({ paidAt: undefined, createdAt: Date.parse("2026-11-20T15:00:00Z") })];
    expect(purchasesFrom(list, "2026-11-01")).toHaveLength(2);
    expect(purchasesFrom(list, null)).toHaveLength(3);
  });
});
