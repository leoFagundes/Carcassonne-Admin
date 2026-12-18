import { describe, expect, it } from "vitest";
import { NO_PRINT, type PedidosConfig } from "../config";
import type { PrintStatus } from "../printStatus";
import { sectorCards, sectorExceptions, sectorWarnings } from "../sectorsOverview";

const config: PedidosConfig = {
  sectors: ["Bar", "Cozinha", "Chapa"],
  categorySectors: { Bebidas: "Bar", Pizzas: "Cozinha", Snacks: "Cozinha", Refris: NO_PRINT },
  codeRanges: {},
};
const categories = ["Bebidas", "Refris", "Snacks", "Pizzas", "Sobremesas"];
const it_ = (id: string, type: string, sector: string | null = null, active = true) => ({ id, name: id, type, sale: { active, sector } });
const items = [
  it_("Chopp", "Bebidas"),
  it_("Caipirinha", "Bebidas"),
  it_("Batata", "Snacks", "Bar"),
  it_("Calabresa", "Pizzas"),
  it_("Toscana", "Pizzas", null, false),
  it_("Coca", "Refris"),
  it_("Água", "Bebidas", NO_PRINT),
  it_("Pudim", "Sobremesas"),
  it_("Brownie", "Sobremesas", "Forno"),
  { id: "Sem venda", name: "Sem venda", type: "Pizzas", sale: null },
];
const status = (online: boolean, states: Record<string, "ok" | "problema" | "pausado" | "sem">): PrintStatus => ({
  tone: "ok",
  label: "",
  online,
  sectors: Object.entries(states).map(([sector, state]) => ({ sector, state, ...(state === "ok" ? { printer: "Epson", computer: "PC do balcão" } : {}) })),
});

describe("Setores: cartão de cada setor", () => {
  it("categorias do setor e itens que saem nele (só os que estão nos pedidos; setor próprio conta onde sai)", () => {
    const { cards, noPrint } = sectorCards(config, categories, items, status(true, { Bar: "ok", Cozinha: "ok", Chapa: "sem" }));
    expect(cards.map((c) => [c.sector, c.categories, c.items, c.own])).toEqual([
      ["Bar", ["Bebidas"], 3, 1],
      ["Cozinha", ["Snacks", "Pizzas"], 1, 0],
      ["Chapa", [], 0, 0],
    ]);
    expect(cards[0].status).toMatchObject({ state: "ok", printer: "Epson", computer: "PC do balcão" });
    expect(noPrint).toEqual({ categories: ["Refris"], items: 2 });
  });

  it("sem saber das impressoras (sem acesso ou carregando): status vazio", () => {
    expect(sectorCards(config, categories, items, null).cards[0].status).toBeNull();
  });
});

describe("Setores: exceções à categoria", () => {
  it("itens com setor próprio diferente do da categoria, inclusive não imprimir e setor que sumiu", () => {
    expect(sectorExceptions(config, categories, items)).toEqual([
      { id: "Água", name: "Água", category: "Bebidas", categorySector: "Bar", own: NO_PRINT, missing: false },
      { id: "Batata", name: "Batata", category: "Snacks", categorySector: "Cozinha", own: "Bar", missing: false },
      { id: "Brownie", name: "Brownie", category: "Sobremesas", categorySector: null, own: "Forno", missing: true },
    ]);
  });

  it("setor próprio igual ao da categoria não é exceção", () => {
    expect(sectorExceptions(config, categories, [it_("Chopp", "Bebidas", "bar")])).toEqual([]);
  });
});

describe("Setores: avisos", () => {
  it("categoria sem setor, setor vazio, setor sem impressora e setor que sumiu", () => {
    const w = sectorWarnings(config, categories, items, status(true, { Bar: "ok", Cozinha: "sem", Chapa: "sem" }));
    expect(w.map((x) => x.kind)).toEqual(["categoria-sem-setor", "setor-apagado", "sem-impressora", "setor-vazio"]);
    expect(w[0].text).toBe("Sobremesas está sem setor: os itens dela só aparecem no Lançar com setor próprio.");
    expect(w[1].text).toBe("1 item com um setor que não existe mais (veja a categoria em Setor de cada categoria).");
    expect(w[2].text).toBe("Nenhuma impressora atende Cozinha: os pedidos desse setor ficam esperando na fila.");
    expect(w[3].text).toBe("Chapa não recebe nenhum item.");
  });

  it("programa desligado: um aviso só, sem acusar cada setor", () => {
    const w = sectorWarnings(config, categories, items, status(false, { Bar: "sem", Cozinha: "sem", Chapa: "sem" }));
    expect(w.filter((x) => x.kind === "sem-impressora")).toEqual([]);
    expect(w.find((x) => x.kind === "programa-desligado")?.text).toBe("O programa de impressão está desligado: não dá para conferir as impressoras agora.");
  });

  it("várias categorias sem setor no plural; tudo certo = nenhum aviso", () => {
    const loose = { ...config, categorySectors: {} };
    expect(sectorWarnings(loose, ["Bebidas", "Pizzas"], [it_("Chopp", "Bebidas"), it_("Calabresa", "Pizzas")], null)[0].text).toBe(
      "Bebidas e Pizzas estão sem setor: os itens delas só aparecem no Lançar com setor próprio.",
    );
    const fine = { ...config, sectors: ["Bar"], categorySectors: { Bebidas: "Bar" } };
    expect(sectorWarnings(fine, ["Bebidas"], [it_("Chopp", "Bebidas")], status(true, { Bar: "ok" }))).toEqual([]);
  });
});
