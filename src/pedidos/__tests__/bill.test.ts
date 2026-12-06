import { describe, expect, it } from "vitest";
import { computeBill, splitEqual, splitByOwners, billLinesFromOrders, type Adjustment, type BillComanda, type BillLine } from "../bill";
import { DEFAULT_CLOSING_RULES, type ClosingRules } from "../closingRules";
import type { ComandaOrder } from "../orders";

// Quarta 2026-12-09 21:00 em Brasília (entrada R$ 20) e quinta 2026-12-10 21:00 (R$ 25)
const WED = Date.parse("2026-12-10T00:00:00Z");
const THU = Date.parse("2026-12-11T00:00:00Z");

let seq = 0;
const line = (code: number, name: string, unitCents: number, qty = 1, kind: "item" | "combo" = "item"): BillLine => ({
  id: `L${++seq}`,
  kind,
  code,
  name,
  detail: "",
  qty,
  unitCents,
});
const comanda = (id: string, number: number, lines: BillLine[], openedAt = THU): BillComanda => ({ id, number, table: 5, openedAt, lines });

const CHOPP = (qty = 1) => line(101, "Chopp Lager", 1800, qty);
const REFRI = () => line(102, "Refri", 800);
const PIZZA = () => line(201, "Pizza broto", 4500);
const BATATA = () => line(300, "Batata", 3000);

const PROMO: ClosingRules = {
  ...DEFAULT_CLOSING_RULES,
  combos: [
    {
      id: "carca",
      name: "CarcaPromo",
      priceCents: 7200,
      active: true,
      slots: [
        { id: "b", label: "Bebida", codes: [101, 102, 103], entrada: false },
        { id: "p", label: "Pizza", codes: [201], entrada: false },
        { id: "e", label: "Passaporte", codes: [], entrada: true },
      ],
    },
  ],
};
const ON = { service: true, autoCombos: true };
const adj = (a: Omit<Adjustment, "id" | "byName">): Adjustment => ({ id: `A${++seq}`, byName: "Gerente", ...a });

describe("conta: itens, entrada e serviço", () => {
  it("soma itens e a entrada do dia; serviço de 10% sem a entrada", () => {
    const bill = computeBill([comanda("a", 1001, [CHOPP(2), BATATA()], WED)], DEFAULT_CLOSING_RULES, [], ON);
    expect(bill.rows.map((r) => [r.type, r.qty, r.netCents])).toEqual([
      ["item", 2, 3600],
      ["item", 1, 3000],
      ["entrada", 1, 2000],
    ]);
    expect(bill.subtotalCents).toBe(8600);
    expect(bill.serviceBaseCents).toBe(6600);
    expect(bill.serviceCents).toBe(660);
    expect(bill.totalCents).toBe(9260);
  });

  it("sem serviço (cliente recusou): total = subtotal", () => {
    const bill = computeBill([comanda("a", 1001, [BATATA()])], DEFAULT_CLOSING_RULES, [], { ...ON, service: false });
    expect(bill.serviceCents).toBe(0);
    expect(bill.totalCents).toBe(5500);
  });

  it("serviço também na entrada quando a regra manda", () => {
    const rules = { ...DEFAULT_CLOSING_RULES, service: { bps: 1000, onEntrada: true } };
    const bill = computeBill([comanda("a", 1001, [BATATA()])], rules, [], ON);
    expect(bill.serviceCents).toBe(550);
  });

  it("entrada desligada: nenhuma linha de entrada", () => {
    const rules = { ...DEFAULT_CLOSING_RULES, entrada: { ...DEFAULT_CLOSING_RULES.entrada, enabled: false } };
    const bill = computeBill([comanda("a", 1001, [BATATA()])], rules, [], ON);
    expect(bill.rows.some((r) => r.type === "entrada")).toBe(false);
  });
});

describe("conta: combos automáticos", () => {
  it("CarcaPromo junta chopp + pizza + entrada por R$ 72 e mostra o que foi pedido", () => {
    const bill = computeBill([comanda("a", 1001, [CHOPP(), PIZZA()])], PROMO, [], ON);
    expect(bill.rows).toHaveLength(1);
    const combo = bill.rows[0];
    expect(combo).toMatchObject({ type: "combo", label: "CarcaPromo", grossCents: 8800, netCents: 7200, discountCents: 1600 });
    expect(combo.detail).toBe("Chopp Lager + Pizza broto + Entrada");
    // Serviço não incide na parte da entrada (2045 de 7200, na proporção dos preços)
    expect(bill.serviceBaseCents).toBe(7200 - 2045);
    expect(bill.serviceCents).toBe(516);
    expect(bill.totalCents).toBe(7716);
  });

  it("não monta quando não sai mais barato", () => {
    const rules = { ...PROMO, combos: [{ ...PROMO.combos[0], priceCents: 9999 }] };
    const bill = computeBill([comanda("a", 1001, [CHOPP(), PIZZA()])], rules, [], ON);
    expect(bill.rows.some((r) => r.type === "combo")).toBe(false);
  });

  it("o gerente desliga os combos automáticos na conta", () => {
    const bill = computeBill([comanda("a", 1001, [CHOPP(), PIZZA()])], PROMO, [], { ...ON, autoCombos: false });
    expect(bill.rows.some((r) => r.type === "combo")).toBe(false);
  });

  it("sobra fica como item: 2 chopps + 1 pizza = 1 combo + 1 chopp", () => {
    const bill = computeBill([comanda("a", 1001, [CHOPP(2), PIZZA()])], PROMO, [], ON);
    expect(bill.rows.map((r) => [r.type, r.qty, r.netCents])).toEqual([
      ["item", 1, 1800],
      ["combo", 1, 7200],
    ]);
  });

  it("comandas juntas: cada combo com os itens da mesma comanda", () => {
    const a = comanda("a", 1001, [REFRI(), PIZZA()]);
    const b = comanda("b", 1002, [CHOPP(), PIZZA()]);
    const bill = computeBill([a, b], PROMO, [], ON);
    const combos = bill.rows.filter((r) => r.type === "combo");
    expect(combos).toHaveLength(2);
    for (const c of combos) expect(new Set(c.parts.map((p) => p.comandaId)).size).toBe(1);
    expect(combos.map((c) => c.detail).sort()).toEqual(["Chopp Lager + Pizza broto + Entrada (1002)", "Refri + Pizza broto + Entrada (1001)"]);
  });

  it("item com ajuste do gerente não entra em combo", () => {
    const chopp = CHOPP();
    const a = comanda("a", 1001, [chopp, PIZZA()]);
    const bill = computeBill([a], PROMO, [adj({ target: { kind: "linha", lineId: chopp.id, qty: 1 }, mode: "cortesia", amount: 0, reason: "Aniversariante" })], ON);
    expect(bill.rows.some((r) => r.type === "combo")).toBe(false);
  });
});

describe("conta: ajustes do gerente", () => {
  it("cortesia em 1 de 3 chopps separa a linha", () => {
    const chopp = CHOPP(3);
    const bill = computeBill([comanda("a", 1001, [chopp])], DEFAULT_CLOSING_RULES, [adj({ target: { kind: "linha", lineId: chopp.id, qty: 1 }, mode: "cortesia", amount: 0, reason: "Aniversariante" })], ON);
    const items = bill.rows.filter((r) => r.type === "item");
    expect(items.map((r) => [r.qty, r.grossCents, r.netCents, r.adjustment?.mode ?? null])).toEqual([
      [1, 1800, 0, "cortesia"],
      [2, 3600, 3600, null],
    ]);
  });

  it("cancelar tira do total, do serviço e do consumo", () => {
    const batata = BATATA();
    const rules = { ...DEFAULT_CLOSING_RULES, consumo: { ...DEFAULT_CLOSING_RULES.consumo, enabled: true, everyCents: 3000, mode: "valor" as const, amount: 1000 } };
    const bill = computeBill([comanda("a", 1001, [batata])], rules, [adj({ target: { kind: "linha", lineId: batata.id, qty: 1 }, mode: "cancelar", amount: 0, reason: "Erro de lançamento" })], ON);
    expect(bill.rows[0]).toMatchObject({ netCents: 0, adjustment: { mode: "cancelar" } });
    expect(bill.consumo.count).toBe(0);
    expect(bill.serviceCents).toBe(0);
    expect(bill.totalCents).toBe(2500);
  });

  it("aniversariante: entrada de cortesia", () => {
    const bill = computeBill([comanda("a", 1001, [BATATA()])], DEFAULT_CLOSING_RULES, [adj({ target: { kind: "entrada", comandaId: "a" }, mode: "cortesia", amount: 0, reason: "Aniversariante" })], ON);
    expect(bill.rows.find((r) => r.type === "entrada")).toMatchObject({ grossCents: 2500, netCents: 0 });
    expect(bill.totalCents).toBe(3300);
  });

  it("desconto em R$ limitado ao valor; em % arredonda no centavo", () => {
    const a = BATATA();
    const b = line(301, "Porção", 1999);
    const bill = computeBill(
      [comanda("a", 1001, [a, b])],
      { ...DEFAULT_CLOSING_RULES, entrada: { ...DEFAULT_CLOSING_RULES.entrada, enabled: false } },
      [
        adj({ target: { kind: "linha", lineId: a.id, qty: 1 }, mode: "valor", amount: 99999, reason: "x" }),
        adj({ target: { kind: "linha", lineId: b.id, qty: 1 }, mode: "percentual", amount: 1500, reason: "x" }),
      ],
      { ...ON, service: false },
    );
    expect(bill.rows.map((r) => r.discountCents)).toEqual([3000, 300]);
    expect(bill.totalCents).toBe(1699);
  });

  it("desconto na conta toda reduz a base do serviço na mesma proporção", () => {
    const bill = computeBill(
      [comanda("a", 1001, [BATATA(), BATATA()])],
      { ...DEFAULT_CLOSING_RULES, entrada: { ...DEFAULT_CLOSING_RULES.entrada, enabled: false } },
      [adj({ target: { kind: "conta" }, mode: "percentual", amount: 1000, reason: "Cliente da casa" })],
      ON,
    );
    expect(bill.contaDiscountCents).toBe(600);
    expect(bill.serviceBaseCents).toBe(5400);
    expect(bill.serviceCents).toBe(540);
    expect(bill.totalCents).toBe(5940);
  });

  it("ajuste de item que não está mais na conta vira aviso", () => {
    const bill = computeBill([comanda("a", 1001, [BATATA()])], DEFAULT_CLOSING_RULES, [adj({ target: { kind: "linha", lineId: "sumiu", qty: 1 }, mode: "cortesia", amount: 0, reason: "x" })], ON);
    expect(bill.warnings).toHaveLength(1);
    expect(bill.totalCents).toBe(5500 + 300);
  });
});

describe("conta: desconto na entrada por consumo", () => {
  const rules: ClosingRules = { ...DEFAULT_CLOSING_RULES, consumo: { ...DEFAULT_CLOSING_RULES.consumo, enabled: true, everyCents: 10000, mode: "valor", amount: 1000 } };

  it("a cada R$ 100 de consumo, uma entrada ganha R$ 10 (comandas juntas somam)", () => {
    const a = comanda("a", 1001, [line(1, "Garrafa", 15000)]);
    const b = comanda("b", 1002, [line(2, "Porção", 6000)]);
    const bill = computeBill([a, b], rules, [], { ...ON, service: false });
    expect(bill.consumo).toMatchObject({ baseCents: 21000, count: 2 });
    expect(bill.rows.filter((r) => r.type === "entrada").map((r) => r.netCents)).toEqual([1500, 1500]);
  });

  it("nunca mais descontos que entradas; em % vale a porcentagem", () => {
    const bill = computeBill([comanda("a", 1001, [line(1, "Garrafa", 30000)])], { ...rules, consumo: { ...rules.consumo, mode: "percentual", amount: 5000 } }, [], ON);
    expect(bill.rows.find((r) => r.type === "entrada")).toMatchObject({ netCents: 1250, auto: "consumo" });
  });

  it("por dia da semana: vale a regra do dia em que a primeira comanda abriu", () => {
    const off = { enabled: false, everyCents: 10000, mode: "valor" as const, amount: 1000 };
    const quarta = { enabled: true, everyCents: 5000, mode: "valor" as const, amount: 500 };
    const porDia: ClosingRules = { ...rules, consumo: { ...rules.consumo, byWeekday: true, days: [off, off, off, quarta, off, off, off] } };
    // Quarta: a cada R$ 50, R$ 5 (entrada de R$ 20 vira R$ 15)
    const wed = computeBill([comanda("a", 1001, [line(1, "Garrafa", 6000)], WED)], porDia, [], ON);
    expect(wed.rows.find((r) => r.type === "entrada")).toMatchObject({ netCents: 1500, auto: "consumo" });
    // Quinta (desligado nesse dia): sem desconto, mesmo com R$ 300 de consumo
    const thu = computeBill([comanda("a", 1001, [line(1, "Garrafa", 30000)], THU)], porDia, [], ON);
    expect(thu.consumo.count).toBe(0);
    expect(thu.rows.find((r) => r.type === "entrada")).toMatchObject({ netCents: 2500, auto: null });
    // Comandas de dias diferentes: manda a que abriu primeiro (quarta)
    const mix = computeBill([comanda("b", 1002, [line(1, "Garrafa", 6000)], THU), comanda("a", 1001, [], WED)], porDia, [], ON);
    expect(mix.consumo.count).toBe(1);
  });
});

describe("conta por comanda e divisão", () => {
  it("o total por comanda soma o total da conta (combo e serviço repartidos)", () => {
    const a = comanda("a", 1001, [CHOPP(), PIZZA(), BATATA()]);
    const b = comanda("b", 1002, [REFRI()]);
    const bill = computeBill([a, b], PROMO, [adj({ target: { kind: "conta" }, mode: "valor", amount: 777, reason: "x" })], ON);
    expect(bill.byComanda.map((c) => c.comandaId)).toEqual(["a", "b"]);
    expect(bill.byComanda.reduce((s, c) => s + c.totalCents, 0)).toBe(bill.totalCents);
  });

  it("dividir igual: sobra de centavo nos primeiros", () => {
    expect(splitEqual(10001, 4)).toEqual([2501, 2500, 2500, 2500]);
    expect(splitEqual(0, 3)).toEqual([0, 0, 0]);
  });

  it("dividir por item: 1, 2 e 3 dividem a pizza, 4 não; sem dono = todos", () => {
    const pizza = line(400, "Pizza grande", 9000);
    const chopp = line(101, "Chopp", 1200);
    const bill = computeBill(
      [comanda("a", 1001, [pizza, chopp])],
      { ...DEFAULT_CLOSING_RULES, entrada: { ...DEFAULT_CLOSING_RULES.entrada, enabled: false } },
      [],
      { ...ON, service: false },
    );
    const pizzaRow = bill.rows.find((r) => r.lineId === pizza.id)!;
    const shares = splitByOwners(bill, { [pizzaRow.key]: [0, 1, 2] }, 4);
    expect(shares).toEqual([3300, 3300, 3300, 300]);
    expect(shares.reduce((s, x) => s + x, 0)).toBe(bill.totalCents);
  });

  it("dividir por item reparte o serviço pela base de cada um", () => {
    const pizza = line(400, "Pizza grande", 9000);
    const bill = computeBill([comanda("a", 1001, [pizza])], DEFAULT_CLOSING_RULES, [], ON);
    const pizzaRow = bill.rows.find((r) => r.lineId === pizza.id)!;
    const entrada = bill.rows.find((r) => r.type === "entrada")!;
    // Pessoa 1 fica com a pizza, pessoa 2 com a entrada: o serviço é todo da 1
    const shares = splitByOwners(bill, { [pizzaRow.key]: [0], [entrada.key]: [1] }, 2);
    expect(shares).toEqual([9900, 2500]);
  });
});

describe("linhas da conta a partir dos pedidos", () => {
  it("uma linha por item lançado, com extras no preço e detalhes", () => {
    const order = {
      id: "o1",
      items: [
        { key: "k1", kind: "item", refId: "i", optionId: "x", code: 7, name: "Burger", qty: 2, unitCents: 3000, addons: [{ id: "a", label: "Bacon", priceCents: 500 }], side: "Fritas", notes: "sem cebola", sector: "Cozinha", parts: [] },
      ],
    } as unknown as ComandaOrder;
    expect(billLinesFromOrders([order])).toEqual([{ id: "o1:k1", kind: "item", code: 7, name: "Burger", detail: "Fritas · + Bacon", qty: 2, unitCents: 3500 }]);
  });
});
