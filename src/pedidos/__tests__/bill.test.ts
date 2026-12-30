import { describe, expect, it } from "vitest";
import { addedLineId, computeBill, sanitizeAddedLines, splitEqual, splitByOwners, billLinesFromOrders, type AddedLine, type Adjustment, type BillComanda, type BillLine } from "../bill";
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

  it("cada combo diz qual regra montou (para desfazer)", () => {
    const bill = computeBill([comanda("a", 1001, [CHOPP(), PIZZA()])], PROMO, [], ON);
    expect(bill.rows[0].comboId).toBe("carca");
  });

  it("desfaz um combo só: os outros continuam montando", () => {
    const dupla = { id: "dupla", name: "Dupla de chopp", priceCents: 3000, active: true, slots: [
      { id: "1", label: "Chopp", codes: [101], entrada: false },
      { id: "2", label: "Chopp", codes: [101], entrada: false },
    ] };
    const rules = { ...PROMO, combos: [...PROMO.combos, dupla] };
    const c = () => [comanda("a", 1001, [CHOPP(2), PIZZA()])];
    expect(computeBill(c(), rules, [], ON).rows.filter((r) => r.type === "combo").map((r) => r.comboId)).toEqual(["carca"]);
    const sem = computeBill(c(), rules, [], { ...ON, skipCombos: ["carca"] });
    expect(sem.rows.filter((r) => r.type === "combo").map((r) => r.comboId)).toEqual(["dupla"]);
    expect(sem.rows.find((r) => r.label === "Pizza broto")).toMatchObject({ netCents: 4500 });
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

  it("quem fecha desliga o desconto por consumo nesta conta", () => {
    const bill = computeBill([comanda("a", 1001, [line(1, "Garrafa", 15000)])], rules, [], { ...ON, consumo: false });
    expect(bill.rows.find((r) => r.type === "entrada")).toMatchObject({ netCents: 2500, auto: null });
    expect(bill.consumo).toMatchObject({ ruleOn: true, on: false, applied: 0 });
  });

  it("mostra a regra e quanto falta para o próximo desconto", () => {
    const a = comanda("a", 1001, [line(1, "Garrafa", 15000)]);
    const b = comanda("b", 1002, []);
    const duas = computeBill([a, b], rules, [], ON);
    expect(duas.consumo).toMatchObject({ ruleOn: true, on: true, everyCents: 10000, count: 1, applied: 1, missingCents: 5000 });
    // Uma entrada só e já com desconto: não falta nada
    const uma = computeBill([comanda("a", 1001, [line(1, "Garrafa", 15000)])], rules, [], ON);
    expect(uma.consumo.missingCents).toBeNull();
    // Regra desligada no dia
    const off = computeBill([a], DEFAULT_CLOSING_RULES, [], ON);
    expect(off.consumo).toMatchObject({ ruleOn: false, missingCents: null });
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
    expect(billLinesFromOrders([order])).toEqual([{ id: "o1:k1", kind: "item", code: 7, name: "Burger", detail: "Fritas · + Bacon", qty: 2, unitCents: 3500, ref: "i:x" }]);
  });
  it("detalhe dos extras aparece na conta", () => {
    const order = {
      id: "o1",
      items: [{ key: "k1", kind: "item", refId: "i", optionId: "x", code: 7, name: "Burger", qty: 1, unitCents: 3000, addons: [{ id: "a", label: "Molho extra", priceCents: 300 }], addonNote: "barbecue", side: null, notes: "", sector: "Cozinha", parts: [] }],
    } as unknown as ComandaOrder;
    expect(billLinesFromOrders([order])[0].detail).toBe("+ Molho extra (barbecue)");
  });
});

describe("conta: itens adicionados no fechamento", () => {
  const added = (over: Partial<AddedLine> = {}): AddedLine => ({ id: "x1", comandaId: "a", code: 102, name: "Refri", detail: "", qty: 1, unitCents: 800, byName: "Gerente", ...over });

  it("entra na conta da comanda escolhida (só na conta), com a marca de adicionado", () => {
    const bill = computeBill([comanda("a", 1001, [BATATA()], WED)], DEFAULT_CLOSING_RULES, [], { ...ON, addedLines: [added({ qty: 2 })] });
    const row = bill.rows.find((r) => r.label === "Refri")!;
    expect(row.qty).toBe(2);
    expect(row.netCents).toBe(1600);
    expect(row.detail).toBe("adicionado no fechamento");
    expect(addedLineId(row.lineId)).toBe("x1");
    expect(addedLineId(bill.rows[0].lineId)).toBeNull();
    expect(bill.subtotalCents).toBe(3000 + 1600 + 2000);
  });

  it("vale para combos, ajustes e serviço como qualquer item", () => {
    const bill = computeBill([comanda("a", 1001, [PIZZA()])], PROMO, [], { ...ON, addedLines: [added({ code: 101, name: "Chopp", unitCents: 1800 })] });
    expect(bill.rows.some((r) => r.type === "combo")).toBe(true);
    const cut = computeBill([comanda("a", 1001, [])], DEFAULT_CLOSING_RULES, [adj({ target: { kind: "linha", lineId: "add:x1", qty: 1 }, mode: "cortesia", amount: 0, reason: "brinde" })], {
      ...ON,
      addedLines: [added()],
    });
    expect(cut.rows.find((r) => r.label === "Refri")!.netCents).toBe(0);
  });

  it("lido do banco, o item volta igual (a letra s não some)", () => {
    const saved = added({ id: "as1", comandaId: "Kd9sXsq", name: "Batatas fritas", byName: "Jose" });
    expect(sanitizeAddedLines([saved])).toEqual([saved]);
    expect(sanitizeAddedLines([{ ...saved, name: "Batatas   fritas " }])[0].name).toBe("Batatas fritas");
  });

  it("comanda que saiu da conta: o item adicionado nela vira aviso", () => {
    const bill = computeBill([comanda("a", 1001, [])], DEFAULT_CLOSING_RULES, [], { ...ON, addedLines: [added({ comandaId: "zz", detail: "lata" })] });
    expect(bill.rows.some((r) => r.label === "Refri")).toBe(false);
    expect(bill.warnings).toContain("Refri adicionado no fechamento saiu da conta: a comanda dele não está mais junto.");
  });

  it("avulso com detalhe", () => {
    const bill = computeBill([comanda("a", 1001, [])], DEFAULT_CLOSING_RULES, [], { ...ON, addedLines: [added({ code: 0, name: "Taxa de rolha", detail: "vinho trazido", unitCents: 3000 })] });
    expect(bill.rows.find((r) => r.label === "Taxa de rolha")!.detail).toBe("adicionado no fechamento · vinho trazido");
  });
});

describe("combo reconhece o item pela referência (cardápio renumerado)", () => {
  const RULES: ClosingRules = {
    ...DEFAULT_CLOSING_RULES,
    combos: [
      {
        id: "carca",
        name: "CarcaPromo",
        priceCents: 7200,
        active: true,
        slots: [
          // Hoje o refri é o 502 e a pizza o 601; o 102 agora é outro item
          { id: "b", label: "Bebida", codes: [502, 102], refs: ["refri:o0", "outro:o0"], entrada: false },
          { id: "p", label: "Pizza", codes: [601], refs: ["pizza:o0"], entrada: false },
          { id: "e", label: "Passaporte", codes: [], entrada: true },
        ],
      },
    ],
  };
  const withRef = (code: number, name: string, unitCents: number, ref: string): BillLine => ({ ...line(code, name, unitCents), ref });

  it("item lançado com o código antigo entra no combo pela referência", () => {
    const bill = computeBill([comanda("a", 1001, [withRef(12, "Refri", 800, "refri:o0"), withRef(13, "Pizza broto", 4500, "pizza:o0")])], RULES, [], ON);
    expect(bill.rows[0]).toMatchObject({ type: "combo", label: "CarcaPromo" });
  });

  it("código que hoje é de outro item não engana quando a linha tem referência", () => {
    const bill = computeBill([comanda("a", 1001, [withRef(102, "Suco", 1200, "suco:o0"), withRef(601, "Pizza broto", 4500, "pizza:o0")])], RULES, [], ON);
    expect(bill.rows.some((r) => r.type === "combo")).toBe(false);
  });

  it("linha sem referência (conta antiga) continua pelo código", () => {
    const bill = computeBill([comanda("a", 1001, [line(502, "Refri", 800), line(601, "Pizza broto", 4500)])], RULES, [], ON);
    expect(bill.rows[0]).toMatchObject({ type: "combo", label: "CarcaPromo" });
  });

  it("as linhas vindas dos pedidos levam a referência do item (avulso não)", () => {
    const order = {
      id: "o1",
      items: [
        { key: "k1", kind: "item", refId: "refri", optionId: "o0", code: 502, name: "Refri", qty: 1, unitCents: 800, addons: [], side: null, notes: "", sector: "Bar", parts: [] },
        { key: "k2", kind: "item", refId: "avulso", optionId: null, code: 0, name: "Bolo", qty: 1, unitCents: 900, addons: [], side: null, notes: "", sector: "Bar", parts: [], tag: "avulso" },
      ],
    } as unknown as ComandaOrder;
    const [refri, bolo] = billLinesFromOrders([order]);
    expect(refri.ref).toBe("refri:o0");
    expect(bolo.ref).toBeUndefined();
  });
});

describe("código do item nas linhas (Resumo do dia)", () => {
  it("item guarda o código lançado; combo guarda os códigos das partes", () => {
    const a = comanda("a", 1001, [CHOPP(2), PIZZA(), BATATA()]);
    const bill = computeBill([a], PROMO, [], { service: true, autoCombos: true });
    const combo = bill.rows.find((r) => r.type === "combo")!;
    expect(combo.partCodes).toEqual([101, 201]);
    expect(bill.rows.filter((r) => r.type === "item").map((r) => [r.label, r.code])).toEqual([
      ["Chopp Lager", 101],
      ["Batata", 300],
    ]);
    const plain = computeBill([comanda("b", 1002, [REFRI()])], DEFAULT_CLOSING_RULES, [], { service: true, autoCombos: true });
    expect(plain.rows.find((r) => r.type === "entrada")!.code).toBeUndefined();
  });
});

describe("conta: aniversariante (a entrada sai pela regra)", () => {
  const aniv = (id: string, number: number, lines: BillLine[]): BillComanda => ({ ...comanda(id, number, lines), aniversariante: true });

  it("a entrada da comanda sai inteira, marcada como regra", () => {
    const bill = computeBill([aniv("a", 1001, [CHOPP()])], DEFAULT_CLOSING_RULES, [], ON);
    const e = bill.rows.find((r) => r.type === "entrada")!;
    expect(e).toMatchObject({ auto: "aniversariante", netCents: 0, adjustment: null });
    expect(e.discountCents).toBe(e.grossCents);
    expect(e.grossCents).toBeGreaterThan(0);
  });

  it("não entra no desconto por consumo (vai para a outra entrada)", () => {
    const rules: ClosingRules = { ...DEFAULT_CLOSING_RULES, consumo: { ...DEFAULT_CLOSING_RULES.consumo, enabled: true, everyCents: 10000, mode: "valor", amount: 1000 } };
    const bill = computeBill([aniv("a", 1001, [line(1, "Garrafa", 15000)]), comanda("b", 1002, [line(2, "Porção", 6000)])], rules, [], { ...ON, service: false });
    const [ea, eb] = bill.rows.filter((r) => r.type === "entrada");
    expect([ea.auto, ea.netCents]).toEqual(["aniversariante", 0]);
    expect([eb.auto, eb.netCents]).toEqual(["consumo", 1500]);
  });

  it("não entra em combo com entrada, e ajuste na entrada dele é ignorado com aviso", () => {
    const bill = computeBill([aniv("a", 1001, [CHOPP(), PIZZA()])], PROMO, [adj({ target: { kind: "entrada", comandaId: "a" }, mode: "valor", amount: 500, reason: "x" })], ON);
    expect(bill.rows.some((r) => r.type === "combo")).toBe(false);
    expect(bill.rows.find((r) => r.type === "entrada")).toMatchObject({ auto: "aniversariante", netCents: 0 });
    expect(bill.warnings.join(" ")).toContain("aniversariante");
  });
});

describe("conta: combo lançado pelo código com Passaporte cobre a entrada", () => {
  const CARCA = (qty = 1, passports = 1): BillLine => ({ ...line(900, "CarcaPromo", 7200, qty, "combo"), passports });
  const entradas = (bill: ReturnType<typeof computeBill>) => bill.rows.filter((r) => r.type === "entrada").map((r) => [r.comandaId, r.auto, r.netCents]);

  it("cobra só o combo: a entrada da comanda já está no preço dele", () => {
    const bill = computeBill([comanda("a", 1001, [CARCA()])], DEFAULT_CLOSING_RULES, [], ON);
    const e = bill.rows.find((r) => r.type === "entrada")!;
    expect(e).toMatchObject({ auto: "combo", detail: "incluída no combo CarcaPromo", grossCents: 2500, discountCents: 2500, netCents: 0 });
    expect([bill.subtotalCents, bill.serviceCents, bill.totalCents, bill.savingsCents]).toEqual([7200, 720, 7920, 2500]);
    expect(bill.byComanda[0].totalCents).toBe(7920);
  });

  it("combo sem Passaporte não mexe na entrada", () => {
    const bill = computeBill([comanda("a", 1001, [line(901, "Combo Dupla", 5000, 1, "combo")])], DEFAULT_CLOSING_RULES, [], ON);
    expect(entradas(bill)).toEqual([["a", null, 2500]]);
  });

  it("comandas juntas: um Passaporte cobre a entrada da comanda dele; os que sobram cobrem as outras", () => {
    const joined = (...lines: BillLine[]) => entradas(computeBill([comanda("a", 1001, [BATATA()]), comanda("b", 1002, lines), comanda("c", 1003, [])], DEFAULT_CLOSING_RULES, [], ON));
    expect(joined(CARCA())).toEqual([["a", null, 2500], ["b", "combo", 0], ["c", null, 2500]]);
    // 2 unidades ou um combo de casal: duas entradas; sobra não vira desconto
    expect(joined(CARCA(2))).toEqual([["a", "combo", 0], ["b", "combo", 0], ["c", null, 2500]]);
    expect(joined(CARCA(1, 2))).toEqual([["a", "combo", 0], ["b", "combo", 0], ["c", null, 2500]]);
    expect(joined(CARCA(5))).toEqual([["a", "combo", 0], ["b", "combo", 0], ["c", "combo", 0]]);
  });

  it("cada comanda usa primeiro o Passaporte dela; a sobra pula aniversariante e entrada já de cortesia", () => {
    const own = computeBill([comanda("a", 1001, [CARCA()]), comanda("b", 1002, [CARCA()])], DEFAULT_CLOSING_RULES, [], ON);
    expect(entradas(own)).toEqual([["a", "combo", 0], ["b", "combo", 0]]);
    const free = adj({ target: { kind: "entrada", comandaId: "b" }, mode: "cortesia", amount: 0, reason: "x" });
    const bill = computeBill([{ ...comanda("a", 1001, [CARCA()]), aniversariante: true }, comanda("b", 1002, []), comanda("c", 1003, [])], DEFAULT_CLOSING_RULES, [free], ON);
    expect(entradas(bill)).toEqual([["a", "aniversariante", 0], ["b", null, 0], ["c", "combo", 0]]);
    expect(bill.warnings).toEqual([]);
  });

  it("combo cancelado não cobre; cancelar uma de duas unidades, sim", () => {
    const one = CARCA();
    const cancel = (lineId: string, qty: number) => adj({ target: { kind: "linha", lineId, qty }, mode: "cancelar", amount: 0, reason: "errado" });
    expect(entradas(computeBill([comanda("a", 1001, [one])], DEFAULT_CLOSING_RULES, [cancel(one.id, 1)], ON))).toEqual([["a", null, 2500]]);
    const two = CARCA(2);
    expect(entradas(computeBill([comanda("a", 1001, [two])], DEFAULT_CLOSING_RULES, [cancel(two.id, 1)], ON))).toEqual([["a", "combo", 0]]);
    expect(entradas(computeBill([comanda("a", 1001, [two])], DEFAULT_CLOSING_RULES, [cancel(two.id, 2)], ON))).toEqual([["a", null, 2500]]);
  });

  it("combo de cortesia ou com desconto continua cobrindo", () => {
    for (const mode of ["cortesia", "percentual"] as const) {
      const c = CARCA();
      const bill = computeBill([comanda("a", 1001, [c])], DEFAULT_CLOSING_RULES, [adj({ target: { kind: "linha", lineId: c.id, qty: 1 }, mode, amount: 1000, reason: "x" })], ON);
      expect(entradas(bill)).toEqual([["a", "combo", 0]]);
    }
  });

  it("a entrada coberta não entra em outro combo nem no desconto por consumo; ajuste nela é ignorado com aviso", () => {
    const bill = computeBill([comanda("a", 1001, [CARCA(), CHOPP(), PIZZA()])], PROMO, [adj({ target: { kind: "entrada", comandaId: "a" }, mode: "valor", amount: 500, reason: "x" })], ON);
    expect(bill.rows.some((r) => r.type === "combo")).toBe(false);
    expect(entradas(bill)).toEqual([["a", "combo", 0]]);
    expect(bill.warnings.join(" ")).toContain("incluída no combo CarcaPromo");
    const rules: ClosingRules = { ...DEFAULT_CLOSING_RULES, consumo: { ...DEFAULT_CLOSING_RULES.consumo, enabled: true, everyCents: 7000, mode: "valor", amount: 1000 } };
    const two = computeBill([comanda("a", 1001, [CARCA()]), comanda("b", 1002, [])], rules, [], ON);
    expect(entradas(two)).toEqual([["a", "combo", 0], ["b", "consumo", 1500]]);
  });

  it("aniversariante continua saindo pela regra dele", () => {
    const bill = computeBill([{ ...comanda("a", 1001, [CARCA()]), aniversariante: true }], DEFAULT_CLOSING_RULES, [], ON);
    expect(entradas(bill)).toEqual([["a", "aniversariante", 0]]);
  });

  it("combo montado na mão com a entrada já coberta é desfeito com aviso", () => {
    const [chopp, pizza] = [CHOPP(), PIZZA()];
    const picks = [
      { slotId: "b", lineId: chopp.id, comandaId: null },
      { slotId: "p", lineId: pizza.id, comandaId: null },
      { slotId: "e", lineId: null, comandaId: "a" },
    ];
    const bill = computeBill([comanda("a", 1001, [CARCA(), chopp, pizza])], DEFAULT_CLOSING_RULES, [], { ...ON, manualCombos: [{ id: "m", combo: PROMO.combos[0], picks }] });
    expect(bill.rows.some((r) => r.type === "combo")).toBe(false);
    expect(bill.warnings.join(" ")).toContain("CarcaPromo desfeito");
  });

  it("os Passaportes vêm das partes sem item do combo lançado", () => {
    const part = (slotId: string, itemId: string | null, qty = 1) => ({ slotId, label: slotId, qty, itemId, optionId: itemId && "o", name: slotId, sector: itemId && "Bar" });
    const combo = (key: string, parts: unknown[]) => ({ key, kind: "combo", refId: "c", optionId: null, code: 900, name: "CarcaPromo", qty: 1, unitCents: 7200, addons: [], side: null, notes: "", sector: null, parts });
    const order = { id: "o1", items: [combo("k1", [part("Pizza", "i1"), part("Passaporte", null)]), combo("k2", [part("Pizza", "i1")])] } as unknown as ComandaOrder;
    const lines = billLinesFromOrders([order]);
    expect(lines.map((l) => l.passports)).toEqual([1, undefined]);
    expect(entradas(computeBill([comanda("a", 1001, lines.slice(0, 1))], DEFAULT_CLOSING_RULES, [], ON))).toEqual([["a", "combo", 0]]);
  });
});
