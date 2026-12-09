import { describe, expect, it } from "vitest";
import { contaLines, dayItems, listingContas } from "../dayListing";
import type { Conta } from "../contas";

const row = (label: string, qty: number, gross: number, over: Record<string, unknown> = {}) => ({
  key: `${label}:${Math.random()}`,
  type: "item",
  label,
  detail: "",
  qty,
  grossCents: gross,
  discountCents: 0,
  netCents: gross,
  adjust: null,
  adjustAmount: 0,
  reason: "",
  auto: null,
  comandaId: "c",
  ...over,
});
const conta = (over: Partial<Conta>) =>
  ({ id: "x", numbers: [1001], rows: [], payments: [], adjustments: [], contaAdjustments: [], serviceCents: 0, totalCents: 0, closedAt: 0, reopenedAt: null, canceled: null, teste: false, cpf: "", ...over }) as unknown as Conta;

describe("Resumo do dia: contas que entram", () => {
  it("sem teste, reaberta ou cancelada; da mais antiga para a mais nova", () => {
    const list = listingContas([
      conta({ id: "b", closedAt: 20 }),
      conta({ id: "a", closedAt: 10 }),
      conta({ id: "t", closedAt: 5, teste: true }),
      conta({ id: "r", closedAt: 6, reopenedAt: 7 }),
      conta({ id: "c", closedAt: 8, canceled: { reason: "x" } }),
    ]);
    expect(list.map((c) => c.id)).toEqual(["a", "b"]);
  });
});

describe("Resumo do dia: linhas de uma conta", () => {
  it("junta o mesmo item de envios diferentes; desconto fica na linha; cancelado não sai", () => {
    const c = conta({
      rows: [
        row("Chopp", 2, 3600, { code: 101 }),
        row("Pizza", 1, 4500, { code: 201, adjust: "cortesia", discountCents: 4500, netCents: 0, reason: "Aniversário" }),
        row("Chopp", 1, 1800, { code: 101 }),
        row("Batata", 1, 3000, { code: 300, adjust: "cancelar", discountCents: 3000, netCents: 0 }),
        row("Entrada", 1, 2000, { type: "entrada", auto: "consumo", discountCents: 1000, netCents: 1000 }),
        row("CarcaPromo", 1, 8300, { type: "combo", detail: "Chopp + Pizza", partCodes: [101, 201], discountCents: 1100, netCents: 7200 }),
        row("Água", 1, 500),
      ] as never,
    });
    expect(contaLines(c)).toEqual([
      { code: 101, qty: 3, label: "Chopp", grossCents: 5400, discountCents: 0, netCents: 5400, note: "" },
      { code: 201, qty: 1, label: "Pizza", grossCents: 4500, discountCents: 4500, netCents: 0, note: "cortesia: Aniversário" },
      { code: null, qty: 1, label: "Entrada", grossCents: 2000, discountCents: 1000, netCents: 1000, note: "desconto por consumo" },
      { code: null, partCodes: [101, 201], qty: 1, label: "CarcaPromo", grossCents: 8300, discountCents: 1100, netCents: 7200, note: "combo: Chopp + Pizza" },
      { code: null, qty: 1, label: "Água", grossCents: 500, discountCents: 0, netCents: 500, note: "" },
    ]);
  });
});

describe("Resumo do dia: itens somados", () => {
  it("soma por código e nome no dia; entradas numa linha só; ordem por código, sem código no fim", () => {
    const list = [
      conta({ rows: [row("Chopp", 2, 3600, { code: 101 }), row("Entrada", 1, 2000, { type: "entrada" })] as never }),
      conta({
        rows: [
          row("Chopp", 1, 1800, { code: 101, adjust: "valor", discountCents: 300, netCents: 1500 }),
          row("Refri", 1, 800, { code: 102 }),
          row("Entrada", 1, 2500, { type: "entrada", discountCents: 2500, netCents: 0, adjust: "cortesia" }),
          row("Batata", 1, 3000, { code: 300, adjust: "cancelar", discountCents: 3000, netCents: 0 }),
          row("CarcaPromo", 1, 8300, { type: "combo", detail: "Chopp + Pizza", partCodes: [101, 201], discountCents: 1100, netCents: 7200 }),
        ] as never,
      }),
    ];
    expect(dayItems(list)).toEqual([
      { code: 101, label: "Chopp", qty: 3, grossCents: 5400, netCents: 5100 },
      { code: 102, label: "Refri", qty: 1, grossCents: 800, netCents: 800 },
      { code: null, label: "CarcaPromo", qty: 1, grossCents: 8300, netCents: 7200 },
      { code: null, label: "Entrada", qty: 2, grossCents: 4500, netCents: 2000 },
    ]);
  });
});
