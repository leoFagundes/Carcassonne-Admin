import { describe, expect, it } from "vitest";
import { byItemOrder, moveInOrder, sanitizeItemOrder } from "../itemOrder";

describe("itemOrder", () => {
  it("limpa a lista salva", () => {
    expect(sanitizeItemOrder({ " Pizzas ": ["a", "b", "a", 3, ""], Vazia: [], Ruim: "x" })).toEqual({ Pizzas: ["a", "b"] });
    expect(sanitizeItemOrder(null)).toEqual({});
    expect(sanitizeItemOrder(["a"])).toEqual({});
  });

  it("posicionados primeiro, na ordem salva; os outros pelo critério de sempre", () => {
    const items = ["d", "c", "b", "a"].map((id) => ({ id }));
    const sorted = [...items].sort(byItemOrder(["c", "a"], (x) => x.id, (x, y) => x.id.localeCompare(y.id)));
    expect(sorted.map((x) => x.id)).toEqual(["c", "a", "b", "d"]);
  });

  it("sobe e desce trocando com o vizinho; na ponta não mexe", () => {
    expect(moveInOrder(["a", "b", "c"], "b", -1)).toEqual(["b", "a", "c"]);
    expect(moveInOrder(["a", "b", "c"], "b", 1)).toEqual(["a", "c", "b"]);
    expect(moveInOrder(["a", "b", "c"], "a", -1)).toBeNull();
    expect(moveInOrder(["a", "b", "c"], "c", 1)).toBeNull();
    expect(moveInOrder(["a"], "x", 1)).toBeNull();
  });
});
