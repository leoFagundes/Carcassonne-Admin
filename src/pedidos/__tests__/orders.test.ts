import { describe, expect, it } from "vitest";
import type { ComboSale, MenuSale } from "../catalog";
import { NO_PRINT, type PedidosConfig } from "../config";
import {
  addEntry,
  addonLabels,
  buildLaunchIndex,
  buildLaunchMenu,
  lineProblem,
  matchesSearch,
  comandaKey,
  itemCount,
  lineFromEntry,
  lineTotalCents,
  orderTotalCents,
  parseComandaInput,
  resolveTable,
  cleanCustomerName,
  sanitizeComanda,
  sanitizeComandaOrder,
  slotNeedsPick,
  splitBySector,
  unprintedItems,
  type LaunchCombo,
  type LaunchItem,
  type OrderLine,
} from "../orders";

const config: PedidosConfig = { sectors: ["Bar", "Cozinha"], categorySectors: { Bebidas: "Bar", Porções: "Cozinha" }, codeRanges: {} };

const sale = (over: Partial<MenuSale> = {}): MenuSale => ({
  active: true,
  sector: null,
  options: [{ id: "o0", label: "", code: 101, priceCents: 1500 }],
  addons: [],
  ...over,
});

describe("comanda e mesa digitadas", () => {
  it("aceita vírgula, ponto ou só a comanda", () => {
    expect(parseComandaInput("1001,5")).toEqual({ number: 1001, table: 5 });
    expect(parseComandaInput("1018.42")).toEqual({ number: 1018, table: 42 });
    expect(parseComandaInput(" 1001 ")).toEqual({ number: 1001, table: null });
  });
  it("aceita # e separador repetido, misturado ou sobrando no fim", () => {
    for (const t of ["1001#4", "1001,,,4", "1001,.4", "1001#,4", "1001 4", "1001 , 4", "1001;4", "1001..4", "1001##4"]) expect(parseComandaInput(t), t).toEqual({ number: 1001, table: 4 });
    for (const t of ["1001,", "1001,,", "1001#", "1001."]) expect(parseComandaInput(t), t).toEqual({ number: 1001, table: null });
  });
  it("recusa o que não é comanda", () => {
    for (const bad of ["0", "100000", "1001,0", "1001,1000", "abc", "1001,5,3", "", ","]) expect(parseComandaInput(bad)).toBeNull();
  });
  it("chave separa o treino", () => {
    expect(comandaKey(1001, true)).toBe("T1001");
    expect(comandaKey(1001, false)).toBe("1001");
  });
});

describe("mesa da comanda", () => {
  it("comanda nova exige a mesa", () => {
    expect(resolveTable(null, 5)).toEqual({ ok: true, table: 5 });
    expect(resolveTable(null, null)).toEqual({ ok: false, error: "Comanda nova: informe a mesa (ex.: 1001,5)." });
  });
  it("comanda aberta usa a última mesa ou troca pela informada", () => {
    expect(resolveTable({ table: 3 }, null)).toEqual({ ok: true, table: 3 });
    expect(resolveTable({ table: 3 }, 7)).toEqual({ ok: true, table: 7 });
  });
});

const catalog = {
  items: [
    {
      id: "chopp",
      name: "Chopp",
      type: "Bebidas",
      sale: sale({
        options: [
          { id: "p", label: "300 ml", code: 101, priceCents: 1200 },
          { id: "g", label: "500 ml", code: 102, priceCents: 1600 },
        ],
      }),
    },
    { id: "caipi", name: "Caipirinha", type: "Bebidas", sale: sale({ options: [{ id: "o0", label: "", code: 110, priceCents: 2000 }], addons: [{ id: "a1", label: "Vodka", priceCents: 500 }] }) },
    { id: "batata", name: "Batata", type: "Porções", sale: sale({ options: [{ id: "o0", label: "", code: 201, priceCents: 2900 }] }) },
    { id: "fora", name: "Fora", type: "Bebidas", sale: sale({ active: false, options: [{ id: "o0", label: "", code: 120, priceCents: 1000 }] }) },
    { id: "semimpressora", name: "Sem impressora", type: "Outros", sale: sale({ options: [{ id: "o0", label: "", code: 130, priceCents: 1000 }] }) },
    { id: "semsale", name: "Sem sale", type: "Bebidas", sale: null },
  ],
  combos: [
    {
      id: "combo1",
      name: "Combo Happy",
      sale: {
        active: true,
        code: 900,
        priceCents: 5000,
        slots: [
          { id: "s1", label: "Bebida", qty: 1, choices: [{ itemId: "chopp", optionId: "g" }, { itemId: "fora", optionId: "o0" }, { itemId: "caipi", optionId: "o0" }] },
          { id: "s2", label: "Porção", qty: 1, choices: [{ itemId: "batata", optionId: "o0" }] },
          { id: "s3", label: "Passaporte", qty: 1, choices: [] },
        ],
      } satisfies ComboSale,
    },
    {
      id: "combo2",
      name: "Combo Quebrado",
      sale: { active: true, code: 901, priceCents: 3000, slots: [{ id: "s1", label: "Bebida", qty: 1, choices: [{ itemId: "fora", optionId: "o0" }] }] } satisfies ComboSale,
    },
  ],
};

describe("índice de códigos para lançar", () => {
  const index = buildLaunchIndex(catalog, config);

  it("cada variação pronta vira um código, com nome, preço, setor e extras", () => {
    expect(index.get(102)).toEqual({ kind: "item", code: 102, refId: "chopp", optionId: "g", name: "Chopp (500 ml)", priceCents: 1600, sector: "Bar", addons: [], sides: [], sidesOut: [], soldOut: false, category: "Bebidas" });
    expect((index.get(110) as LaunchItem).addons).toEqual([{ id: "a1", label: "Vodka", priceCents: 500 }]);
    expect((index.get(201) as LaunchItem).sector).toBe("Cozinha");
  });

  it("fora dos pedidos, com problema ou sem configurar não entra", () => {
    expect(index.has(120)).toBe(false);
    expect(index.has(130)).toBe(false);
    expect([...index.keys()].sort()).toEqual([101, 102, 110, 201, 900]);
  });

  it("combo leva o nome e o setor de cada escolha pronta", () => {
    const combo = index.get(900) as LaunchCombo;
    expect(combo.slots[0].choices).toEqual([
      { itemId: "chopp", optionId: "g", name: "Chopp (500 ml)", sector: "Bar" },
      { itemId: "caipi", optionId: "o0", name: "Caipirinha", sector: "Bar" },
    ]);
    expect(combo.slots[2].choices).toEqual([]);
    expect(slotNeedsPick(combo.slots[0])).toBe(true);
    expect(slotNeedsPick(combo.slots[1])).toBe(false);
    expect(slotNeedsPick(combo.slots[2])).toBe(false);
  });

  it("combo com uma parte que ficou sem escolha não entra", () => {
    expect(index.has(901)).toBe(false);
  });
});

describe("linhas do pedido", () => {
  const index = buildLaunchIndex(catalog, config);
  const chopp = index.get(102)!;
  const combo = index.get(900)!;

  it("o mesmo código soma na quantidade", () => {
    const lines = addEntry(addEntry([], chopp), chopp);
    expect(lines).toHaveLength(1);
    expect(lines[0].qty).toBe(2);
  });

  it("linha com observação ou extra não junta", () => {
    const first = addEntry([], chopp);
    const withNote = [{ ...first[0], notes: "sem gelo" }];
    expect(addEntry(withNote, chopp)).toHaveLength(2);
    const caipi = index.get(110)!;
    const withAddon = addEntry([], caipi).map((l) => ({ ...l, addons: [{ id: "a1", label: "Vodka", priceCents: 500 }] }));
    expect(addEntry(withAddon, caipi)).toHaveLength(2);
  });

  it("combo nunca junta e guarda a escolha de cada parte", () => {
    const lines = addEntry(addEntry([], combo, { s1: 1 }), combo, { s1: 0 });
    expect(lines).toHaveLength(2);
    expect(lines[0].parts.map((p) => p.name)).toEqual(["Caipirinha", "Batata", "Passaporte"]);
    expect(lines[0].parts[2]).toMatchObject({ itemId: null, sector: null });
    expect(lines[1].parts[0].name).toBe("Chopp (500 ml)");
  });

  it("total: quantidade × (preço + extras)", () => {
    const line: OrderLine = { ...lineFromEntry(index.get(110)!), qty: 2, addons: [{ id: "a1", label: "Vodka", priceCents: 500 }] };
    expect(lineTotalCents(line)).toBe(5000);
    const lines = [line, lineFromEntry(chopp)];
    expect(orderTotalCents(lines)).toBe(6600);
    expect(itemCount(lines)).toBe(3);
  });
});

describe("comandas por setor", () => {
  const index = buildLaunchIndex(catalog, config);

  it("separa por setor, na ordem dos setores, com extras e observação na nota", () => {
    const batata = lineFromEntry(index.get(201)!);
    const caipi = { ...lineFromEntry(index.get(110)!), addons: [{ id: "a1", label: "Vodka", priceCents: 500 }], notes: "sem gelo" };
    expect(splitBySector([batata, caipi], config.sectors)).toEqual([
      { sector: "Bar", items: [{ qty: 1, name: "Caipirinha", notes: "+ Vodka · sem gelo" }] },
      { sector: "Cozinha", items: [{ qty: 1, name: "Batata" }] },
    ]);
  });

  it("combo sai repartido: cada parte no setor do item escolhido", () => {
    const combo = { ...lineFromEntry(index.get(900)!, { s1: 0 }), qty: 2 };
    expect(splitBySector([combo], config.sectors)).toEqual([
      { sector: "Bar", items: [{ qty: 2, name: "Chopp (500 ml)", notes: "Combo Happy" }] },
      { sector: "Cozinha", items: [{ qty: 2, name: "Batata", notes: "Combo Happy" }] },
    ]);
  });

  it("não imprimir: fica fora do papel; Bar e Cozinha saem cada um com os seus itens", () => {
    const cfg: PedidosConfig = { sectors: ["Bar", "Cozinha"], categorySectors: { Bebidas: "Bar", Porções: "Cozinha", Geladeira: NO_PRINT }, codeRanges: {} };
    const cat = {
      items: [
        { id: "chopp", name: "Chopp", type: "Bebidas", sale: sale({ options: [{ id: "o0", label: "", code: 101, priceCents: 1600 }] }) },
        { id: "batata", name: "Batata", type: "Porções", sale: sale({ options: [{ id: "o0", label: "", code: 201, priceCents: 2900 }] }) },
        { id: "coca", name: "Coca", type: "Geladeira", sale: sale({ options: [{ id: "o0", label: "", code: 301, priceCents: 700 }] }) },
        { id: "agua", name: "Água", type: "Bebidas", sale: sale({ sector: NO_PRINT, options: [{ id: "o0", label: "", code: 302, priceCents: 500 }] }) },
      ],
      combos: [
        {
          id: "c",
          name: "Combo Coca",
          sale: {
            active: true,
            code: 900,
            priceCents: 3200,
            slots: [
              { id: "s1", label: "Bebida", qty: 1, choices: [{ itemId: "coca", optionId: "o0" }] },
              { id: "s2", label: "Porção", qty: 1, choices: [{ itemId: "batata", optionId: "o0" }] },
            ],
          } satisfies ComboSale,
        },
      ],
    };
    const idx = buildLaunchIndex(cat, cfg);
    // Itens que não imprimem continuam prontos para lançar (e entram na conta)
    expect(idx.get(301)).toMatchObject({ sector: NO_PRINT, priceCents: 700 });
    expect(idx.get(302)).toMatchObject({ sector: NO_PRINT });
    const mixed = [lineFromEntry(idx.get(101)!), lineFromEntry(idx.get(201)!), lineFromEntry(idx.get(301)!), lineFromEntry(idx.get(302)!)];
    expect(splitBySector(mixed, cfg.sectors)).toEqual([
      { sector: "Bar", items: [{ qty: 1, name: "Chopp" }] },
      { sector: "Cozinha", items: [{ qty: 1, name: "Batata" }] },
    ]);
    // Só o que o garçom pega: nenhum papel
    expect(splitBySector([lineFromEntry(idx.get(301)!), lineFromEntry(idx.get(302)!)], cfg.sectors)).toEqual([]);
    // Combo: a parte que não imprime fica fora; a outra sai
    expect(splitBySector([lineFromEntry(idx.get(900)!)], cfg.sectors)).toEqual([{ sector: "Cozinha", items: [{ qty: 1, name: "Batata", notes: "Combo Coca" }] }]);
    // Aviso na tela: o que o garçom pega (quantidade somada, partes de combo incluídas)
    const twoCocas = { ...lineFromEntry(idx.get(301)!), qty: 2 };
    expect(unprintedItems([...mixed, twoCocas, lineFromEntry(idx.get(900)!)])).toEqual(["4x Coca", "1x Água"]);
    expect(unprintedItems([lineFromEntry(idx.get(101)!)])).toEqual([]);
  });

  it("nada para imprimir: nenhum setor", () => {
    expect(splitBySector([], config.sectors)).toEqual([]);
  });
});

describe("item invisível no cardápio", () => {
  const cat = {
    items: [
      { id: "chopp", name: "Chopp", type: "Bebidas", isVisible: false, sale: sale({ options: [{ id: "o0", label: "", code: 101, priceCents: 1600 }] }) },
      { id: "batata", name: "Batata", type: "Porções", sale: sale({ options: [{ id: "o0", label: "", code: 201, priceCents: 2900 }] }) },
    ],
    combos: [],
  };
  it("aparece para o garçom como indisponível e não dá para enviar", () => {
    const index = buildLaunchIndex(cat, config);
    expect(index.get(101)).toMatchObject({ soldOut: true, offMenu: true });
    expect(index.get(201)).toMatchObject({ soldOut: false });
    expect(index.get(201)).not.toHaveProperty("offMenu");
    expect(lineProblem(lineFromEntry(index.get(101)!), index)).toBe("Indisponível no cardápio.");
  });
});

describe("detalhe dos extras", () => {
  const index = buildLaunchIndex(catalog, config);
  const vodka = { id: "a1", label: "Vodka", priceCents: 500 };

  it("sai no papel junto do extra", () => {
    const caipi = { ...lineFromEntry(index.get(110)!), addons: [vodka], addonNote: "Absolut", notes: "sem gelo" };
    expect(splitBySector([caipi], config.sectors)).toEqual([{ sector: "Bar", items: [{ qty: 1, name: "Caipirinha", notes: "+ Vodka (Absolut) · sem gelo" }] }]);
  });
  it("com mais de um extra, o detalhe vem separado (não fica preso ao último)", () => {
    const l = { addons: [vodka, { id: "a2", label: "Limão", priceCents: 200 }], addonNote: "Absolut" };
    expect(addonLabels(l)).toEqual(["+ Vodka", "+ Limão", "extras: Absolut"]);
  });
  it("sem extra marcado, o detalhe não aparece", () => {
    const caipi = { ...lineFromEntry(index.get(110)!), addonNote: "Absolut" };
    expect(splitBySector([caipi], config.sectors)).toEqual([{ sector: "Bar", items: [{ qty: 1, name: "Caipirinha" }] }]);
  });
  it("vale como item diferente: não soma com o mesmo item sem detalhe", () => {
    const caipi = index.get(110)! as LaunchItem;
    const lines = addEntry([{ ...lineFromEntry(caipi), addonNote: "Absolut" }], caipi);
    expect(lines).toHaveLength(2);
  });
  it("leitura do banco: guarda o detalhe só com extra marcado, até 60 letras", () => {
    const base = { key: "k", kind: "item", refId: "r", optionId: "o", code: 1, name: "X", qty: 1, unitCents: 100, side: null, notes: "", sector: "Bar", parts: [] };
    const o = sanitizeComandaOrder("p1", {
      items: [
        { ...base, addons: [vodka], addonNote: "x".repeat(80) },
        { ...base, addons: [], addonNote: "solto" },
      ],
    });
    expect(o.items[0].addonNote).toBe("x".repeat(60));
    expect(o.items[1]).not.toHaveProperty("addonNote");
  });
});

describe("leitura do banco", () => {
  it("comanda com campos estranhos volta ao padrão seguro", () => {
    const c = sanitizeComanda("abc", { number: "x", table: 5, totalCents: -3, status: "???", treino: true, key: "T1" });
    expect(c).toMatchObject({ id: "abc", number: 0, table: 5, totalCents: 0, status: "aberta", treino: true, key: "T1", itemCount: 0, orderCount: 0 });
  });
  it("pedido corta as linhas além de 60", () => {
    const line = { key: "k", kind: "item", refId: "r", optionId: "o", code: 1, name: "X", qty: 1, unitCents: 100, addons: [], side: null, notes: "", sector: "Bar", parts: [] };
    const o = sanitizeComandaOrder("p1", { items: Array.from({ length: 70 }, () => line), totalCents: 100, comandaId: "c1" });
    expect(o.items).toHaveLength(60);
    expect(o.items[0]).toEqual(line);
    expect(o.comandaId).toBe("c1");
  });
});

describe("acompanhamentos (escolha de um)", () => {
  const withSides = {
    items: [
      { id: "abalone", name: "Abalone", type: "Snacks", sideDish: ["Pesto", "Cheddar", "Pesto"], sale: sale({ options: [{ id: "o0", label: "", code: 301, priceCents: 3800 }] }) },
      { id: "sushi", name: "Sushi go", type: "Snacks", sideDish: ["Doce de Leite"], sale: sale({ options: [{ id: "o0", label: "", code: 302, priceCents: 3800 }] }) },
    ],
    combos: [],
  };
  const cfg: PedidosConfig = { sectors: ["Cozinha"], categorySectors: { Snacks: "Cozinha" }, codeRanges: {} };
  const index = buildLaunchIndex(withSides, cfg);

  it("só vira escolha com duas ou mais opções (sem repetir)", () => {
    expect((index.get(301) as LaunchItem).sides).toEqual(["Pesto", "Cheddar"]);
    expect((index.get(302) as LaunchItem).sides).toEqual([]);
  });

  it("falta escolher: a linha avisa e não junta com outro acompanhamento", () => {
    const abalone = index.get(301)!;
    const lines = addEntry([], abalone);
    expect(lineProblem(lines[0], index)).toBe("Escolha o acompanhamento.");
    const chosen = addEntry([], abalone, undefined, "Pesto");
    expect(lineProblem(chosen[0], index)).toBeNull();
    expect(addEntry(chosen, abalone, undefined, "Pesto")[0].qty).toBe(2);
    expect(addEntry(chosen, abalone, undefined, "Cheddar")).toHaveLength(2);
  });

  it("o acompanhamento vai na frente da nota da impressão", () => {
    const line = { ...lineFromEntry(index.get(301)!, undefined, "Pesto"), notes: "bem passado" };
    expect(splitBySector([line], cfg.sectors)[0].items[0]).toEqual({ qty: 1, name: "Abalone", notes: "Pesto · bem passado" });
  });
});

describe("acompanhamento em falta", () => {
  const items = {
    items: [
      { id: "abalone", name: "Abalone", type: "Snacks", sideDish: ["Pesto", "Cheddar"], sale: sale({ options: [{ id: "o0", label: "", code: 301, priceCents: 3800 }] }) },
      { id: "sushi", name: "Sushi go", type: "Snacks", sideDish: ["Doce de Leite"], sale: sale({ options: [{ id: "o0", label: "", code: 302, priceCents: 3800 }] }) },
      { id: "batata", name: "Batata", type: "Snacks", sale: sale({ options: [{ id: "o0", label: "", code: 303, priceCents: 2000 }] }) },
    ],
    combos: [],
  };
  const cfg: PedidosConfig = { sectors: ["Cozinha"], categorySectors: { Snacks: "Cozinha" }, codeRanges: {} };
  const sides = [
    { id: "p", name: "pesto", available: false, order: 0 },
    { id: "c", name: "Cheddar", available: true, order: 1 },
    { id: "d", name: "Doce de leite", available: false, order: 2 },
  ];
  const index = buildLaunchIndex(items, cfg, sides);
  const abalone = index.get(301) as LaunchItem;

  it("marca na escolha o que está em falta (sem diferenciar maiúsculas)", () => {
    expect(abalone.sides).toEqual(["Pesto", "Cheddar"]);
    expect(abalone.sidesOut).toEqual(["Pesto"]);
    expect(abalone.soldOut).toBe(false);
  });

  it("item com o único acompanhamento em falta fica em falta; item sem acompanhamento não", () => {
    expect((index.get(302) as LaunchItem).soldOut).toBe(true);
    expect((index.get(303) as LaunchItem).soldOut).toBe(false);
  });

  it("todos os acompanhamentos em falta: o item fica em falta", () => {
    const out = buildLaunchIndex(items, cfg, sides.map((x) => ({ ...x, available: false })));
    expect((out.get(301) as LaunchItem).soldOut).toBe(true);
  });

  it("a linha não vai com acompanhamento em falta nem com item em falta", () => {
    expect(lineProblem(addEntry([], abalone, undefined, "Pesto")[0], index)).toBe("Pesto em falta: escolha outro.");
    expect(lineProblem(addEntry([], abalone, undefined, "Cheddar")[0], index)).toBeNull();
    expect(lineProblem(addEntry([], index.get(302)!)[0], index)).toBe("Em falta agora.");
  });

  it("sem cadastro de acompanhamentos, nada fica em falta", () => {
    const plain = buildLaunchIndex(items, cfg);
    expect((plain.get(301) as LaunchItem).sidesOut).toEqual([]);
    expect((plain.get(302) as LaunchItem).soldOut).toBe(false);
  });
});

describe("cardápio para tocar (categorias)", () => {
  const index = buildLaunchIndex(catalog, config);
  const categories = [
    { name: "Porções", order: 2, subtypes: [] },
    { name: "Bebidas", order: 1, subtypes: [] },
  ];

  it("categorias na ordem do cardápio, itens agrupados com as variações, combos à parte", () => {
    const menu = buildLaunchMenu(catalog, index, categories);
    expect(menu.categories.map((c) => c.name)).toEqual(["Bebidas", "Porções"]);
    expect(menu.categories[0].groups.map((g) => g.name)).toEqual(["Caipirinha", "Chopp"]);
    expect(menu.categories[0].groups[1].options.map((o) => o.code)).toEqual([101, 102]);
    expect(menu.combos.map((c) => c.code)).toEqual([900]);
  });

  it("posição escolhida no Cardápio de vendas vale na categoria", () => {
    const ids = buildLaunchMenu(catalog, index, categories).categories[0].groups.map((g) => g.itemId);
    const menu = buildLaunchMenu(catalog, index, categories, { Bebidas: [...ids].reverse() });
    expect(menu.categories[0].groups.map((g) => g.name)).toEqual(["Chopp", "Caipirinha"]);
  });

  it("busca sem acento, por nome ou começo do código", () => {
    expect(matchesSearch("Caipirinha de limão", 110, "limao")).toBe(true);
    expect(matchesSearch("Caipirinha de limão", 110, "11")).toBe(true);
    expect(matchesSearch("Caipirinha de limão", 110, "chopp")).toBe(false);
    expect(matchesSearch("Caipirinha", 110, "")).toBe(true);
    // Número no nome: só o começo de um número, com 2 algarismos ou mais
    for (const t of ["310", "31", "310 ml", "310ml", "coca 310", "coca cola 310", "lata coca"]) expect(matchesSearch("Coca-Cola (Lata 310 ml)", 102, t)).toBe(true);
    for (const t of ["3", "10", "0", "coca 350"]) expect(matchesSearch("Coca-Cola (Lata 310 ml)", 205, t)).toBe(false);
    expect(matchesSearch("Coca-Cola 310ml", 102, "310 ml")).toBe(true);
  });
});

describe("acabou hoje no índice", () => {
  const index = buildLaunchIndex(catalog, config, [], [], new Set(["batata"]));
  it("o item fica em falta (não indisponível)", () => {
    const e = index.get(201);
    expect(e?.kind === "item" && e.soldOut).toBe(true);
    expect(e?.kind === "item" && e.offMenu).toBeFalsy();
  });
  it("o combo que só tinha ele numa parte fica em falta", () => {
    expect(index.get(900)?.soldOut).toBe(true);
  });
  it("sem a lista, nada muda", () => {
    const e = buildLaunchIndex(catalog, config).get(201);
    expect(e?.kind === "item" && e.soldOut).toBe(false);
  });
  it("o item sabe a categoria (observações rápidas)", () => {
    const e = index.get(101);
    expect(e?.kind === "item" && e.category).toBe("Bebidas");
  });
});

describe("nome do cliente na comanda (opcional)", () => {
  it("limpa espaços e corta em 40 letras", () => {
    expect(cleanCustomerName("  João   da  Silva ")).toBe("João da Silva");
    expect(cleanCustomerName("x".repeat(60))).toHaveLength(40);
    expect(cleanCustomerName(42)).toBe("");
    expect(cleanCustomerName(undefined)).toBe("");
  });
  it("comanda sem nome lê vazio; com nome, limpo", () => {
    expect(sanitizeComanda("a", { number: 1, table: 2 }).customerName).toBe("");
    expect(sanitizeComanda("a", { number: 1, table: 2, customerName: "  Ana  " }).customerName).toBe("Ana");
  });
});
