import { describe, expect, it } from "vitest";
import { favoriteEntries, favoriteKey, MAX_FAVORITES, sanitizeFavorites, toggleFavorite } from "../favorites";
import { DEFAULT_CLOSING_RULES, sanitizeClosingRules } from "../closingRules";
import { tableChoice, type LaunchCombo, type LaunchItem, type LaunchMenu } from "../orders";

const item = (code: number, refId: string, optionId: string, name: string): LaunchItem => ({
  kind: "item",
  code,
  refId,
  optionId,
  name,
  priceCents: 1000,
  sector: "bar",
  addons: [],
  sides: [],
  sidesOut: [],
  soldOut: false,
});
const combo = (code: number, refId: string, name: string): LaunchCombo => ({ kind: "combo", code, refId, name, priceCents: 5000, slots: [] });

const chopp300 = item(101, "chopp", "300", "Chopp (300ml)");
const chopp500 = item(102, "chopp", "500", "Chopp (500ml)");
const coca = item(201, "coca", "lata", "Coca-Cola");
const calabresa = item(301, "calabresa", "g", "Calabresa (Grande)");
const comboCasal = combo(900, "casal", "Combo Casal");
const menu: LaunchMenu = {
  categories: [
    { name: "Cervejas", groups: [{ itemId: "chopp", name: "Chopp", subtype: "", options: [chopp300, chopp500] }] },
    { name: "Bebidas", groups: [{ itemId: "coca", name: "Coca-Cola", subtype: "", options: [coca] }] },
    { name: "Pizzas", groups: [{ itemId: "calabresa", name: "Calabresa", subtype: "", options: [calabresa] }] },
  ],
  combos: [comboCasal],
};

describe("favoritos do Lançar", () => {
  it("a chave é o item e o tamanho (não o código, que pode mudar); combo pelo id", () => {
    expect(favoriteKey(chopp300)).toBe("i:chopp:300");
    expect(favoriteKey(comboCasal)).toBe("c:casal");
    expect(favoriteKey({ ...chopp300, code: 999 })).toBe("i:chopp:300");
  });

  it("lê do banco só textos válidos, sem repetir, até o limite", () => {
    const many = Array.from({ length: MAX_FAVORITES + 5 }, (_, i) => `i:x${i}:a`);
    expect(sanitizeFavorites(["i:a:b", "i:a:b", 3, "", "lixo", "c:casal", null])).toEqual(["i:a:b", "c:casal"]);
    expect(sanitizeFavorites(many)).toHaveLength(MAX_FAVORITES);
    expect(sanitizeFavorites(undefined)).toEqual([]);
    expect(sanitizeFavorites("i:a:b")).toEqual([]);
  });

  it("tocar na estrela põe no fim ou tira; cheio não põe mais", () => {
    expect(toggleFavorite(["i:a:b"], "c:casal")).toEqual(["i:a:b", "c:casal"]);
    expect(toggleFavorite(["i:a:b", "c:casal"], "i:a:b")).toEqual(["c:casal"]);
    const full = Array.from({ length: MAX_FAVORITES }, (_, i) => `i:x${i}:a`);
    expect(toggleFavorite(full, "c:casal")).toBe(full);
    expect(toggleFavorite(full, "i:x0:a")).toHaveLength(MAX_FAVORITES - 1);
  });

  it("monta a categoria na ordem do cardápio, cada tamanho com o nome completo", () => {
    const list = favoriteEntries(menu, ["c:casal", "i:calabresa:g", "i:chopp:500"]);
    expect(list.groups.map((g) => g.name)).toEqual(["Chopp (500ml)", "Calabresa (Grande)"]);
    expect(list.groups[0].options).toEqual([chopp500]);
    expect(list.combos).toEqual([comboCasal]);
  });

  it("item que saiu do cardápio some da categoria; nenhum = categoria vazia", () => {
    expect(favoriteEntries(menu, ["i:sumiu:a", "c:velho"])).toEqual({ groups: [], combos: [] });
    expect(favoriteEntries(menu, [])).toEqual({ groups: [], combos: [] });
  });

  it("regra do gerente: favoritos ligados por padrão (documento antigo também)", () => {
    expect(DEFAULT_CLOSING_RULES.favorites).toBe(true);
    expect(sanitizeClosingRules({}).favorites).toBe(true);
    expect(sanitizeClosingRules({ favorites: false }).favorites).toBe(false);
  });
});

describe("troca de mesa no Lançar", () => {
  it("comanda aberta numa mesa e outra digitada: pergunta (de → para)", () => {
    expect(tableChoice({ table: 1 }, 2)).toEqual({ from: 1, to: 2 });
  });

  it("mesma mesa, sem mesa digitada ou comanda nova: não pergunta", () => {
    expect(tableChoice({ table: 1 }, 1)).toBeNull();
    expect(tableChoice({ table: 1 }, null)).toBeNull();
    expect(tableChoice(null, 5)).toBeNull();
  });
});
