import { describe, expect, it } from "vitest";
import {
  availableSides,
  cleanSideName,
  itemSoldOutBySides,
  itemsUsingSide,
  normalizeItemSides,
  removeSideFromList,
  renameSideInList,
  sanitizeSideDish,
  sideNameProblem,
  sortSides,
  unregisteredSides,
  type SideDish,
} from "./sideDishes";

const side = (name: string, available = true, order = 0, id = name.toLowerCase()): SideDish => ({ id, name, available, order });
const CAT = [side("Barbecue", true, 1), side("Mostarda e mel", false, 2), side("Alho", true, 0)];

describe("cadastro de acompanhamentos", () => {
  it("limpa o nome (espaços, tamanho)", () => {
    expect(cleanSideName("  molho   de  alho ")).toBe("molho de alho");
    expect(cleanSideName("x".repeat(80))).toHaveLength(40);
  });

  it("lê o documento com segurança", () => {
    expect(sanitizeSideDish("a", { name: " Barbecue ", available: false, order: 3 })).toEqual({ id: "a", name: "Barbecue", available: false, order: 3 });
    expect(sanitizeSideDish("b", null)).toEqual({ id: "b", name: "", available: true, order: 0 });
  });

  it("ordena pela ordem e depois pelo nome", () => {
    expect(sortSides(CAT).map((s) => s.name)).toEqual(["Alho", "Barbecue", "Mostarda e mel"]);
  });

  it("nome vazio ou repetido (sem diferenciar maiúsculas) não passa", () => {
    expect(sideNameProblem("  ", CAT)).toBe("Escreva o nome.");
    expect(sideNameProblem("barbecue", CAT)).toBe("Já existe: Barbecue.");
    expect(sideNameProblem("Barbecue", CAT, "barbecue")).toBeNull();
    expect(sideNameProblem("Cheddar", CAT)).toBeNull();
  });

  it("acha os nomes usados nos itens que não estão no cadastro, com quantos itens usam", () => {
    const items = [{ sideDish: ["Barbecue", "Cheddar"] }, { sideDish: ["cheddar ", "Pimenta"] }, { sideDish: undefined }];
    expect(unregisteredSides(items, CAT)).toEqual([
      { name: "Cheddar", count: 2 },
      { name: "Pimenta", count: 1 },
    ]);
  });

  it("conta os itens que usam um acompanhamento", () => {
    expect(itemsUsingSide([{ sideDish: ["barbecue"] }, { sideDish: ["Alho"] }, {}], "Barbecue")).toBe(1);
  });
});

describe("renomear e excluir nos itens", () => {
  it("renomeia sem duplicar", () => {
    expect(renameSideInList(["barbecue", "Alho"], "Barbecue", "Barbecue defumado")).toEqual(["Barbecue defumado", "Alho"]);
    expect(renameSideInList(["Barbecue", "Alho"], "Barbecue", "alho")).toEqual(["alho"]);
    expect(renameSideInList(["Alho"], "Barbecue", "X")).toBeNull();
  });

  it("exclui", () => {
    expect(removeSideFromList(["Barbecue", "Alho"], "barbecue")).toEqual(["Alho"]);
    expect(removeSideFromList(["Alho"], "Barbecue")).toBeNull();
  });

  it("ao salvar o item, usa a grafia do cadastro e diz quais são novos", () => {
    expect(normalizeItemSides(["barbecue", " Cheddar ", "cheddar", "ALHO"], CAT)).toEqual({ names: ["Barbecue", "Cheddar", "Alho"], fresh: ["Cheddar"] });
  });
});

describe("em falta", () => {
  it("lista só os disponíveis, mantendo os sem cadastro", () => {
    expect(availableSides(["Barbecue", "mostarda e mel", "Cheddar"], CAT)).toEqual(["Barbecue", "Cheddar"]);
  });

  it("item com todos os acompanhamentos em falta fica em falta", () => {
    expect(itemSoldOutBySides(["Mostarda e mel"], CAT)).toBe(true);
    expect(itemSoldOutBySides(["Mostarda e mel", "Barbecue"], CAT)).toBe(false);
    expect(itemSoldOutBySides([], CAT)).toBe(false);
    expect(itemSoldOutBySides(undefined, CAT)).toBe(false);
  });
});
