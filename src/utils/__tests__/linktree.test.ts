import { describe, expect, it } from "vitest";
import { linktreeOrder } from "../linktree";

const ids = (list: { id: string }[]) => list.map((l) => l.id);

describe("ordem do linktree", () => {
  it("sem destaque: ordem normal, sem os ocultos", () => {
    const links = [
      { id: "c", order: 2 },
      { id: "a", order: 0 },
      { id: "x", order: 1, isVisible: false },
      { id: "b", order: 1 },
    ];
    expect(ids(linktreeOrder(links))).toEqual(["a", "b", "c"]);
  });

  it("destacados primeiro, na ordem normal entre eles", () => {
    const links = [
      { id: "a", order: 0 },
      { id: "b", order: 1 },
      { id: "c", order: 2, isFeatured: true },
      { id: "d", order: 3 },
      { id: "e", order: 4, isFeatured: true },
    ];
    expect(ids(linktreeOrder(links))).toEqual(["c", "e", "a", "b", "d"]);
  });

  it("destacado oculto não aparece", () => {
    expect(ids(linktreeOrder([{ id: "a", order: 0 }, { id: "b", order: 1, isFeatured: true, isVisible: false }]))).toEqual(["a"]);
  });
});
