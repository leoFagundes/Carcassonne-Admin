import { describe, expect, it } from "vitest";
import { contasExportSheets } from "../contasExport";
import { monthRange } from "../workday";
import type { Conta } from "../contas";

const row = (label: string, qty: number, gross: number, over: Record<string, unknown> = {}) => ({ key: label, type: "item", label, detail: "", qty, grossCents: gross, discountCents: 0, netCents: gross, adjust: null, adjustAmount: 0, reason: "", auto: null, comandaId: "c", ...over });
const pay = (methodName: string, amountCents: number) => ({ id: methodName, methodId: methodName, methodName, kind: "pix", amountCents, receivedCents: null, person: "" });
// 2026-12-10 21:35 em Brasília
const AT = Date.parse("2026-12-11T00:35:00Z");
const conta = (id: string, over: Partial<Conta> = {}) =>
  ({ id, workday: "2026-12-10", numbers: [1001], tables: [4], rows: [], payments: [], adjustments: [], contaAdjustments: [], subtotalCents: 0, contaDiscountCents: 0, serviceCents: 0, totalCents: 0, closedAt: AT, closedByName: "Ana", reopenedAt: null, canceled: null, teste: false, cpf: "", ...over }) as unknown as Conta;

const CONTAS = [
  conta("a", {
    numbers: [1001, 1002],
    cpf: "52998224725",
    rows: [row("Chopp", 2, 3600, { code: 101 }), row("Pizza", 1, 4500, { code: 201, adjust: "cortesia", discountCents: 4500, netCents: 0, reason: "Aniversário" })] as never,
    subtotalCents: 3600,
    contaDiscountCents: 100,
    serviceCents: 350,
    totalCents: 3850,
    payments: [pay("Pix", 2000), pay("Crédito", 1850)] as never,
  }),
  conta("b", { closedAt: AT + 3_600_000, rows: [row("Chopp", 1, 1800, { code: 101 })] as never, subtotalCents: 1800, totalCents: 1800, payments: [pay("Pix", 1800)] as never }),
  conta("t", { teste: true, totalCents: 999 }),
];

describe("planilha das contas (Estatísticas → Excel)", () => {
  const [contas, itens, porCodigo] = contasExportSheets(CONTAS);
  it("aba Contas: uma linha por conta, uma coluna por forma de pagamento; teste fica de fora", () => {
    expect(contas.name).toBe("Contas");
    expect(contas.rows).toEqual([
      ["Dia", "Fechada às", "Comandas", "Mesa", "CPF", "Subtotal (R$)", "Desconto na conta (R$)", "Serviço (R$)", "Total (R$)", "Pix (R$)", "Crédito (R$)", "Quem fechou"],
      ["10/12/2026", "21:35", "1001 + 1002", "4", "529.982.247-25", 36, 1, 3.5, 38.5, 20, 18.5, "Ana"],
      ["10/12/2026", "22:35", "1001", "4", "", 18, 0, 0, 18, 18, 0, "Ana"],
    ]);
  });
  it("aba Itens das contas: código, quantidade, valor cheio, desconto e valor", () => {
    expect(itens.name).toBe("Itens das contas");
    expect(itens.rows[0]).toEqual(["Dia", "Fechada às", "Comandas", "CPF", "Código", "Item", "Qtd", "Valor cheio (R$)", "Desconto (R$)", "Valor (R$)", "Observação"]);
    expect(itens.rows.slice(1)).toEqual([
      ["10/12/2026", "21:35", "1001 + 1002", "529.982.247-25", 101, "Chopp", 2, 36, 0, 36, ""],
      ["10/12/2026", "21:35", "1001 + 1002", "529.982.247-25", 201, "Pizza", 1, 45, 45, 0, "cortesia: Aniversário"],
      ["10/12/2026", "22:35", "1001", "", 101, "Chopp", 1, 18, 0, 18, ""],
    ]);
  });
  it("aba Itens por código: o período somado", () => {
    expect(porCodigo.name).toBe("Itens por código");
    expect(porCodigo.rows).toEqual([
      ["Código", "Item", "Qtd", "Valor cheio (R$)", "Valor (R$)"],
      [101, "Chopp", 3, 54, 54],
      [201, "Pizza", 1, 45, 0],
    ]);
  });
});

describe("meses (período das Estatísticas)", () => {
  it("este mês: do dia 1 até hoje; mês passado: o mês inteiro (vira o ano)", () => {
    expect(monthRange("2026-12-09", 0)).toEqual({ from: "2026-12-01", to: "2026-12-09" });
    expect(monthRange("2026-12-09", -1)).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(monthRange("2026-01-15", -1)).toEqual({ from: "2025-12-01", to: "2025-12-31" });
    expect(monthRange("2026-03-31", -1)).toEqual({ from: "2026-02-01", to: "2026-02-28" });
  });
});
