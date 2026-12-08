import { describe, expect, it } from "vitest";
import { billLinesFromOrders } from "../bill";
import type { MenuSale } from "../catalog";
import { NO_PRINT, type PedidosConfig } from "../config";
import { extraProblems, sanitizeExtras, type InternalItem } from "../extras";
import {
  ALL_SECTORS,
  avulsoLine,
  buildLaunchIndex,
  buildLaunchMenu,
  INTERNAL_CATEGORY,
  itemCount,
  lineFromEntry,
  lineProblem,
  obsLine,
  orderTotalCents,
  sanitizeComandaOrder,
  splitBySector,
  unprintedItems,
  type ComandaOrder,
} from "../orders";
import { sanitizePrintJob, ticketLayout, ticketText, type PrintJob } from "../printJobs";

const config: PedidosConfig = { sectors: ["Bar", "Cozinha"], categorySectors: { Bebidas: "Bar" }, codeRanges: {} };
const sale = (code: number): MenuSale => ({ active: true, sector: null, options: [{ id: "o0", label: "", code, priceCents: 1500 }], addons: [] });
const catalog = { items: [{ id: "chopp", name: "Chopp", type: "Bebidas", sale: sale(101) }], combos: [] };
const extra = (over: Partial<InternalItem> = {}): InternalItem => ({ id: "e1", name: "Embalagem", code: 900, priceCents: 200, sector: NO_PRINT, active: true, choices: [], ...over });
const usage = new Map<number, string[]>([[101, ["Chopp"]]]);

describe("itens internos (fora do cardápio)", () => {
  it("lidos do banco: o que não presta vira padrão seguro", () => {
    const list = sanitizeExtras({
      items: [
        { id: "a", name: "  Dose extra  ", code: 901, priceCents: 1000, sector: "Bar", active: true },
        { id: "b", name: "Sem código", code: "x", priceCents: -5, sector: 3, active: "sim" },
        { id: "", name: "Sem id" },
        "lixo",
      ],
    });
    expect(list).toEqual([
      { id: "a", name: "Dose extra", code: 901, priceCents: 1000, sector: "Bar", active: true, choices: [] },
      { id: "b", name: "Sem código", code: null, priceCents: null, sector: null, active: false, choices: [] },
    ]);
    expect(sanitizeExtras(null)).toEqual([]);
  });

  it("o que falta para o item interno aparecer na tela do garçom", () => {
    expect(extraProblems(extra(), [extra()], config, usage)).toEqual([]);
    expect(extraProblems(extra({ name: "", code: null, priceCents: null, sector: null }), [], config, usage)).toEqual([
      "Escreva o nome.",
      "Falta o código.",
      "Falta o preço.",
      "Escolha a impressora.",
    ]);
    expect(extraProblems(extra({ sector: "Copa" }), [], config, usage)).toEqual(["Escolha a impressora."]);
  });

  it("código do cardápio vale mais: o item interno com o mesmo código fica parado", () => {
    expect(extraProblems(extra({ code: 101 }), [], config, usage)).toEqual(["O código 101 já é de Chopp."]);
    const a = extra();
    const b = extra({ id: "e2", name: "Copo" });
    expect(extraProblems(b, [a, b], config, usage)).toEqual(["O código 900 já é de Embalagem."]);
  });

  it("entra na busca por código com o setor dele; desligado ou com problema não entra", () => {
    const index = buildLaunchIndex(catalog, config, [], [extra(), extra({ id: "e2", name: "Dose", code: 901, sector: "Bar", active: false }), extra({ id: "e3", code: 101 })]);
    expect(index.get(900)).toMatchObject({ kind: "item", refId: "extra:e1", name: "Embalagem", priceCents: 200, sector: NO_PRINT, soldOut: false, sides: [] });
    expect(index.has(901)).toBe(false);
    expect(index.get(101)).toMatchObject({ refId: "chopp" });
  });

  it("aparece no fim do cardápio para tocar, numa categoria própria", () => {
    const index = buildLaunchIndex(catalog, config, [], [extra(), extra({ id: "e2", name: "Copo", code: 902 })]);
    const menu = buildLaunchMenu(catalog, index, [{ name: "Bebidas", order: 1, subtypes: [] }]);
    expect(menu.categories.map((c) => c.name)).toEqual(["Bebidas", INTERNAL_CATEGORY]);
    expect(menu.categories[1].groups.map((g) => g.name)).toEqual(["Copo", "Embalagem"]);
  });
});

describe("item interno com opções (ex.: refrigerante lata)", () => {
  it("opções lidas do banco: sem repetir, sem vazias, no máximo 20", () => {
    const [x] = sanitizeExtras({ items: [{ id: "r", name: "Refri lata", choices: [" Coca ", "coca", "", "Guaraná", 3, ...Array.from({ length: 30 }, (_, i) => `S${i}`)] }] });
    expect(x.choices.slice(0, 3)).toEqual(["Coca", "Guaraná", "S0"]);
    expect(x.choices).toHaveLength(20);
  });
  it("com duas ou mais opções, o garçom escolhe uma (como acompanhamento) e ela vai no papel", () => {
    const index = buildLaunchIndex(catalog, config, [], [extra({ name: "Refri lata", sector: "Bar", choices: ["Coca", "Guaraná", "Sprite"] })]);
    const entry = index.get(900);
    expect(entry).toMatchObject({ kind: "item", sides: ["Coca", "Guaraná", "Sprite"] });
    const line = { ...lineFromEntry(entry!), side: null };
    expect(lineProblem(line, index)).toBe("Escolha o acompanhamento.");
    expect(splitBySector([{ ...line, side: "Guaraná" }], config.sectors)).toEqual([{ sector: "Bar", items: [{ qty: 1, name: "Refri lata", notes: "Guaraná" }] }]);
  });
  it("uma opção só não é escolha", () => {
    const index = buildLaunchIndex(catalog, config, [], [extra({ choices: ["Coca"] })]);
    expect(index.get(900)).toMatchObject({ sides: [] });
  });
});

describe("item avulso e observação", () => {
  it("avulso: nome, preço e setor digitados, marcado como avulso", () => {
    const l = avulsoLine({ name: "  Taxa da rolha ", priceCents: 3000, qty: 2, sector: NO_PRINT });
    expect(l).toMatchObject({ kind: "item", tag: "avulso", refId: "avulso", code: 0, name: "Taxa da rolha", qty: 2, unitCents: 3000, sector: NO_PRINT, addons: [], parts: [] });
    expect(lineProblem(l, new Map())).toBeNull();
  });

  it("observação: sem preço e fora da contagem de itens", () => {
    const o = obsLine(" Cliente alérgico a amendoim ", "Cozinha");
    expect(o).toMatchObject({ tag: "obs", refId: "obs", code: 0, name: "Cliente alérgico a amendoim", qty: 1, unitCents: 0, sector: "Cozinha" });
    const a = avulsoLine({ name: "Copo", priceCents: 500, qty: 1, sector: "Bar" });
    expect(itemCount([o, a])).toBe(1);
    expect(orderTotalCents([o, a])).toBe(500);
    expect(unprintedItems([obsLine("x", NO_PRINT)])).toEqual([]);
  });

  it("a marca é guardada no pedido; marca estranha some", () => {
    const order = sanitizeComandaOrder("o1", { items: [{ ...obsLine("x", "Bar") }, { ...avulsoLine({ name: "Copo", priceCents: 1, qty: 1, sector: "Bar" }) }, { name: "Chopp", tag: "hack" }] });
    expect(order.items.map((l) => l.tag)).toEqual(["obs", "avulso", undefined]);
    expect("tag" in order.items[2]).toBe(false);
  });

  it("no papel a observação sai como OBS, no começo do setor", () => {
    const chopp = { ...avulsoLine({ name: "Chopp", priceCents: 1, qty: 2, sector: "Bar" }), tag: undefined };
    const groups = splitBySector([chopp, obsLine("Sem gelo em nada", "Bar")], config.sectors);
    expect(groups).toEqual([{ sector: "Bar", items: [{ qty: 1, name: "OBS: Sem gelo em nada", obs: true }, { qty: 2, name: "Chopp" }] }]);
  });

  it("observação para todos vai a cada setor que tem item no pedido (ou a todos, se só tem ela)", () => {
    const burger = avulsoLine({ name: "Burger", priceCents: 1, qty: 1, sector: "Cozinha" });
    expect(splitBySector([burger, obsLine("Mesa com pressa", ALL_SECTORS)], config.sectors).map((g) => [g.sector, g.items.length])).toEqual([["Cozinha", 2]]);
    expect(splitBySector([obsLine("Trocar a mesa 5 pela 7", ALL_SECTORS)], config.sectors).map((g) => g.sector)).toEqual(["Bar", "Cozinha"]);
  });

  it("na conta: observação não entra; avulso aparece marcado", () => {
    const order = {
      id: "o1",
      items: [obsLine("Sem gelo", "Bar"), { ...avulsoLine({ name: "Rolha", priceCents: 3000, qty: 1, sector: NO_PRINT }), key: "k2" }],
    } as unknown as ComandaOrder;
    expect(billLinesFromOrders([order])).toEqual([{ id: "o1:k2", kind: "item", code: 0, name: "Rolha", detail: "avulso", qty: 1, unitCents: 3000 }]);
  });
});

describe("observação no papel", () => {
  const job = (over: Partial<PrintJob> = {}): PrintJob => ({ id: "abc123", kind: "comanda", sector: "Bar", items: [], status: "pendente", createdAt: 0, createdBy: "u", attempts: 0, ...over });

  it("a marca de observação é guardada", () => {
    expect(sanitizePrintJob("x", { items: [{ qty: 1, name: "OBS: x", obs: true }, { qty: 1, name: "Y", obs: "sim" }] }).items).toEqual([
      { qty: 1, name: "OBS: x", obs: true },
      { qty: 1, name: "Y" },
    ]);
  });

  it("sai sem a quantidade na frente", () => {
    const text = ticketText(ticketLayout(job({ items: [{ qty: 1, name: "OBS: Sem gelo", obs: true }, { qty: 2, name: "Chopp" }] }), 32), 32);
    expect(text).toContain("\nOBS: Sem gelo");
    expect(text).not.toContain("1x OBS");
    expect(text).toContain("2x Chopp");
  });
});
