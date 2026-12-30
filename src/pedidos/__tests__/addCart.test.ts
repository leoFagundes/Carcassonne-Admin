import { describe, expect, it } from "vitest";
import { addToCart, cartTotal, menuCategories, parseAddTerm, searchMenu, setCartQty, type CartLine } from "../addCart";

const menu = [
  { code: 600, name: "Suco de Limão" },
  { code: 12, name: "Heineken 600ml" },
  { code: 104, name: "Chopp Pilsen" },
  { code: 10, name: "Pilsen Lager" },
];
const codes = (t: string) => searchMenu(menu, t).map((m) => m.code);
let n = 0;
const key = () => `k${++n}`;
const line = (over: Partial<CartLine> = {}) => ({ comandaId: "a", code: 104, name: "Chopp Pilsen", detail: "", qty: 1, unitCents: 1500, byName: "B", ...over });

describe("pôr na conta", () => {
  it("quantidade antes do item", () => {
    expect(parseAddTerm("3x chopp")).toEqual({ qty: 3, term: "chopp" });
    expect(parseAddTerm("2*104")).toEqual({ qty: 2, term: "104" });
    expect(parseAddTerm("104")).toEqual({ qty: 1, term: "104" });
    expect(parseAddTerm("0x chopp")).toEqual({ qty: 1, term: "0x chopp" });
  });
  it("busca: palavras em qualquer ordem, sem acento; número acha código e nome", () => {
    expect(codes("pilsen chopp")).toEqual([104]);
    expect(codes("limao")).toEqual([600]);
    expect(codes("heineken 600")).toEqual([12]);
    expect(codes("600")).toEqual([600, 12]);
    expect(codes("10")).toEqual([10, 104]);
    expect(codes("pilsen")).toEqual([10, 104]);
    expect(codes("nada")).toEqual([]);
    expect(codes("")).toHaveLength(4);
  });
  it("categorias na ordem dos códigos", () => expect(menuCategories(menu, { 104: "Chopp", 10: "Cervejas", 12: "Cervejas", 600: "Sucos" })).toEqual(["Cervejas", "Chopp", "Sucos"]));
  it("o mesmo item soma; outra comanda ou com detalhe fica à parte", () => {
    let c = addToCart([], line(), key);
    c = addToCart(c, line({ qty: 2 }), key);
    expect(c.map((l) => l.qty)).toEqual([3]);
    c = addToCart(c, line({ comandaId: "b" }), key);
    expect(c).toHaveLength(2);
    c = c.map((l, i) => (i === 0 ? { ...l, detail: "sem gelo" } : l));
    expect(addToCart(c, line(), key)).toHaveLength(3);
    expect(cartTotal(c)).toBe(6000);
  });
  it("quantidade: até 99; zero tira", () => {
    const c = addToCart([], line({ qty: 98 }), key);
    expect(addToCart(c, line({ qty: 5 }), key)[0].qty).toBe(99);
    expect(setCartQty(c, c[0].key, 0)).toEqual([]);
    expect(setCartQty(c, c[0].key, 4)[0].qty).toBe(4);
  });
});
