import { describe, expect, it } from "vitest";
import type { ComboSale, MenuSale } from "../catalog";
import type { PedidosConfig } from "../config";
import { addEntry, avulsoLine, buildLaunchIndex, lineFromEntry, obsLine, type LaunchItem } from "../orders";
import { bumpFavorites, favoriteEntries, hasNote, parseQtyTerm, repeatOrder, sanitizeFavorites, toggleNote } from "../quick";
import type { SideDish } from "@/utils/sideDishes";

const config: PedidosConfig = { sectors: ["Bar", "Cozinha"], categorySectors: { Bebidas: "Bar", Porções: "Cozinha" }, codeRanges: {} };
const sale = (code: number, priceCents: number, over: Partial<MenuSale> = {}): MenuSale => ({
  active: true,
  sector: null,
  options: [{ id: "o0", label: "", code, priceCents }],
  addons: [],
  ...over,
});
const comboSale: ComboSale = {
  active: true,
  code: 900,
  priceCents: 4000,
  slots: [{ id: "s1", label: "Porção", qty: 1, choices: [{ itemId: "batata", optionId: "o0" }, { itemId: "aipim", optionId: "o0" }] }],
};
const catalog = {
  items: [
    { id: "chopp", name: "Chopp", type: "Bebidas", sale: sale(101, 1500) },
    { id: "caipi", name: "Caipirinha", type: "Bebidas", sale: sale(102, 2000, { addons: [{ id: "a1", label: "Vodka", priceCents: 600 }] }) },
    { id: "burger", name: "Burger", type: "Porções", sideDish: ["Fritas", "Salada"], sale: sale(201, 3500) },
    { id: "batata", name: "Batata", type: "Porções", sale: sale(202, 2500) },
    { id: "aipim", name: "Aipim", type: "Porções", sale: sale(203, 2600) },
  ],
  combos: [{ id: "c1", name: "Combo Porção", sale: comboSale }],
};
const index = buildLaunchIndex(catalog, config);

describe("quantidade na busca", () => {
  it("“3*101” e “3x chopp” lançam 3", () => {
    expect(parseQtyTerm("3*101")).toEqual({ qty: 3, term: "101" });
    expect(parseQtyTerm(" 2 x chopp ")).toEqual({ qty: 2, term: "chopp" });
    expect(parseQtyTerm("12X 202")).toEqual({ qty: 12, term: "202" });
  });
  it("sem quantidade (ou quantidade que não dá) fica 1", () => {
    expect(parseQtyTerm("101")).toEqual({ qty: 1, term: "101" });
    expect(parseQtyTerm("0*101")).toEqual({ qty: 1, term: "0*101" });
    expect(parseQtyTerm("100*101")).toEqual({ qty: 1, term: "100*101" });
    expect(parseQtyTerm("3*")).toEqual({ qty: 1, term: "3*" });
    expect(parseQtyTerm("xis 3")).toEqual({ qty: 1, term: "xis 3" });
  });
  it("lança a quantidade de uma vez e soma no que já tem", () => {
    const chopp = index.get(101)!;
    const lines = addEntry([], chopp, undefined, null, 3);
    expect(lines.map((l) => l.qty)).toEqual([3]);
    expect(addEntry(lines, chopp, undefined, null, 98)[0].qty).toBe(99);
  });
});

describe("mais pedidos (neste computador)", () => {
  it("conta cada código enviado", () => {
    const counts = bumpFavorites(bumpFavorites({}, [101, 201]), [101]);
    expect(counts).toEqual({ "101": 2, "201": 1 });
  });
  it("lido do navegador: só números válidos", () => {
    expect(sanitizeFavorites({ "101": 3, "abc": 2, "202": -1, "203": "x", "900": 1.5 })).toEqual({ "101": 3 });
    expect(sanitizeFavorites(null)).toEqual({});
  });
  it("os mais pedidos primeiro; o que saiu do cardápio some", () => {
    const list = favoriteEntries({ "202": 5, "101": 9, "555": 20, "900": 5 }, index, 3);
    expect(list.map((e) => e.code)).toEqual([101, 202, 900]);
  });
});

describe("pedir de novo (um envio da comanda)", () => {
  it("copia com o preço de agora e chave nova", () => {
    const old = [{ ...lineFromEntry(index.get(101)!), qty: 2, unitCents: 1200, notes: "sem gelo" }];
    const { lines, skipped } = repeatOrder(old, index);
    expect(skipped).toEqual([]);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ code: 101, qty: 2, unitCents: 1500, notes: "sem gelo" });
    expect(lines[0].key).not.toBe(old[0].key);
  });
  it("extras que ainda existem (preço de agora); acompanhamento que ainda dá", () => {
    const caipi = { ...lineFromEntry(index.get(102)!), addons: [{ id: "a1", label: "Vodka", priceCents: 500 }, { id: "zz", label: "Sumiu", priceCents: 100 }] };
    const burger = lineFromEntry(index.get(201)!, {}, "Fritas");
    const { lines } = repeatOrder([caipi, burger], index);
    expect(lines[0].addons).toEqual([{ id: "a1", label: "Vodka", priceCents: 600 }]);
    expect(lines[1].side).toBe("Fritas");
  });
  it("pedir de novo leva o detalhe dos extras (se ainda tem extra)", () => {
    const vodka = { id: "a1", label: "Vodka", priceCents: 500 };
    const keep = { ...lineFromEntry(index.get(102)!), addons: [vodka], addonNote: "Absolut" };
    const gone = { ...lineFromEntry(index.get(102)!), addons: [{ id: "zz", label: "Sumiu", priceCents: 100 }], addonNote: "sem" };
    const { lines } = repeatOrder([keep, gone], index);
    expect(lines[0].addonNote).toBe("Absolut");
    expect(lines[1]).not.toHaveProperty("addonNote");
  });
  it("acompanhamento em falta agora: vem sem, para escolher outro", () => {
    const sides: SideDish[] = [{ id: "f", name: "Fritas", available: false, order: 0 }, { id: "s", name: "Salada", available: true, order: 1 }];
    const idx = buildLaunchIndex(catalog, config, sides);
    const { lines } = repeatOrder([lineFromEntry(index.get(201)!, {}, "Fritas")], idx);
    expect(lines[0].side).toBeNull();
  });
  it("combo com a mesma escolha", () => {
    const { lines } = repeatOrder([lineFromEntry(index.get(900)!, { s1: 1 })], index);
    expect(lines[0].parts.map((p) => p.name)).toEqual(["Aipim"]);
  });
  it("o que saiu do cardápio ou está em falta fica de fora, com o nome", () => {
    const gone = { ...lineFromEntry(index.get(101)!), code: 555, name: "Vinho" };
    const sides: SideDish[] = [{ id: "f", name: "Fritas", available: false, order: 0 }, { id: "s", name: "Salada", available: false, order: 1 }];
    const idx = buildLaunchIndex(catalog, config, sides);
    const { lines, skipped } = repeatOrder([gone, lineFromEntry(index.get(201)!, {}, "Fritas"), lineFromEntry(index.get(101)!)], idx);
    expect(lines.map((l) => l.code)).toEqual([101]);
    expect(skipped).toEqual(["Vinho (saiu do cardápio)", "Burger (em falta)"]);
  });
  it("avulso e observação vêm iguais", () => {
    const { lines } = repeatOrder([avulsoLine({ name: "Rolha", priceCents: 3000, qty: 1, sector: "-" }), obsLine("Sem pressa", "*")], index);
    expect(lines.map((l) => [l.tag, l.name, l.unitCents])).toEqual([
      ["avulso", "Rolha", 3000],
      ["obs", "Sem pressa", 0],
    ]);
  });
  it("item que mudou de tipo (virou combo) fica de fora", () => {
    const fake = { ...(index.get(101) as LaunchItem), code: 900 };
    const { skipped } = repeatOrder([lineFromEntry(fake)], index);
    expect(skipped).toEqual(["Chopp (saiu do cardápio)"]);
  });
});

describe("observação rápida liga e desliga", () => {
  it("põe, reconhece e tira só ela", () => {
    const a = toggleNote("", "sem gelo", 120);
    const b = toggleNote(a, "para viagem", 120);
    expect(b).toBe("sem gelo, para viagem");
    expect(hasNote(b, "Sem Gelo")).toBe(true);
    expect(toggleNote(b, "sem gelo", 120)).toBe("para viagem");
  });
  it("não mexe no que foi digitado, nem confunde pedaço de texto", () => {
    expect(hasNote("sem gelo e limão", "sem gelo")).toBe(false);
    expect(toggleNote("bem passada, sem gelo", "sem gelo", 120)).toBe("bem passada");
  });
  it("sem espaço, fica como estava", () => {
    expect(toggleNote("bem passada", "sem cebola", 15)).toBe("bem passada");
  });
});
