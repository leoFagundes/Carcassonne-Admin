import { describe, expect, it } from "vitest";
import { groupChoices, setChoices, type PickableOption } from "../comboChoices";

const opt = (itemId: string, optionId: string, item: string, label: string, category: string): PickableOption => ({
  itemId,
  optionId,
  item,
  label,
  category,
  name: label ? `${item} (${label})` : item,
  code: null,
});
const OPTIONS = [
  opt("calabresa", "b", "Calabresa", "Broto", "Pizzas"),
  opt("calabresa", "g", "Calabresa", "Grande", "Pizzas"),
  opt("toscana", "b", "Toscana", "Broto", "Pizzas"),
  opt("toscana", "g", "Toscana", "Grande", "Pizzas"),
  opt("refri", "coca", "Refrigerante Lata", "Coca", "Bebidas"),
  opt("refri", "soda", "Refrigerante Lata", "Soda", "Bebidas"),
  opt("refri", "guarana", "Refrigerante Lata", "Guaraná", "Bebidas"),
  opt("uva", "u", "Suco de Uva", "", "Bebidas"),
];
const pick = (...keys: string[]) => keys.map((k) => ({ itemId: k.split(":")[0], optionId: k.split(":")[1] }));

describe("groupChoices", () => {
  it("opção igual em todos da categoria vai para o título", () => {
    const { groups } = groupChoices(pick("toscana:b", "calabresa:b"), OPTIONS);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ category: "Pizzas", common: "Broto" });
    expect(groups[0].items.map((i) => [i.name, i.detail])).toEqual([["Calabresa", ""], ["Toscana", ""]]);
  });
  it("opções diferentes ficam em cada item", () => {
    const { groups } = groupChoices(pick("calabresa:b", "toscana:g"), OPTIONS);
    expect(groups[0].common).toBe("");
    expect(groups[0].items.map((i) => i.detail)).toEqual(["Broto", "Grande"]);
  });
  it("um item só não vira título", () => {
    expect(groupChoices(pick("calabresa:b"), OPTIONS).groups[0]).toMatchObject({ common: "", items: [{ detail: "Broto" }] });
  });
  it("item com várias opções vira uma etiqueta só", () => {
    const all = groupChoices(pick("refri:coca", "refri:soda", "refri:guarana", "uva:u"), OPTIONS).groups[0];
    expect(all.items.map((i) => [i.name, i.detail])).toEqual([["Refrigerante Lata", "todas as 3 opções"], ["Suco de Uva", ""]]);
    const some = groupChoices(pick("refri:coca", "refri:soda"), OPTIONS).groups[0].items[0];
    expect(some).toMatchObject({ detail: "2 de 3 opções", labels: ["Coca", "Soda"] });
  });
  it("marcado que não existe mais fica separado", () => {
    const r = groupChoices(pick("sumiu:x", "uva:u"), OPTIONS);
    expect(r.missing).toEqual(pick("sumiu:x"));
    expect(r.groups).toHaveLength(1);
  });
});

describe("setChoices", () => {
  it("marca sem repetir, respeita o limite e desmarca", () => {
    const one = pick("uva:u");
    expect(setChoices(one, OPTIONS.slice(6), true, 80)).toEqual(pick("uva:u", "refri:guarana"));
    expect(setChoices(one, OPTIONS, true, 3)).toHaveLength(3);
    expect(setChoices(pick("uva:u", "refri:coca"), pick("refri:coca"), false, 80)).toEqual(one);
  });
});
