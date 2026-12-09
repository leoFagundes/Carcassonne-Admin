import { describe, expect, it } from "vitest";
import { computeBill, type BillComanda, type BillLine } from "../bill";
import { DEFAULT_CLOSING_RULES } from "../closingRules";
import { billPrintRows, printableFromBill, sanitizeConta, type ContaRow, type PrintableBill } from "../contas";
import { sanitizePrintJob, ticketLayout, ticketText } from "../printJobs";

const THU = Date.parse("2026-12-11T00:00:00Z");
const line = (id: string, code: number, name: string, unitCents: number): BillLine => ({ id, kind: "item", code, name, detail: "", qty: 1, unitCents });
const comanda = (lines: BillLine[]): BillComanda => ({ id: "a", number: 1001, table: 5, openedAt: THU, lines });

const row = (over: Partial<ContaRow>): ContaRow => ({
  key: "k",
  type: "item",
  label: "Item",
  detail: "",
  qty: 1,
  grossCents: 0,
  discountCents: 0,
  netCents: 0,
  adjust: null,
  adjustAmount: 0,
  reason: "",
  auto: null,
  comandaId: null,
  ...over,
});
const printable = (rows: ContaRow[], over: Partial<PrintableBill> = {}): PrintableBill => ({
  rows,
  subtotalCents: rows.reduce((s, r) => s + r.netCents, 0),
  contaAdjustments: [],
  serviceBps: 1000,
  serviceCents: 0,
  totalCents: 0,
  ...over,
});

describe("conta: consumo separado da entrada", () => {
  // Chopp 18 + entrada 25 (a entrada não paga serviço na regra padrão)
  const bill = computeBill([comanda([line("o:1", 101, "Chopp", 1800)])], DEFAULT_CLOSING_RULES, [], { service: true, autoCombos: true });

  it("guarda quanto da conta não paga serviço", () => {
    expect(printableFromBill(bill).noServiceCents).toBe(2500);
  });

  it("mostra consumo, entrada e o serviço só sobre o consumo", () => {
    const rows = billPrintRows(printableFromBill(bill), { serviceOn: true });
    const tail = rows.slice(rows.findIndex((r) => "rule" in r));
    expect(tail).toEqual([
      { rule: true },
      { left: "Consumo", right: "18,00" },
      { left: "Entrada", right: "25,00" },
      { left: "Subtotal", right: "43,00" },
      { left: "Serviço 10% (sem entrada)", right: "1,80" },
      { left: "TOTAL", right: "R$ 44,80", bold: true },
    ]);
  });

  it("sem serviço, fica como antes", () => {
    const off = computeBill([comanda([line("o:1", 101, "Chopp", 1800)])], DEFAULT_CLOSING_RULES, [], { service: false, autoCombos: true });
    const rows = billPrintRows(printableFromBill(off), { serviceOn: false });
    expect(rows).not.toContainEqual({ left: "Consumo", right: "18,00" });
    expect(rows).toContainEqual({ left: "Subtotal", right: "43,00" });
  });

  it("quando a entrada paga serviço, fica como antes", () => {
    const rules = { ...DEFAULT_CLOSING_RULES, service: { ...DEFAULT_CLOSING_RULES.service, onEntrada: true } };
    const all = computeBill([comanda([line("o:1", 101, "Chopp", 1800)])], rules, [], { service: true, autoCombos: true });
    const rows = billPrintRows(printableFromBill(all), { serviceOn: true });
    expect(printableFromBill(all).noServiceCents).toBe(0);
    expect(rows).not.toContainEqual(expect.objectContaining({ left: "Consumo" }));
    expect(rows).toContainEqual({ left: "Serviço 10%", right: "4,30" });
  });

  it("conta gravada antes (sem o valor da entrada) sai como antes", () => {
    const old = sanitizeConta("c1", { rows: [], subtotalCents: 4300, serviceBps: 1000, serviceCents: 180, totalCents: 4480 });
    expect(old.noServiceCents).toBeUndefined();
    const rows = billPrintRows(old, { serviceOn: true });
    expect(rows).toContainEqual({ left: "Serviço 10%", right: "1,80" });
    expect(sanitizeConta("c2", { noServiceCents: 2500 }).noServiceCents).toBe(2500);
  });

  it("cabe no papel de 58 mm", () => {
    const job = sanitizePrintJob("abcdef123", { kind: "comanda", sector: "Bar", items: [], bill: billPrintRows(printableFromBill(bill), { serviceOn: true }), createdAt: THU });
    expect(ticketText(ticketLayout(job, 32, THU), 32)).toContain("Servico 10% (sem entrada)   1,80");
  });
});

describe("conta: partes do combo", () => {
  const combo = row({
    type: "combo",
    label: "CARCAPROMO",
    detail: "Pizza de Calabresa (Broto) + Suco de Laranja + Entrada",
    grossCents: 8600,
    discountCents: 1400,
    netCents: 7200,
  });

  it("cada parte numa linha com >, a economia embaixo sem >", () => {
    const rows = billPrintRows(printable([combo]), { serviceOn: false });
    expect(rows.slice(0, 5)).toEqual([
      { left: "1x CARCAPROMO", right: "72,00" },
      { left: "> Pizza de Calabresa (Broto)", sub: true },
      { left: "> Suco de Laranja", sub: true },
      { left: "> Entrada", sub: true },
      { left: "economia de 14,00", sub: true },
    ]);
  });

  it("a pizza meio a meio dentro do combo fica numa linha só", () => {
    const half = { ...combo, detail: "Pizza ½ Calabresa + ½ Frango (Broto) + Entrada" };
    const rows = billPrintRows(printable([half]), { serviceOn: false });
    expect(rows.slice(1, 3)).toEqual([
      { left: "> Pizza 1/2 Calabresa + 1/2 Frango (Broto)", sub: true },
      { left: "> Entrada", sub: true },
    ]);
  });

  it("no papel, a parte que não cabe continua alinhada depois do >", () => {
    const rows = billPrintRows(printable([{ ...combo, detail: "Pizza de Calabresa com catupiry (Broto) + Entrada" }]), { serviceOn: false });
    const job = sanitizePrintJob("abcdef123", { kind: "comanda", sector: "Bar", items: [], bill: rows, createdAt: THU });
    const text = ticketText(ticketLayout(job, 32, THU), 32);
    expect(text).toContain("\n > Pizza de Calabresa com\n   catupiry (Broto)\n");
  });
});

describe("conta: cabeçalho", () => {
  it("leva o nome do pub embaixo de CONTA", () => {
    const job = sanitizePrintJob("abcdef123", { kind: "comanda", sector: "Bar", items: [], bill: [{ left: "TOTAL", right: "R$ 1,00" }], createdAt: THU });
    const lines = ticketLayout(job, 32, THU);
    expect(lines[0]).toMatchObject({ text: "CONTA", big: true });
    expect(lines[1]).toMatchObject({ text: "Carcassonne Pub", align: "center" });
  });
});
