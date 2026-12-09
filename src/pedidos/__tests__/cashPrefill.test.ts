import { describe, expect, it } from "vitest";
import { cashPrefill, parsePrefill } from "../cashPrefill";
import type { Conta } from "../contas";

const pay = (methodId: string, methodName: string, amountCents: number) => ({ id: methodId + amountCents, methodId, methodName, kind: "pix", amountCents, receivedCents: null, person: "" });
const conta = (id: string, over: Partial<Conta> = {}) =>
  ({ id, numbers: [1001], rows: [], payments: [], adjustments: [], contaAdjustments: [], serviceCents: 0, totalCents: 0, reopenedAt: null, canceled: null, teste: false, ...over }) as unknown as Conta;
const METHODS = [
  { id: "pix", name: "Pix" },
  { id: "cred", name: "Crédito" },
  { id: "din", name: "Dinheiro" },
];

describe("Levar para o Caixa", () => {
  const p = cashPrefill(
    "2026-12-09",
    [
      conta("a", { numbers: [1001, 1002], serviceCents: 1000, totalCents: 11000, payments: [pay("pix", "Pix", 6000), pay("cred", "Crédito", 5000)] as never }),
      // forma da lista padrão (id diferente), mas com o mesmo nome no Caixa
      conta("b", { serviceCents: 300, totalCents: 3300, payments: [pay("dinheiro", "dinheiro", 3300)] as never }),
      // forma que o Caixa não tem
      conta("c", { serviceCents: 0, totalCents: 1500, payments: [pay("vale", "Vale-refeição", 1500)] as never }),
      conta("t", { teste: true, totalCents: 9999, payments: [pay("pix", "Pix", 9999)] as never }),
      conta("r", { reopenedAt: 1, totalCents: 8888, payments: [pay("pix", "Pix", 8888)] as never }),
    ],
    METHODS,
    2,
  );
  it("soma cada forma pelo id do Caixa; acha pelo nome quando o id não bate", () => {
    expect(p.amounts).toEqual({ pix: 6000, cred: 5000, din: 3300 });
  });
  it("forma que o Caixa não tem fica separada (para lançar à mão)", () => {
    expect(p.unmatched).toEqual([{ name: "Vale-refeição", cents: 1500 }]);
  });
  it("repique = serviço; clientes = comandas; sem teste e reaberta", () => {
    expect([p.repique, p.customers, p.contas, p.totalCents, p.openComandas]).toEqual([1300, 4, 3, 15800, 2]);
  });
  it("lido de volta só para o mesmo dia e com o formato certo", () => {
    const raw = JSON.stringify(p);
    expect(parsePrefill(raw, "2026-12-09")).toEqual(p);
    expect(parsePrefill(raw, "2026-12-10")).toBeNull();
    expect(parsePrefill("{oops", "2026-12-09")).toBeNull();
    expect(parsePrefill(JSON.stringify({ ...p, amounts: { pix: "10" } }), "2026-12-09")).toBeNull();
    expect(parsePrefill(null, "2026-12-09")).toBeNull();
  });
});
