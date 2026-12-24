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
      { left: "Consumo", right: "36,00" },
      { left: "Entrada", right: "25,00" },
      { left: "Subtotal", right: "61,00" },
      { left: "Serviço 10% (sem entrada)", right: "3,60" },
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
    expect(job.bill).toHaveLength(10);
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

  it("conta com Descontar do repique grava as chaves de mês e pessoa; sem, não grava", async () => {
    const { contaDocFrom } = await import("../contas");
    const { computeBill: compute } = await import("../bill");
    const a: BillComanda = { id: "a", number: 1001, table: 5, openedAt: THU, lines: [{ id: "o:1", kind: "item", code: 1, name: "Chopp", detail: "", qty: 1, unitCents: 1800 }] };
    const bill = compute([a], DEFAULT_CLOSING_RULES, [], { service: false, autoCombos: true });
    const base = { bill, treino: false, comandas: [a], workday: "2026-12-10", options: { service: false, autoCombos: true }, rules: DEFAULT_CLOSING_RULES, adjustments: [], split: { mode: "igual" as const, shares: [] }, closedBy: "u", closedByName: "G" };
    const staff = { id: "s", methodId: "repique:equipe", methodName: "Descontar do repique", kind: "outro" as const, amountCents: 1800, receivedCents: null, person: "", staffId: "s1", staffName: "Ana" };
    expect(contaDocFrom({ ...base, payments: [staff] }).staffKeys).toEqual(["2026-12:s1"]);
    expect(contaDocFrom({ ...base, payments: [pay("Pix", 1800)] })).not.toHaveProperty("staffKeys");
  });

  it("guarda o que quem fechou desligou (consumo, combos desfeitos)", async () => {
    const { sanitizeConta } = await import("../contas");
    const back = sanitizeConta("c1", { options: { service: true, autoCombos: true, consumo: false, skipCombos: ["carca", 7, "x".repeat(80)] } });
    expect(back.options).toEqual({ service: true, autoCombos: true, consumo: false, skipCombos: ["carca", "x".repeat(40)], manualCombos: [], addedLines: [] });
    expect(sanitizeConta("c2", {}).options).toEqual({ service: true, autoCombos: true, consumo: true, skipCombos: [], manualCombos: [], addedLines: [] });
  });
});

describe("conta gravada: combo montado na mão", () => {
  it("guarda o combo montado (com a definição) e descarta o que está quebrado", async () => {
    const { sanitizeConta } = await import("../contas");
    const combo = { id: "menu:carca", name: "CarcaPromo", priceCents: 7200, active: true, slots: [{ id: "p", label: "Pizza", codes: [201], entrada: false }, { id: "e", label: "Passaporte", codes: [], entrada: true }] };
    const ok = { id: "m1", combo, picks: [{ slotId: "p", lineId: "o:1", comandaId: null }, { slotId: "e", lineId: null, comandaId: "a" }] };
    const back = sanitizeConta("c1", { options: { manualCombos: [ok, { id: "m2", combo: { name: "" }, picks: [] }, "lixo"] } });
    expect(back.options.manualCombos).toEqual([ok]);
    expect(sanitizeConta("c2", {}).options.manualCombos).toEqual([]);
  });
});

describe("conta gravada: itens adicionados no fechamento", () => {
  it("guarda os itens válidos e descarta os quebrados", async () => {
    const { sanitizeConta } = await import("../contas");
    const ok = { id: "x1", comandaId: "a", code: 102, name: "Refri", detail: "lata", qty: 2, unitCents: 800, byName: "Gerente" };
    const back = sanitizeConta("c1", {
      options: {
        addedLines: [ok, { ...ok, id: "x2", name: "" }, { ...ok, id: "x3", qty: 0 }, { ...ok, id: "x4", unitCents: -5 }, { ...ok, id: "x5", comandaId: "" }, "lixo", { ...ok, id: "x6", code: 0, name: "  Rolha  " }],
      },
    });
    expect(back.options.addedLines).toEqual([ok, { ...ok, id: "x6", code: 0, name: "Rolha" }]);
  });
});

describe("procurar conta fechada", () => {
  it("por número da comanda (começo), mesa ou quem fechou", async () => {
    const { filterContas, sanitizeConta } = await import("../contas");
    const list = [
      sanitizeConta("1", { numbers: [1001, 1002], tables: [4], closedByName: "Ana" }),
      sanitizeConta("2", { numbers: [1010], tables: [12], closedByName: "Bruno" }),
      sanitizeConta("3", { numbers: [2001], tables: [7], closedByName: "Carla" }),
    ];
    expect(filterContas(list, "").map((c) => c.id)).toEqual(["1", "2", "3"]);
    expect(filterContas(list, "100").map((c) => c.id)).toEqual(["1"]);
    expect(filterContas(list, "1010").map((c) => c.id)).toEqual(["2"]);
    expect(filterContas(list, "mesa 7").map((c) => c.id)).toEqual(["3"]);
    expect(filterContas(list, " bru ").map((c) => c.id)).toEqual(["2"]);
  });
});

describe("reabrir conta fechada", () => {
  // Fechada sexta 2026-12-11 23:00 em Brasília (dia de trabalho 2026-12-11)
  const CLOSED = Date.parse("2026-12-12T02:00:00Z");

  it("lê quem reabriu e quando", async () => {
    const { sanitizeConta } = await import("../contas");
    const c = sanitizeConta("c1", { closedAt: CLOSED, reopenedAt: CLOSED + 60_000, reopenedByName: "Gerente" });
    expect(c.reopenedAt).toBe(CLOSED + 60_000);
    expect(c.reopenedByName).toBe("Gerente");
    expect(sanitizeConta("c2", {}).reopenedAt).toBeNull();
  });

  it("só no mesmo dia de trabalho do fechamento (vira às 6h) e uma vez só", async () => {
    const { sanitizeConta, reopenProblem } = await import("../contas");
    const c = sanitizeConta("c1", { closedAt: CLOSED, comandaIds: ["a"], numbers: [1001] });
    expect(reopenProblem(c, CLOSED + 3_600_000)).toBeNull();
    // Sábado 05:59 em Brasília: ainda é o dia de trabalho de sexta
    expect(reopenProblem(c, Date.parse("2026-12-12T08:59:00Z"))).toBeNull();
    expect(reopenProblem(c, Date.parse("2026-12-12T09:01:00Z"))).toBe("Só dá para reabrir no mesmo dia de trabalho do fechamento (até as 6h).");
    expect(reopenProblem({ ...c, reopenedAt: CLOSED + 1 }, CLOSED + 2)).toBe("Esta conta já foi reaberta.");
    expect(reopenProblem({ ...c, closedAt: null }, CLOSED)).toBe("A conta ainda está sendo gravada.");
  });

  it("conta reaberta não soma no total do dia", async () => {
    const { sanitizeConta, dayTotalCents } = await import("../contas");
    const a = sanitizeConta("a", { totalCents: 5000 });
    const b = sanitizeConta("b", { totalCents: 3000, reopenedAt: CLOSED });
    expect(dayTotalCents([a, b])).toBe(5000);
  });
});

describe("partes da divisão e pagamentos", () => {
  const pay = (person: string, amountCents: number): Payment => ({ id: person + amountCents, methodId: "pix", methodName: "Pix", kind: "pix", amountCents, receivedCents: null, person });
  const shares = [
    { label: "Pessoa 1", cents: 5000 },
    { label: "Pessoa 2", cents: 5000 },
    { label: "Pessoa 3", cents: 4999 },
  ];

  it("quanto cada parte pagou e quanto falta", async () => {
    const { partStatus } = await import("../contas");
    expect(partStatus(shares, [pay("Pessoa 1", 5000), pay("Pessoa 2", 2000), pay("", 100)])).toEqual([
      { label: "Pessoa 1", cents: 5000, paidCents: 5000, leftCents: 0 },
      { label: "Pessoa 2", cents: 5000, paidCents: 2000, leftCents: 3000 },
      { label: "Pessoa 3", cents: 4999, paidCents: 0, leftCents: 4999 },
    ]);
  });

  it("próxima parte em aberto depois da que pagou (volta ao começo); null quando todas pagaram", async () => {
    const { nextOpenPart, partStatus } = await import("../contas");
    const parts = partStatus(shares, [pay("Pessoa 2", 5000)]);
    expect(nextOpenPart(parts, "Pessoa 1")).toBe("Pessoa 3");
    expect(nextOpenPart(parts, "Pessoa 3")).toBe("Pessoa 1");
    expect(nextOpenPart(parts, null)).toBe("Pessoa 1");
    expect(nextOpenPart(partStatus(shares, shares.map((s) => pay(s.label, s.cents))), "Pessoa 1")).toBeNull();
  });
});

describe("conta gravada: código dos itens e CPF na nota", () => {
  const base = async (cpf?: string) => {
    const { contaDocFrom, sanitizeConta } = await import("../contas");
    const a = comanda("a", 1001, [line("o:1", 101, "Chopp", 1800, 2)]);
    const bill = computeBill([a], DEFAULT_CLOSING_RULES, [], { service: true, autoCombos: true });
    const doc = contaDocFrom({
      bill,
      treino: false,
      comandas: [a],
      workday: "2026-12-10",
      options: { service: true, autoCombos: true },
      rules: DEFAULT_CLOSING_RULES,
      adjustments: [],
      split: { mode: "livre", shares: [] },
      payments: [],
      closedBy: "u",
      closedByName: "G",
      ...(cpf !== undefined ? { cpf } : {}),
    });
    return { doc, back: sanitizeConta("c1", JSON.parse(JSON.stringify(doc))) };
  };
  it("o código do item vai e volta do banco", async () => {
    const { back } = await base();
    expect(back.rows.find((r) => r.type === "item")!.code).toBe(101);
  });
  it("CPF válido grava só os dígitos; sem CPF fica vazio", async () => {
    expect((await base("529.982.247-25")).doc.cpf).toBe("52998224725");
    expect((await base("529.982.247-25")).back.cpf).toBe("52998224725");
    const none = await base();
    expect("cpf" in none.doc).toBe(false);
    expect(none.back.cpf).toBe("");
  });
  it("CPF do banco fora do formato vira vazio", async () => {
    const { sanitizeConta } = await import("../contas");
    expect(sanitizeConta("c", { cpf: "123" }).cpf).toBe("");
    expect(sanitizeConta("c", { cpf: "abcdefghijk" }).cpf).toBe("");
  });
});
