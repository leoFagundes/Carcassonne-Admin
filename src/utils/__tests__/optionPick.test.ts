import { describe, expect, it } from "vitest";
import { filterOptions, matchOption } from "../optionPick";

describe("escolha só da lista", () => {
  const opts = ["Barbecue", "Mostarda e mel", "Maionese verde"];

  it("acha a opção igual (sem ligar para maiúsculas e espaços) e devolve a grafia da lista", () => {
    expect(matchOption(opts, "  barbecue ")).toBe("Barbecue");
    expect(matchOption(opts, "mostarda  e mel")).toBe("Mostarda e mel");
    expect(matchOption(opts, "barbe")).toBeNull();
    expect(matchOption(opts, "")).toBeNull();
  });

  it("filtra pelo texto e esconde as já escolhidas", () => {
    expect(filterOptions(opts, "ma", [])).toEqual(["Maionese verde"]);
    expect(filterOptions(opts, "", ["barbecue"])).toEqual(["Mostarda e mel", "Maionese verde"]);
    expect(filterOptions(opts, "e", ["Barbecue", "Mostarda e mel"])).toEqual(["Maionese verde"]);
  });
});

describe("ordem das opções", () => {
  it("a igual vem primeiro, depois as que começam com o texto", () => {
    expect(filterOptions(["Mostarda e mel", "Melado", "Mel"], "mel", [])).toEqual(["Mel", "Melado", "Mostarda e mel"]);
  });
});
