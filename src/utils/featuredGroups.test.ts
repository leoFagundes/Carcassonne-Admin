import { describe, expect, it } from "vitest";
import { featuredGroups } from "./featuredGroups";

const game = (name: string, featured = false) => ({ name, featured });

describe("featuredGroups", () => {
  it("separa destaques do resto, mantendo a ordem", () => {
    const list = [game("A", true), game("B", true), game("C"), game("D")];
    expect(featuredGroups(list, false)).toEqual({ featured: [list[0], list[1]], rest: [list[2], list[3]] });
  });

  it("buscando ou filtrando: lista única (null)", () => {
    expect(featuredGroups([game("A", true), game("C")], true)).toBeNull();
  });

  it("sem destaque, ou só destaques: lista única (null)", () => {
    expect(featuredGroups([game("C"), game("D")], false)).toBeNull();
    expect(featuredGroups([game("A", true)], false)).toBeNull();
  });
});
