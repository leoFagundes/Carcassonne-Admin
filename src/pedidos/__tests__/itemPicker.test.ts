import { describe, expect, it } from "vitest";
import { filterPickItems, pickItemsFrom } from "../itemPicker";

const catalog = [
  { name: "Heineken", type: "Bebidas", sale: { active: true, options: [{ id: "a", label: "", code: 201, priceCents: 1500 }, { id: "b", label: "Long neck", code: 22, priceCents: 1200 }] } },
  { name: "Pizza Calabresa", type: "Pizzas", sale: { active: false, options: [{ id: "x", label: "Broto", code: 101, priceCents: 3000 }] } },
  { name: "Sem venda", type: "Pizzas", sale: null },
  { name: "Sem código", type: "Pizzas", sale: { active: true, options: [{ id: "y", label: "", code: null, priceCents: 100 }] } },
];

describe("pickItemsFrom", () => {
  it("lista cada opção com código, em ordem de código, com a categoria", () => {
    const list = pickItemsFrom(catalog as never);
    expect(list.map((i) => i.code)).toEqual([22, 101, 201]);
    expect(list[0]).toEqual({ code: 22, name: "Heineken (Long neck)", category: "Bebidas" });
  });
});

describe("filterPickItems", () => {
  const list = pickItemsFrom(catalog as never);
  it("sem busca e sem categoria devolve tudo", () => {
    expect(filterPickItems(list, "", "")).toHaveLength(3);
  });
  it("busca pelo nome sem acento e sem maiúscula", () => {
    expect(filterPickItems(list, "calabr", "").map((i) => i.code)).toEqual([101]);
  });
  it("número: o código exato vem primeiro, depois os que começam com ele", () => {
    const more = [...list, { code: 2, name: "Água", category: "Bebidas" }];
    expect(filterPickItems(more, "2", "").map((i) => i.code)).toEqual([2, 22, 201]);
    const lata = [{ code: 7, name: "Coca (Lata 220 ml)", category: "Bebidas" }, ...more];
    expect(filterPickItems(lata, "22", "").map((i) => i.code)).toEqual([22, 7]);
  });
  it("filtra pela categoria (junto com a busca)", () => {
    expect(filterPickItems(list, "", "Pizzas").map((i) => i.code)).toEqual([101]);
    expect(filterPickItems(list, "heine", "Pizzas")).toEqual([]);
  });
  it("limita a quantidade", () => {
    expect(filterPickItems(list, "", "", 2)).toHaveLength(2);
  });
});
