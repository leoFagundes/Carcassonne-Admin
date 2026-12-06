import { describe, expect, it } from "vitest";
import { computeBill, type BillComanda, type BillLine } from "../bill";
import { DEFAULT_CLOSING_RULES } from "../closingRules";
import { billFallbackItems, billPrintRows as printRows, changeCents, paidCents, printableFromBill, printMoney, type Payment, type PrintableBill } from "../contas";
import type { BillResult } from "../bill";

const billPrintRows = (bill: BillResult, opts: Parameters<typeof printRows>[1]) => printRows(printableFromBill(bill) as PrintableBill, opts);
import { sanitizePrintJob, ticketLayout, ticketText } from "../printJobs";

const THU = Date.parse("2026-12-11T00:00:00Z");
const line = (id: string, code: number, name: string, unitCents: number, qty = 1): BillLine => ({ id, kind: "item", code, name, detail: "", qty, unitCents });
const comanda = (id: string, number: number, lines: BillLine[]): BillComanda => ({ id, number, table: 5, openedAt: THU, lines });

const pay = (methodName: string, amountCents: number, receivedCents: number | null = null): Payment => ({
  id: methodName,
  methodId: methodName.toLowerCase(),
  methodName,
  kind: "outro",
  amountCents,
  receivedCents,
  person: "",
});

describe("dinheiro na impressão", () => {
  it("formata com milhar e vírgula, sem símbolo", () => {
    expect(printMoney(123456)).toBe("1.234,56");
    expect(printMoney(5)).toBe("0,05");
    expect(printMoney(-1800)).toBe("-18,00");
  });
});

describe("pagamentos", () => {
  it("soma o que foi pago e calcula o troco do dinheiro", () => {
    expect(paidCents([pay("Pix", 5000), pay("Dinheiro", 2000, 5000)])).toBe(7000);
    expect(changeCents(pay("Dinheiro", 2000, 5000))).toBe(3000);
    expect(changeCents(pay("Dinheiro", 2000, null))).toBe(0);
  });
});

describe("conta impressa", () => {
  const a = comanda("a", 1001, [line("o1:1", 101, "Chopp", 1800), line("o2:1", 101, "Chopp", 1800), line("o2:2", 300, "Batata", 3000)]);
  const bill = computeBill(
    [a],
    DEFAULT_CLOSING_RULES,
    [{ id: "x", target: { kind: "linha", lineId: "o2:2", qty: 1 }, mode: "cortesia", amount: 0, reason: "Aniversariante", byName: "G" }],
    { service: true, autoCombos: true },
  );

  it("junta o mesmo item lançado em envios diferentes e mostra a cortesia", () => {
    const rows = billPrintRows(bill, { serviceOn: true });
    expect(rows).toEqual([
      { left: "2x Chopp", right: "36,00" },
      { left: "1x Batata", right: "30,00" },
      { left: "cortesia: Aniversariante", right: "-30,00", sub: true },
      { left: "1x Entrada", right: "25,00" },
      { rule: true },
      { left: "Subtotal", right: "61,00" },
      { left: "Serviço 10%", right: "3,60" },
      { left: "TOTAL", right: "R$ 64,60", bold: true },
    ]);
  });

  it("com divisão e pagamentos no fim", () => {
    const rows = billPrintRows(bill, { serviceOn: true, shares: [{ label: "Pessoa 1", cents: 3230 }, { label: "Pessoa 2", cents: 3230 }], payments: [pay("Pix", 6460)] });
    const tail = rows.slice(-5);
    expect(tail).toEqual([
      { rule: true },
      { left: "Pessoa 1", right: "32,30" },
      { left: "Pessoa 2", right: "32,30" },
      { rule: true },
      { left: "Pago: Pix", right: "64,60" },
    ]);
  });

  it("serviço retirado aparece escrito", () => {
    const off = computeBill([a], DEFAULT_CLOSING_RULES, [], { service: false, autoCombos: true });
    expect(billPrintRows(off, { serviceOn: false })).toContainEqual({ left: "Serviço retirado", sub: true });
  });

  it("o programa antigo imprime uma versão simples pelos itens", () => {
    const items = billFallbackItems(billPrintRows(bill, { serviceOn: true }));
    expect(items[0]).toEqual({ qty: 1, name: "2x Chopp  36,00" });
    expect(items.at(-1)).toEqual({ qty: 1, name: "TOTAL  R$ 64,60" });
  });

  it("o programa desenha a conta com valores à direita", () => {
    const job = sanitizePrintJob("abcdef123", {
      kind: "teste",
      sector: "Bar",
      comanda: "1001",
      table: "5",
      items: [],
      bill: billPrintRows(bill, { serviceOn: true }),
      status: "pendente",
      createdAt: THU,
    });
    expect(job.bill).toHaveLength(8);
    const text = ticketText(ticketLayout(job, 32, THU), 32);
    expect(text).toContain("C O N T A");
    expect(text).toContain("*** TESTE ***");
    expect(text).toContain("2x Chopp                   36,00");
    expect(text).toContain("\n cortesia: Aniversariante -30,00\n");
    expect(text).toContain("TOTAL                   R$ 64,60");
  });
});

describe("conta gravada", () => {
  it("lida do banco reimprime igual ao cálculo", async () => {
    const { contaDocFrom, sanitizeConta, billPrintRows: rowsOf } = await import("../contas");
    const { computeBill: compute } = await import("../bill");
    const a: BillComanda = { id: "a", number: 1001, table: 5, openedAt: THU, lines: [{ id: "o:1", kind: "item", code: 1, name: "Chopp", detail: "", qty: 2, unitCents: 1800 }] };
    const adjustments = [{ id: "x", target: { kind: "conta" as const }, mode: "percentual" as const, amount: 1000, reason: "Casa", byName: "G" }];
    const bill = compute([a], DEFAULT_CLOSING_RULES, adjustments, { service: true, autoCombos: true });
    const doc = contaDocFrom({
      bill,
      treino: true,
      comandas: [a],
      workday: "2026-12-10",
      options: { service: true, autoCombos: true },
      rules: DEFAULT_CLOSING_RULES,
      adjustments,
      split: { mode: "igual", shares: [] },
      payments: [pay("Pix", bill.totalCents)],
      closedBy: "u",
      closedByName: "G",
    });
    const back = sanitizeConta("c1", JSON.parse(JSON.stringify(doc)));
    expect(back.totalCents).toBe(bill.totalCents);
    expect(rowsOf(back, { serviceOn: true })).toEqual(rowsOf(printableFromBill(bill), { serviceOn: true }));
    expect(back.payments[0]).toMatchObject({ methodName: "Pix", amountCents: bill.totalCents });
  });
});
