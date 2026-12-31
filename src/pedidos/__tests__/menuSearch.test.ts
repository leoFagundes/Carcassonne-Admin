import { describe, expect, it } from "vitest";
import { buildInfoIndex } from "../itemDetail";
import { searchMenu } from "../menuSearch";
import type { LaunchCombo, LaunchItem, LaunchMenu } from "../orders";

const item = (code: number, refId: string, name: string): LaunchItem => ({ kind: "item", code, refId, optionId: "u", name, priceCents: 1000, sector: "Bar", addons: [], sides: [], sidesOut: [], soldOut: false });
const group = (id: string, name: string, options: LaunchItem[]) => ({ itemId: id, name, subtype: "", options });
const menu = {
  categories: [
    { name: "Comidas", groups: [group("pizza", "Pizza", [item(1, "pizza", "Pizza (Broto)"), item(2, "pizza", "Pizza (Grande)")]), group("pao", "Pão de alho", [item(3, "pao", "Pão de alho")]), group("rolha", "Rolha", [item(4, "extra:rolha", "Rolha")])] },
    { name: "Bebidas", groups: [group("suco", "Suco de limão", [item(110, "suco", "Suco de limão")])] },
  ],
  combos: [{ kind: "combo", code: 90, refId: "k", name: "Combo Alho", priceCents: 1, slots: [] } as LaunchCombo],
} as unknown as LaunchMenu;
const info = buildInfoIndex({
  items: [
    { id: "pizza", type: "Comidas", observation: ["Massa fina", "Contém glúten e ALHO"] },
    { id: "pao", type: "Comidas", observation: ["Vai com alho assado"] },
    { id: "suco", type: "Bebidas", observation: ["110 ml de fruta", "Sem açúcar"] },
  ],
  combos: [],
  categories: [],
});
const names = (term: string, i: typeof info | undefined = info) => {
  const r = searchMenu(menu, term, i);
  return [r.groups.map((g) => g.name), r.groupsByText.map((x) => [x.group.name, x.text]), r.combos.map((c) => c.name)];
};

describe("searchMenu", () => {
  it("acha pelo nome e, à parte, pela observação (sem repetir o item)", () => {
    expect(names("alho")).toEqual([["Pão de alho"], [["Pizza", "Contém glúten e ALHO"]], ["Combo Alho"]]);
  });
  it("sem acento, e com todos os tamanhos do item", () => {
    expect(names("gluten")[1]).toEqual([["Pizza", "Contém glúten e ALHO"]]);
    expect(searchMenu(menu, "gluten", info).groupsByText[0].group.options).toHaveLength(2);
  });
  it("número: primeiro o código, depois o nome e a observação", () => {
    const coca = { name: "Latas", groups: [group("coca", "Coca-Cola", [item(7, "coca", "Coca-Cola (Lata 110 ml)")]), group("agua", "Água", [item(8, "agua", "Água")])] };
    const more = { ...menu, categories: [coca, ...menu.categories] } as LaunchMenu;
    const notes = buildInfoIndex({ items: [{ id: "agua", type: "Latas", observation: ["Garrafa de 110ml"] }], combos: [], categories: [] });
    const r = searchMenu(more, "110", notes);
    expect(r.groups.map((g) => g.name)).toEqual(["Suco de limão", "Coca-Cola"]);
    expect(r.groupsByText.map((x) => x.group.name)).toEqual(["Água"]);
  });
  it("com uma ou duas letras, a observação fica de fora", () => {
    expect(names("se")[1]).toEqual([]);
    expect(names("sem")[1]).toEqual([["Suco de limão", "Sem açúcar"]]);
  });
  it("acha pela descrição, do item e do combo, e mostra o trecho", () => {
    const i = buildInfoIndex({
      items: [
        { id: "pao", type: "Comidas", description: "Enroladinhos da nossa massa recheados com queijo, açúcar e\ncanela", observation: ["Não faz parte da cortesia para aniversariante."] },
        { id: "suco", type: "Bebidas", description: "Fruta batida na hora" },
      ],
      combos: [{ id: "k", description: "Serve quatro pessoas" }],
      categories: [],
    });
    expect(searchMenu(menu, "enrola", i).groupsByText.map((x) => [x.group.name, x.text])).toEqual([["Pão de alho", "Enroladinhos da nossa massa recheados com queijo, açúcar e canela"]]);
    expect(searchMenu(menu, "canela", i).groupsByText[0].text).toMatch(/^….*açúcar e canela$/);
    expect(searchMenu(menu, "cortesia", i).groupsByText[0].text).toContain("cortesia");
    // Uma palavra no nome e outra na descrição
    expect(searchMenu(menu, "pão canela", i).groupsByText[0].text).toContain("canela");
    expect(searchMenu(menu, "quatro", i).combosByText.map((x) => x.combo.name)).toEqual(["Combo Alho"]);
  });
  it("sem as informações do cardápio, vale só o nome", () => {
    expect(searchMenu(menu, "gluten")).toEqual({ groups: [], combos: [], groupsByText: [], combosByText: [] });
  });
});
