import { describe, expect, it } from "vitest";
import {
  codeUsage,
  comboSaleProblems,
  itemSector,
  menuSaleProblems,
  menuSaleStatus,
  nextFreeCode,
  salePreview,
  usedCodes,
  parseAddons,
  parsePriceText,
  sanitizeComboSale,
  sanitizeMenuSale,
  suggestComboSale,
  suggestMenuSale,
  type MenuSale,
} from "../catalog";
import { cleanSectorList, DEFAULT_PEDIDOS_CONFIG, NO_PRINT, sanitizePedidosConfig } from "../config";

describe("preço do cardápio (texto) → variações", () => {
  it("preço único, com ou sem espaço", () => {
    expect(parsePriceText("R$ 18,00")).toEqual([{ label: "", priceCents: 1800 }]);
    expect(parsePriceText("R$30,00")).toEqual([{ label: "", priceCents: 3000 }]);
    expect(parsePriceText("R$ 9,50")).toEqual([{ label: "", priceCents: 950 }]);
  });
  it("corrige erros de digitação comuns", () => {
    expect(parsePriceText("RS 30,00")).toEqual([{ label: "", priceCents: 3000 }]);
    expect(parsePriceText("R99,99")).toEqual([{ label: "", priceCents: 9999 }]);
  });
  it("tamanho antes do preço (pizzas)", () => {
    expect(parsePriceText("Broto(4 pedaços) R$ 49,00 / Grande(8 pedaços) R$79,00")).toEqual([
      { label: "Broto (4 pedaços)", priceCents: 4900 },
      { label: "Grande (8 pedaços)", priceCents: 7900 },
    ]);
  });
  it("tamanho entre parênteses depois do preço (chopp, dose/garrafa)", () => {
    expect(parsePriceText("R$15,00 (350 ml) R$21,00 (500ml)")).toEqual([
      { label: "350 ml", priceCents: 1500 },
      { label: "500ml", priceCents: 2100 },
    ]);
    expect(parsePriceText("R$15,00 (Dose) R$75,00(Garrafa)")).toEqual([
      { label: "Dose", priceCents: 1500 },
      { label: "Garrafa", priceCents: 7500 },
    ]);
  });
  it("sabores com nome antes do preço", () => {
    expect(parsePriceText("Mel Silvestre R$ 25,00 Amêndoas Maçã e Canela R$28,00")).toEqual([
      { label: "Mel Silvestre", priceCents: 2500 },
      { label: "Amêndoas Maçã e Canela", priceCents: 2800 },
    ]);
    expect(parsePriceText("Mel Silvestre R$ 25,00 ; Os demais sabores R$28,00")[1]).toEqual({ label: "Os demais sabores", priceCents: 2800 });
  });
  it("sem preço reconhecível", () => {
    expect(parsePriceText("Consulte")).toEqual([]);
    expect(parsePriceText("")).toEqual([]);
  });
});

describe("adicionais nas observações", () => {
  it("pega 'Adicional de X R$...' e ignora o resto", () => {
    expect(parseAddons(["Adicional de Vodka R$5,00", "Adicional de Oreo R$3,50", "Não faz parte da cortesia."])).toEqual([
      { label: "Vodka", priceCents: 500 },
      { label: "Oreo", priceCents: 350 },
    ]);
    expect(parseAddons(["Adicional de bola de sorvete R$ 5,00"])).toEqual([{ label: "Bola de sorvete", priceCents: 500 }]);
    expect(parseAddons(["Molho extra R$3"])).toEqual([{ label: "Molho extra", priceCents: 300 }]);
    expect(parseAddons(undefined)).toEqual([]);
  });
});

describe("sugestão de venda", () => {
  it("item com tamanhos vira uma variação por tamanho, sem código", () => {
    const s = suggestMenuSale({ value: "R$15,00 (350 ml) R$21,00 (500ml)", observation: ["Adicional de Vodka R$5,00"] });
    expect(s.options.map((o) => [o.label, o.code, o.priceCents])).toEqual([
      ["350 ml", null, 1500],
      ["500ml", null, 2100],
    ]);
    expect(s.addons.map((a) => a.label)).toEqual(["Vodka"]);
    expect(s.active).toBe(true);
    expect(s.sector).toBeNull();
  });
  it("item sem preço vira uma variação vazia", () => {
    expect(suggestMenuSale({ value: "Consulte" }).options.map((o) => o.priceCents)).toEqual([null]);
  });
  it("combo: uma parte para cada +", () => {
    const c = suggestComboSale({ value: "R$ 72,00", description: "PIZZA BROTO( 4 pedaços) + REFRI ou SUCO ou Chopp lager 350ml + PASSAPORTE" });
    expect(c.priceCents).toBe(7200);
    expect(c.slots.map((s) => s.label)).toEqual(["PIZZA BROTO (4 pedaços)", "REFRI ou SUCO ou Chopp lager 350ml", "PASSAPORTE"]);
  });
});

describe("leitura do banco", () => {
  it("item sem dados de venda continua como sempre (null)", () => {
    expect(sanitizeMenuSale(undefined)).toBeNull();
    expect(sanitizeComboSale(null)).toBeNull();
  });
  it("valores estranhos viram padrão seguro", () => {
    const s = sanitizeMenuSale({ active: "sim", options: [{ code: 1.5, priceCents: -3, label: 7 }], addons: [{ label: "" }] });
    expect(s).toEqual({ active: true, sector: null, options: [{ id: "o0", label: "", code: null, priceCents: null }], addons: [] });
  });
});

describe("conferência", () => {
  const config = sanitizePedidosConfig({ sectors: ["Bar", "Cozinha"], categorySectors: { Drinks: "bar", Pizzas: "Cozinha", Lixo: "Garagem" } });
  const sale = (over: Partial<MenuSale> = {}): MenuSale => ({
    active: true,
    sector: null,
    options: [{ id: "a", label: "", code: 10, priceCents: 1900 }],
    addons: [],
    ...over,
  });

  it("configuração: setor da categoria com a grafia da lista; setor inexistente é descartado", () => {
    expect(config.categorySectors).toEqual({ Drinks: "Bar", Pizzas: "Cozinha" });
    expect(sanitizePedidosConfig({}).sectors).toEqual(DEFAULT_PEDIDOS_CONFIG.sectors);
  });
  it("setor do item: o próprio, senão o da categoria", () => {
    expect(itemSector(sale(), "Drinks", config)).toBe("Bar");
    expect(itemSector(sale({ sector: "Cozinha" }), "Drinks", config)).toBe("Cozinha");
    expect(itemSector(sale(), "Snacks", config)).toBeNull();
  });
  it("não imprimir: vale na categoria e no item; o item manda", () => {
    const cfg = sanitizePedidosConfig({ sectors: ["Bar", "Cozinha"], categorySectors: { Geladeira: NO_PRINT, Drinks: "Bar" } });
    expect(cfg.categorySectors.Geladeira).toBe(NO_PRINT);
    // Categoria não imprime, item escolheu o Bar: sai no Bar
    expect(itemSector(sale({ sector: "Bar" }), "Geladeira", cfg)).toBe("Bar");
    // Categoria não imprime: o item também não
    expect(itemSector(sale(), "Geladeira", cfg)).toBe(NO_PRINT);
    // Categoria no Bar, item marcado para não imprimir: só ele não sai
    expect(itemSector(sale({ sector: NO_PRINT }), "Drinks", cfg)).toBe(NO_PRINT);
  });
  it("não imprimir conta como impressora escolhida (o item fica pronto)", () => {
    const usage = codeUsage([{ code: 10, ref: "x" }]);
    expect(menuSaleProblems(sale({ sector: NO_PRINT }), "Snacks", config, usage)).toEqual([]);
  });
  it("nenhum setor pode se chamar como o não imprimir", () => {
    expect(cleanSectorList(["Bar", NO_PRINT, "Cozinha"])).toEqual(["Bar", "Cozinha"]);
  });
  it("pronto quando tem código único, preço e setor", () => {
    const usage = codeUsage([{ code: 10, ref: "x" }]);
    const problems = menuSaleProblems(sale(), "Drinks", config, usage);
    expect(problems).toEqual([]);
    expect(menuSaleStatus(sale(), problems)).toBe("pronto");
  });
  it("aponta o que falta", () => {
    const usage = codeUsage([
      { code: 10, ref: "x" },
      { code: 10, ref: "y" },
    ]);
    const s = sale({
      options: [
        { id: "a", label: "350 ml", code: 10, priceCents: null },
        { id: "b", label: "", code: null, priceCents: 2100 },
      ],
    });
    const problems = menuSaleProblems(s, "Snacks", config, usage);
    expect(problems).toEqual([
      "Falta escolher a impressora.",
      "Dê nome a cada opção (ex.: 350 ml, Broto).",
      "Código 10 repetido.",
      "Falta o preço (350 ml).",
      "Falta o código (sem nome).",
    ]);
    expect(menuSaleStatus(s, problems)).toBe("faltando");
    expect(menuSaleStatus(sale({ active: false }), problems)).toBe("fora");
    expect(menuSaleStatus(null, [])).toBe("nao-configurado");
  });
  it("combo: código, preço, partes e itens que sumiram", () => {
    const usage = codeUsage([{ code: 500, ref: "combo" }]);
    const combo = { active: true, code: 500, priceCents: 7200, slots: [{ id: "s", label: "Pizza", qty: 1, choices: [{ itemId: "i1", optionId: "o1" }] }] };
    expect(comboSaleProblems(combo, usage, () => true)).toEqual([]);
    expect(comboSaleProblems(combo, usage, () => false)).toEqual(["Pizza: um item escolhido não existe mais."]);
    expect(comboSaleProblems({ ...combo, code: null, priceCents: null, slots: [] }, usage, () => true)).toEqual([
      "Falta o código.",
      "Falta o preço.",
      "Falta dizer o que vem no combo.",
    ]);
  });
  it("próximo código livre", () => {
    expect(nextFreeCode([1, 2, 4])).toBe(3);
    expect(nextFreeCode([100, 101], 100)).toBe(102);
  });
});

describe("prévia do item no pedido", () => {
  it("uma linha por variação, com o nome que vai na comanda", () => {
    const lines = salePreview("Batata frita", {
      active: true,
      sector: null,
      options: [
        { id: "a", label: "meia", code: 101, priceCents: 2500 },
        { id: "b", label: "inteira", code: null, priceCents: 4000 },
      ],
      addons: [],
    });
    expect(lines).toEqual([
      { id: "a", code: 101, name: "Batata frita (meia)", priceCents: 2500 },
      { id: "b", code: null, name: "Batata frita (inteira)", priceCents: 4000 },
    ]);
  });

  it("próximo código livre a partir de um número", () => {
    expect(nextFreeCode(usedCodes(new Map([[101, ["x"]], [102, ["y"]]])), 101)).toBe(103);
  });
});
