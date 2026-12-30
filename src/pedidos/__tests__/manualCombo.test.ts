import { describe, expect, it } from "vitest";
import { computeBill, type Adjustment, type BillComanda, type BillLine } from "../bill";
import type { ComboSale, MenuSale } from "../catalog";
import { DEFAULT_CLOSING_RULES, type AutoCombo, type ClosingRules } from "../closingRules";
import { closingCombos, manualComboChoices, readyCombos, type ManualCombo } from "../manualCombo";

const sale = (code: number, priceCents: number): MenuSale => ({ active: true, sector: null, options: [{ id: "o0", label: "", code, priceCents }], addons: [] });
const catalog = {
  items: [
    { id: "suco", name: "Suco de Limão", type: "Bebidas", sale: sale(101, 1200) },
    { id: "refri", name: "Refri", type: "Bebidas", sale: sale(102, 800) },
    { id: "rucula", name: "Pizza de Rúcula", type: "Pizzas", sale: sale(201, 4900) },
  ],
  combos: [
    {
      id: "carca",
      name: "CarcaPromo",
      sale: {
        active: true,
        code: 1000,
        priceCents: 7200,
        slots: [
          { id: "p", label: "Pizza broto", qty: 1, choices: [{ itemId: "rucula", optionId: "o0" }] },
          { id: "b", label: "Bebida", qty: 1, choices: [{ itemId: "suco", optionId: "o0" }, { itemId: "refri", optionId: "o0" }] },
          { id: "e", label: "Passaporte", qty: 1, choices: [] },
        ],
      } satisfies ComboSale,
    },
    {
      id: "dupla",
      name: "Dupla de suco",
      sale: { active: true, code: 1001, priceCents: 2000, slots: [{ id: "s", label: "Suco", qty: 2, choices: [{ itemId: "suco", optionId: "o0" }] }] } satisfies ComboSale,
    },
  ],
};

const T = Date.parse("2026-12-11T00:00:00Z"); // quinta: entrada R$ 25
let seq = 0;
const line = (code: number, name: string, unitCents: number, qty = 1): BillLine => ({ id: `L${++seq}`, kind: "item", code, name, detail: "", qty, unitCents });
const comanda = (id: string, number: number, lines: BillLine[]): BillComanda => ({ id, number, table: 4, openedAt: T, lines });
const OFF = { service: false, autoCombos: false };

describe("combos do cardápio no fechamento", () => {
  it("cada combo pronto do cardápio vira combo do fechamento (parte sem itens = entrada; qtd 2 = duas partes)", () => {
    const list = closingCombos(catalog, DEFAULT_CLOSING_RULES);
    expect(list.map((c) => c.name)).toEqual(["CarcaPromo", "Dupla de suco"]);
    expect(list[0]).toMatchObject({ priceCents: 7200, active: false });
    expect(list[0].slots.map((s) => [s.label, s.codes, s.entrada])).toEqual([
      ["Pizza broto", [201], false],
      ["Bebida", [101, 102], false],
      ["Passaporte", [], true],
    ]);
    expect(list[1].slots.map((s) => s.codes)).toEqual([[101], [101]]);
  });

  it("Passaporte marcado vira a entrada; parte que falta escolher deixa o combo de fora", () => {
    const withLast = (entrada: boolean) => {
      const c = catalog.combos[0];
      return closingCombos({ ...catalog, combos: [{ ...c, sale: { ...c.sale, slots: c.sale.slots.map((s, i) => (i === 2 ? { ...s, entrada } : s)) } }] }, DEFAULT_CLOSING_RULES);
    };
    expect(withLast(true)[0].slots.map((s) => s.entrada)).toEqual([false, false, true]);
    expect(withLast(false)).toEqual([]);
  });

  it("junta os combos ativos de Regras de fechamento, sem repetir o nome do cardápio", () => {
    const rules: ClosingRules = {
      ...DEFAULT_CLOSING_RULES,
      combos: [
        { id: "r1", name: "carcapromo", priceCents: 1, active: true, slots: [{ id: "x", label: "X", codes: [101], entrada: false }] },
        { id: "r2", name: "Happy", priceCents: 1000, active: true, slots: [{ id: "x", label: "X", codes: [102], entrada: false }] },
        { id: "r3", name: "Desligado", priceCents: 1000, active: false, slots: [{ id: "x", label: "X", codes: [102], entrada: false }] },
      ],
    };
    expect(closingCombos(catalog, rules).map((c) => c.name)).toEqual(["CarcaPromo", "Dupla de suco", "Happy"]);
  });
});

describe("combos do cardápio no fechamento: itens já servidos", () => {
  const off = (s: MenuSale): MenuSale => ({ ...s, active: false });
  it("item tirado dos pedidos continua servindo no combo (já foi lançado)", () => {
    const cat = { ...catalog, items: catalog.items.map((i) => (i.id === "refri" || i.id === "rucula" ? { ...i, sale: off(i.sale) } : i)) };
    const list = closingCombos(cat, DEFAULT_CLOSING_RULES);
    expect(list.map((c) => c.name)).toEqual(["CarcaPromo", "Dupla de suco"]);
    expect(list[0].slots.map((s) => s.codes)).toEqual([[201], [101, 102], []]);
  });

  it("cada parte leva a referência dos itens; item sem código fica só pela referência", () => {
    const cat = { ...catalog, items: catalog.items.map((i) => (i.id === "refri" ? { ...i, sale: { ...off(i.sale), options: [{ ...i.sale.options[0], code: null }] } } : i)) };
    const slot = closingCombos(cat, DEFAULT_CLOSING_RULES)[0].slots[1];
    expect(slot.codes).toEqual([101]);
    expect(slot.refs).toEqual(["suco:o0", "refri:o0"]);
  });

  it("combo tirado dos pedidos à mão não aparece; tirado pela faixa de códigos aparece", () => {
    const comboOff = (extra: Partial<ComboSale>) => ({ ...catalog, combos: [{ ...catalog.combos[0], sale: { ...catalog.combos[0].sale, active: false, code: null, ...extra } }] });
    expect(closingCombos(comboOff({}), DEFAULT_CLOSING_RULES)).toEqual([]);
    expect(closingCombos(comboOff({ offByRange: true }), DEFAULT_CLOSING_RULES).map((c) => c.name)).toEqual(["CarcaPromo"]);
  });

  it("só junta sozinho no fechamento o combo marcado para isso", () => {
    const cat = { ...catalog, combos: [{ ...catalog.combos[0], sale: { ...catalog.combos[0].sale, auto: true as const } }, catalog.combos[1]] };
    expect(closingCombos(cat, DEFAULT_CLOSING_RULES).map((c) => [c.name, c.active])).toEqual([
      ["CarcaPromo", true],
      ["Dupla de suco", false],
    ]);
  });
});

describe("montar combo na mão", () => {
  const carca = () => closingCombos(catalog, DEFAULT_CLOSING_RULES)[0];
  const pick = (combo: AutoCombo, lineIds: (string | null)[], comandaId: string): ManualCombo => ({
    id: "m1",
    combo,
    picks: combo.slots.map((s, i) => (s.entrada ? { slotId: s.id, lineId: null, comandaId } : { slotId: s.id, lineId: lineIds[i], comandaId: null })),
  });

  it("junta os itens escolhidos no preço do combo, mesmo com os automáticos desligados", () => {
    const pizza = line(201, "Pizza de Rúcula", 4900);
    const suco = line(101, "Suco de Limão", 1200);
    const outro = line(300, "Fichas de Poker", 3800);
    const c = comanda("a", 1001, [outro, suco, pizza]);
    const bill = computeBill([c], DEFAULT_CLOSING_RULES, [], { ...OFF, manualCombos: [pick(carca(), [pizza.id, suco.id], "a")] });
    const combo = bill.rows.find((r) => r.type === "combo")!;
    expect(combo).toMatchObject({ label: "CarcaPromo", grossCents: 8600, netCents: 7200, discountCents: 1400, manual: true, comboId: "m1" });
    expect(combo.detail).toBe("Pizza de Rúcula + Suco de Limão + Entrada");
    expect(bill.rows.map((r) => r.label)).toEqual(["Fichas de Poker", "CarcaPromo"]);
    expect(bill.totalCents).toBe(3800 + 7200);
  });

  it("o que sobrou ainda entra nos combos automáticos", () => {
    const rules: ClosingRules = { ...DEFAULT_CLOSING_RULES, combos: [{ id: "r", name: "Dois refris", priceCents: 1000, active: true, slots: [{ id: "1", label: "R", codes: [102], entrada: false }, { id: "2", label: "R", codes: [102], entrada: false }] }] };
    const pizza = line(201, "Pizza de Rúcula", 4900);
    const refri = line(102, "Refri", 800, 3);
    const bill = computeBill([comanda("a", 1001, [pizza, refri])], rules, [], { service: false, autoCombos: true, manualCombos: [pick(carca(), [pizza.id, refri.id], "a")] });
    expect(bill.rows.filter((r) => r.type === "combo").map((r) => r.label)).toEqual(["CarcaPromo", "Dois refris"]);
  });

  it("não monta se não sai mais barato, nem se o item saiu da conta ou ganhou desconto", () => {
    const pizza = line(201, "Pizza de Rúcula", 4900);
    const suco = line(101, "Suco de Limão", 1200);
    const c = comanda("a", 1001, [pizza, suco]);
    const caro = { ...carca(), priceCents: 9999 };
    const b1 = computeBill([c], DEFAULT_CLOSING_RULES, [], { ...OFF, manualCombos: [pick(caro, [pizza.id, suco.id], "a")] });
    expect(b1.rows.some((r) => r.type === "combo")).toBe(false);
    expect(b1.warnings[0]).toMatch(/CarcaPromo.*mais barato/);

    const b2 = computeBill([comanda("a", 1001, [pizza])], DEFAULT_CLOSING_RULES, [], { ...OFF, manualCombos: [pick(carca(), [pizza.id, suco.id], "a")] });
    expect(b2.rows.some((r) => r.type === "combo")).toBe(false);
    expect(b2.warnings[0]).toMatch(/CarcaPromo/);

    const cortesia: Adjustment = { id: "x", target: { kind: "linha", lineId: suco.id, qty: 1 }, mode: "cortesia", amount: 0, reason: "Casa", byName: "G" };
    const b3 = computeBill([c], DEFAULT_CLOSING_RULES, [cortesia], { ...OFF, manualCombos: [pick(carca(), [pizza.id, suco.id], "a")] });
    expect(b3.rows.some((r) => r.type === "combo")).toBe(false);
  });

  it("o que dá para escolher: unidades livres (sem as já usadas e as ajustadas) e entradas livres", () => {
    const pizza = line(201, "Pizza de Rúcula", 4900);
    const suco = line(101, "Suco de Limão", 1200, 3);
    const a = comanda("a", 1001, [pizza, suco]);
    const b = comanda("b", 1002, []);
    const desconto: Adjustment = { id: "x", target: { kind: "linha", lineId: suco.id, qty: 1 }, mode: "valor", amount: 100, reason: "R", byName: "G" };
    const used = [pick(carca(), [pizza.id, suco.id], "a")];
    const ch = manualComboChoices([a, b], DEFAULT_CLOSING_RULES, [desconto], used);
    expect(ch.lines.map((l) => [l.name, l.free, l.number])).toEqual([
      ["Pizza de Rúcula", 0, 1001],
      ["Suco de Limão", 1, 1001],
    ]);
    expect(ch.entradas).toEqual([{ comandaId: "b", number: 1002, priceCents: 2500 }]);
  });
});

describe("aviso no botão Montar combo", () => {
  const list = closingCombos(catalog, DEFAULT_CLOSING_RULES);
  const ready = (comandas: BillComanda[], combos = list, manual: ManualCombo[] = []) =>
    readyCombos(combos, manualComboChoices(comandas, DEFAULT_CLOSING_RULES, [], manual)).map((c) => c.name);

  it("avisa o combo que fecha com a conta e sai mais barato", () => {
    expect(ready([comanda("c1", 1001, [line(101, "Suco de Limão", 1200, 2)])])).toEqual(["Dupla de suco"]);
  });

  it("não avisa combo que junta sozinho (esse o fechamento já monta)", () => {
    const auto = list.map((c) => ({ ...c, active: true }));
    expect(ready([comanda("c1", 1001, [line(101, "Suco de Limão", 1200, 2)])], auto)).toEqual([]);
  });

  it("não avisa quando separado sai mais barato", () => {
    const caro = list.map((c) => (c.name === "Dupla de suco" ? { ...c, priceCents: 3000 } : c));
    expect(ready([comanda("c1", 1001, [line(101, "Suco de Limão", 1200, 2)])], caro)).toEqual([]);
  });

  it("item que já está num combo montado na mão não conta de novo", () => {
    const l = line(101, "Suco de Limão", 1200, 2);
    const dupla = list.find((c) => c.name === "Dupla de suco") as AutoCombo;
    const manual: ManualCombo[] = [{ id: "m1", combo: dupla, picks: dupla.slots.map((s) => ({ slotId: s.id, lineId: l.id, comandaId: null })) }];
    expect(ready([comanda("c1", 1001, [l])], list, manual)).toEqual([]);
  });

  it("avisa o combo com entrada quando a conta tem pizza, bebida e entrada", () => {
    expect(ready([comanda("c1", 1001, [line(201, "Pizza de Rúcula", 4900), line(102, "Refri", 800)])])).toEqual(["CarcaPromo"]);
  });
});

describe("entrada já coberta por combo lançado", () => {
  it("não aparece para montar outro combo", () => {
    const lancado: BillLine = { ...line(900, "CarcaPromo", 7200), kind: "combo", passports: 1 };
    expect(manualComboChoices([comanda("c1", 1001, [lancado]), comanda("c2", 1002, [])], DEFAULT_CLOSING_RULES, [], []).entradas.map((e) => e.comandaId)).toEqual(["c2"]);
    expect(manualComboChoices([comanda("c1", 1001, [{ ...lancado, passports: 2 }]), comanda("c2", 1002, [])], DEFAULT_CLOSING_RULES, [], []).entradas).toEqual([]);
  });
});
