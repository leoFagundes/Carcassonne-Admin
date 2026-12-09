import { describe, expect, it } from "vitest";
import { fadeEdges } from "./scrollFade";

describe("fadeEdges", () => {
  it("sem nada para rolar: nenhum degradê", () => {
    expect(fadeEdges(0, 390, 390)).toEqual({ left: false, right: false });
  });

  it("no começo de uma fileira comprida: degradê só à direita", () => {
    expect(fadeEdges(0, 390, 800)).toEqual({ left: false, right: true });
  });

  it("no meio: degradê dos dois lados", () => {
    expect(fadeEdges(200, 390, 800)).toEqual({ left: true, right: true });
  });

  it("no fim (com arredondamento de meio pixel): degradê só à esquerda", () => {
    expect(fadeEdges(409.5, 390, 800)).toEqual({ left: true, right: false });
  });
});
