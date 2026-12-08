import { describe, expect, it } from "vitest";
import { daySummary } from "../daySummary";
import type { Conta } from "../contas";

const row = (label: string, qty: number, gross: number, over: Record<string, unknown> = {}) => ({ key: label, type: "item", label, detail: "", qty, grossCents: gross, discountCents: 0, netCents: gross, adjust: null, adjustAmount: 0, reason: "", auto: null, comandaId: "c", ...over });
const pay = (methodName: string, amountCents: number) => ({ id: methodName, methodId: methodName, methodName, kind: "pix", amountCents, receivedCents: null, person: "" });
const conta = (over: Partial<Conta>) =>
  ({ id: "x", numbers: [1001], rows: [], payments: [], adjustments: [], contaAdjustments: [], serviceCents: 0, totalCents: 0, reopenedAt: null, canceled: null, closedByName: "Caixa", ...over }) as unknown as Conta;

const CONTAS = [
  conta({
    numbers: [1001, 1002],
    totalCents: 11000,
    serviceCents: 1000,
    payments: [pay("Pix", 6000), pay("Crédito", 5000)] as never,
    rows: [
      row("Chopp", 3, 5400),
      row("Pizza", 1, 4500, { adjust: "percentual", discountCents: 900, netCents: 3600, reason: "Funcionário" }),
      row("Entrada", 2, 5000, { type: "entrada", auto: "consumo", discountCents: 1000, netCents: 4000 }),
      row("Batata", 1, 2000, { adjust: "cancelar", discountCents: 2000, netCents: 0, reason: "Saiu errado" }),
    ] as never,
    adjustments: [{ id: "a", target: { kind: "conta" }, mode: "percentual", amount: 2000, reason: "Funcionário", byName: "Gerente" }] as never,
  }),
  conta({ numbers: [1003], totalCents: 3000, payments: [pay("Pix", 3000)] as never, rows: [row("Chopp", 1, 1800), row("Refri", 1, 700, { adjust: "cortesia", discountCents: 700, netCents: 0, reason: "Aniversário" })] as never }),
  conta({ numbers: [1004], totalCents: 0, canceled: { reason: "Cliente desistiu" }, closedByName: "Gerente", rows: [row("Pizza", 1, 4500, { adjust: "cancelar", discountCents: 4500, netCents: 0 })] as never }),
  conta({ numbers: [1005], totalCents: 9999, reopenedAt: 5, payments: [pay("Pix", 9999)] as never, rows: [row("Chopp", 9, 9999)] as never }),
];

describe("resumo do dia", () => {
  const s = daySummary(CONTAS);
  it("números do topo: só contas que valem (sem reaberta e sem cancelada)", () => {
    expect(s.totalCents).toBe(14000);
    expect(s.contas).toBe(2);
    expect(s.comandas).toBe(3);
    expect(s.ticketCents).toBe(4667);
    expect(s.serviceCents).toBe(1000);
    expect(s.reopened).toBe(1);
  });
  it("formas de pagamento, da maior para a menor", () => {
    expect(s.payments).toEqual([
      { name: "Pix", cents: 9000, count: 2 },
      { name: "Crédito", cents: 5000, count: 1 },
    ]);
  });
  it("descontos e cortesias por motivo, com quem deu; consumo à parte", () => {
    expect(s.discounts).toEqual([
      { reason: "Funcionário", kind: "desconto", cents: 900, count: 1, by: ["Gerente"] },
      { reason: "Aniversário", kind: "cortesia", cents: 700, count: 1, by: [] },
    ]);
    expect(s.consumoCents).toBe(1000);
  });
  it("cancelamentos: comandas inteiras e itens cancelados na conta", () => {
    expect(s.canceledComandas).toEqual([{ numbers: [1004], reason: "Cliente desistiu", byName: "Gerente", cents: 4500 }]);
    expect(s.canceledItems).toEqual([{ label: "Batata", qty: 1, cents: 2000, reason: "Saiu errado" }]);
  });
  it("mais pedidos: quantidade, sem entrada e sem cancelado", () => {
    expect(s.topItems).toEqual([
      { label: "Chopp", qty: 4, cents: 7200 },
      { label: "Pizza", qty: 1, cents: 3600 },
      { label: "Refri", qty: 1, cents: 0 },
    ]);
  });
});
