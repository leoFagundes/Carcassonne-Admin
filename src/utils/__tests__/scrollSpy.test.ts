import { describe, expect, it } from "vitest";
import { pickActive } from "../scrollSpy";

// Tela de 800 px: a linha de leitura fica em 200 px (25%) e desce até 760 px (95%) no fim da página
const items = [
  { id: "a", top: -300 },
  { id: "b", top: 120 },
  { id: "c", top: 260 },
  { id: "d", top: 520 },
];

describe("índice das configurações: item em destaque", () => {
  it("no meio da página: o último item que já passou da linha de leitura (25% do topo)", () => {
    expect(pickActive(items, 800, 5000, 10_000)).toBe("b");
  });

  it("no fim da página: a linha desce e marca o último item que aparece na tela", () => {
    expect(pickActive(items, 800, 0, 10_000)).toBe("d");
  });

  it("chegando ao fim: a linha vai descendo aos poucos", () => {
    // Falta meia tela: linha em 200 + (760 - 200) * 0,5 = 480
    expect(pickActive(items, 800, 400, 10_000)).toBe("c");
  });

  it("nada passou da linha ainda: o primeiro; sem itens: nenhum", () => {
    expect(pickActive([{ id: "x", top: 500 }, { id: "y", top: 900 }], 800, 5000, 10_000)).toBe("x");
    expect(pickActive([], 800, 0, 0)).toBeNull();
  });

  it("página curta (rola menos de uma tela): no topo a linha começa em 25%, e desce conforme rola", () => {
    const short = [
      { id: "x", top: 40 },
      { id: "y", top: 300 },
      { id: "z", top: 650 },
    ];
    expect(pickActive(short, 800, 300, 300)).toBe("x");
    expect(pickActive(short.map((i) => ({ ...i, top: i.top - 300 })), 800, 0, 300)).toBe("z");
  });

  it("página no topo: o primeiro item, mesmo com outros curtos acima da linha", () => {
    expect(pickActive([{ id: "x", top: 40 }, { id: "y", top: 120 }, { id: "z", top: 600 }], 800, 3000, 3000)).toBe("x");
  });

  it("página que não rola: o primeiro item", () => {
    expect(pickActive([{ id: "x", top: 40 }, { id: "y", top: 500 }], 800, 0, 0)).toBe("x");
  });
});
