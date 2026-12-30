import { describe, expect, it } from "vitest";
import { formatBRL } from "@/rental/money";
import {
  addonsFromObservations,
  addonsProblem,
  cleanAddons,
  shownAddons,
  codeUsage,
  comboSaleProblems,
  isPassport,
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
    // Só o Passaporte já vem escolhido; o resto falta escolher
    expect(c.slots.map((s) => s.entrada)).toEqual([false, false, true]);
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
  it("configuração: faixas de código por seção (descarta as inválidas)", () => {
    const cfg = sanitizePedidosConfig({ codeRanges: { Snacks: { start: 1, end: 20 }, Ruim: { start: 30, end: 10 }, Zero: { start: 0, end: 5 }, Texto: "1-5" } });
    expect(cfg.codeRanges).toEqual({ Snacks: { start: 1, end: 20 } });
    expect(sanitizePedidosConfig({}).codeRanges).toEqual({});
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
  it("parte do combo: itens, Passaporte ou falta escolher", () => {
    const usage = codeUsage([{ code: 7, ref: "x" }]);
    const combo = (slot: object) => sanitizeComboSale({ code: 7, priceCents: 100, slots: [{ id: "s", label: "Parte", ...slot }] })!;
    // Combo de antes da escolha: sem itens continua sendo o Passaporte
    expect(isPassport(combo({}).slots[0])).toBe(true);
    expect(comboSaleProblems(combo({}), usage, () => true)).toEqual([]);
    expect(comboSaleProblems(combo({ entrada: true }), usage, () => true)).toEqual([]);
    expect(comboSaleProblems(combo({ entrada: false }), usage, () => true)).toEqual(["Parte: falta escolher os itens ou o Passaporte."]);
    // Passaporte não guarda itens; itens não são Passaporte
    const choices = [{ itemId: "a", optionId: "o" }];
    expect(combo({ entrada: true, choices }).slots[0].choices).toEqual([]);
    expect(isPassport(combo({ choices }).slots[0])).toBe(false);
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

describe("numerar os códigos de uma categoria", () => {
  const opt = (id: string, code: number | null) => ({ id, label: id, code, priceCents: 1000 });
  const s = (...options: ReturnType<typeof opt>[]) => ({ active: true, sector: null, options, addons: [] });
  const combo = (code: number | null) => ({ active: true, code, priceCents: 3000, slots: [] });

  it("dá os códigos em sequência, na ordem da lista, a partir do primeiro", async () => {
    const { numberRange } = await import("../catalog");
    const r = numberRange([{ id: "a", sale: s(opt("p", 30), opt("g", null)) }, { id: "b", sale: s(opt("u", 7)) }, { id: "x", sale: null }], 1, 3, [], []);
    expect(r.items.a.options.map((o) => o.code)).toEqual([1, 2]);
    expect(r.items.b.options[0].code).toBe(3);
    expect(r.items).not.toHaveProperty("x");
    expect(r.cleared).toEqual([]);
  });

  it("quem estava com um desses códigos fica sem código e indisponível", async () => {
    const { numberRange } = await import("../catalog");
    const others = [
      { id: "o1", name: "Suco", sale: s(opt("u", 2)) },
      { id: "o2", name: "Água", sale: s(opt("u", 9)) },
    ];
    const r = numberRange([{ id: "a", sale: s(opt("u", null)) }, { id: "b", sale: s(opt("u", null)) }], 1, 2, others, [{ id: "c1", name: "Combo casal", sale: combo(1) }]);
    expect(r.items.o1.options[0].code).toBeNull();
    expect(r.items.o1.active).toBe(false);
    expect(r.items).not.toHaveProperty("o2");
    expect(r.combos.c1).toMatchObject({ code: null, active: false, offByRange: true });
    expect(r.cleared).toEqual(["Suco", "Combo casal"]);
  });

  it("combo lido do banco: guarda \"juntar sozinho\" e a marca da faixa (só se estiver fora)", () => {
    const base = { code: 10, priceCents: 3000, slots: [] };
    expect(sanitizeComboSale({ ...base, active: true, auto: true })).toMatchObject({ auto: true });
    expect(sanitizeComboSale({ ...base, active: true, auto: "sim" })).not.toHaveProperty("auto");
    expect(sanitizeComboSale({ ...base, active: false, offByRange: true })).toMatchObject({ offByRange: true });
    expect(sanitizeComboSale({ ...base, active: true, offByRange: true })).not.toHaveProperty("offByRange");
  });

  it("não devolve o que já estava certo", async () => {
    const { numberRange } = await import("../catalog");
    const r = numberRange([{ id: "a", sale: s(opt("u", 5)) }, { id: "b", sale: s(opt("u", 6)) }], 5, 6, [], []);
    expect(r.items).toEqual({});
  });

  it("a faixa inteira fica reservada: código de fora da seção dentro dela é zerado, mesmo além dos usados", async () => {
    const { numberRange } = await import("../catalog");
    const others = [{ id: "o1", name: "Suco", sale: s(opt("u", 18)) }, { id: "o2", name: "Água", sale: s(opt("u", 21)) }];
    const r = numberRange([{ id: "a", sale: s(opt("u", null)) }], 1, 20, others, []);
    expect(r.items.a.options[0].code).toBe(1);
    expect(r.items.o1).toMatchObject({ active: false, options: [{ code: null }] });
    expect(r.items).not.toHaveProperty("o2");
    expect(r.cleared).toEqual(["Suco"]);
  });

  it("quem a faixa desativou volta para os pedidos ao ganhar código de novo; quem foi tirado à mão, não", async () => {
    const { numberRange, sanitizeMenuSale } = await import("../catalog");
    // Snacks 1 a 20 tira o Suco (código 3) dos pedidos, marcado
    const first = numberRange([{ id: "a", sale: s(opt("u", null)) }], 1, 20, [{ id: "o1", name: "Suco", sale: s(opt("u", 3)) }], []);
    const suco = sanitizeMenuSale(JSON.parse(JSON.stringify(first.items.o1)))!;
    expect(suco).toMatchObject({ active: false, offByRange: true });
    // Bebidas 71 a 120: o Suco ganha código e volta; a Água, tirada à mão, continua fora
    const agua = { ...s(opt("u", 90)), active: false };
    const r = numberRange([{ id: "o1", sale: suco }, { id: "o2", sale: agua }], 71, 120, [], []);
    expect(r.items.o1).toMatchObject({ active: true, options: [{ code: 71 }] });
    expect(r.items.o1).not.toHaveProperty("offByRange");
    expect(r.items.o2).toMatchObject({ active: false, options: [{ code: 72 }] });
  });

  it("item com a marca da faixa que pega código pelo próximo livre também volta", async () => {
    const { fillFromRange } = await import("../catalog");
    const r = fillFromRange({ ...s(opt("u", null)), active: false, offByRange: true }, { start: 1, end: 5 }, new Set());
    expect(r.sale).toMatchObject({ active: true, options: [{ code: 1 }] });
    expect(r.sale).not.toHaveProperty("offByRange");
  });

  it("a marca só vale enquanto está fora (ativo à mão, some)", async () => {
    const { sanitizeMenuSale } = await import("../catalog");
    expect(sanitizeMenuSale({ active: true, offByRange: true, options: [] })).not.toHaveProperty("offByRange");
    expect(sanitizeMenuSale({ active: false, offByRange: true, options: [] })).toMatchObject({ offByRange: true });
  });

  it("faixa que cruza a de outra seção: diz qual", async () => {
    const { rangeConflict } = await import("../catalog");
    const ranges = { Bebidas: { start: 15, end: 40 }, Snacks: { start: 1, end: 10 } };
    expect(rangeConflict(ranges, "Snacks", 1, 20)).toBe("Bebidas (15 a 40)");
    expect(rangeConflict(ranges, "Snacks", 1, 14)).toBeNull();
    expect(rangeConflict(ranges, "Pizzas", 41, 60)).toBeNull();
  });

  it("item novo na seção recebe o próximo código livre da faixa", async () => {
    const { fillFromRange } = await import("../catalog");
    const r = fillFromRange(s(opt("p", null), opt("g", 99), opt("m", 3)), { start: 1, end: 5 }, new Set([1, 3]));
    expect(r.sale.options.map((o) => o.code)).toEqual([2, 4, 3]);
    expect(r.given).toEqual([2, 4]);
    expect(r.missing).toBe(0);
  });

  it("faixa cheia: fica sem código e avisa quantos faltaram", async () => {
    const { fillFromRange } = await import("../catalog");
    const r = fillFromRange(s(opt("p", null), opt("g", null)), { start: 1, end: 2 }, new Set([1]));
    expect(r.sale.options.map((o) => o.code)).toEqual([2, null]);
    expect(r.missing).toBe(1);
  });
});

describe("extras editados no item do cardápio", () => {
  const a = (label: string, priceCents: number | null, id = label || "x") => ({ id, label, priceCents });

  it("cleanAddons tira as linhas vazias e arruma os espaços", () => {
    expect(cleanAddons([a("  Bacon  extra ", 500, "b"), a("", null, "v"), a(" ", null, "w")])).toEqual([a("Bacon extra", 500, "b")]);
  });

  it("addonsProblem aponta nome ou preço faltando e repetido", () => {
    expect(addonsProblem([a("Bacon", 500)])).toBeNull();
    expect(addonsProblem([a("Bacon", null)])).toBe("Falta o preço do extra Bacon.");
    expect(addonsProblem([a("", 300)])).toBe(`Falta o nome de um extra (${formatBRL(300)}).`);
    expect(addonsProblem([a("Bacon", 500, "1"), a("bacon", 400, "2")])).toBe("O extra bacon está repetido.");
    expect(addonsProblem([a("", null)])).toBeNull();
  });

  it("addonsFromObservations passa as observações com preço para os extras", () => {
    const r = addonsFromObservations(["Molho extra R$ 3", "Serve 2 pessoas", "Adicional de bacon R$5,00"], [a("Bacon", 600, "b")]);
    expect(r.observations).toEqual(["Serve 2 pessoas"]);
    expect(r.moved).toBe(2);
    expect(r.addons.map((x) => [x.label, x.priceCents])).toEqual([
      ["Bacon", 600],
      ["Molho extra", 300],
    ]);
  });

  it("shownAddons: o que o cliente vê (só extras com preço)", () => {
    expect(shownAddons({ options: [], addons: [a("Bacon", 500), a("Queijo", null)] })).toEqual([{ label: "Bacon", priceCents: 500 }]);
    expect(shownAddons(undefined)).toEqual([]);
  });
});

describe("pôr ou tirar dos pedidos em massa", () => {
  const sale = (active: boolean, extra: Partial<MenuSale> = {}): MenuSale => ({ active, sector: null, options: [{ id: "u", label: "", code: 5, priceCents: 1000 }], addons: [], ...extra });

  it("liga só quem está fora, tirando a marca da faixa; quem não tem dados de venda fica de fora", async () => {
    const { bulkActive } = await import("../catalog");
    const r = bulkActive(
      [
        { id: "a", sale: sale(false, { offByRange: true }) },
        { id: "b", sale: sale(true) },
        { id: "c", sale: null },
        { id: "d", sale: sale(false) },
      ],
      true,
    );
    expect(Object.keys(r)).toEqual(["a", "d"]);
    expect(r.a).toEqual(sale(true));
    expect(r.d.active).toBe(true);
  });

  it("desliga só quem está nos pedidos", async () => {
    const { bulkActive } = await import("../catalog");
    const r = bulkActive([{ id: "a", sale: sale(true) }, { id: "b", sale: sale(false) }], false);
    expect(r).toEqual({ a: sale(false) });
  });
});
