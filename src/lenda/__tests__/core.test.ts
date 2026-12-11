import { describe, expect, it } from "vitest";
import { cleanWallName, fragmentLines, hasAchievement, normalizeAnswer, sanitizeProgress, splitRich, wallNameFor } from "../core";

describe("lenda core", () => {
  it("fragmentLines: cada grupo separado por | vira uma linha; sem barra, uma linha só", () => {
    expect(fragmentLines("S4 L3 | S4 |  O3 S4 L1 ")).toEqual(["S4 L3", "S4", "O3 S4 L1"]);
    expect(fragmentLines("Um marcador de páginas, furado.")).toEqual(["Um marcador de páginas, furado."]);
    expect(fragmentLines("A | | B")).toEqual(["A", "B"]);
  });

  it("normalizeAnswer ignora maiúsculas, acentos e espaços extras", () => {
    expect(normalizeAnswer("  Klaus   Jürgen ")).toBe("KLAUS JURGEN");
    expect(normalizeAnswer("cité")).toBe("CITE");
    expect(normalizeAnswer("")).toBe("");
  });
  it("cleanWallName: 1 a 30 letras depois do trim", () => {
    expect(cleanWallName("  Ana  ")).toBe("Ana");
    expect(cleanWallName("   ")).toBeNull();
    expect(cleanWallName("x".repeat(31))).toBeNull();
    expect(cleanWallName("João 🏰")).toBe("João 🏰");
    expect(cleanWallName(42)).toBeNull();
  });
  it("wallNameFor: nome livre vence; senão admins unidos por &", () => {
    expect(wallNameFor("Turma do sábado", ["Ana"])).toBe("Turma do sábado");
    expect(wallNameFor(null, ["Ana", "Leo"])).toBe("Ana & Leo");
  });
  it("sanitizeProgress recusa lixo e limita o capítulo", () => {
    expect(sanitizeProgress(null)).toBeNull();
    expect(sanitizeProgress({ season: 2, chapter: 9, seals: ["x"], startedAt: 1 })?.chapter).toBe(6);
    expect(sanitizeProgress({ season: 2, chapter: 2, seals: ["ajuda", "zzz"], startedAt: 1 })?.seals).toEqual(["ajuda"]);
  });
  it("splitRich separa os trechos dourados", () => {
    expect(splitRich("mar[[K]]ada")).toEqual([{ text: "mar", gold: false }, { text: "K", gold: true }, { text: "ada", gold: false }]);
    expect(splitRich("sem marca")).toEqual([{ text: "sem marca", gold: false }]);
  });
  it("hasAchievement acha a conquista da muralha", () => {
    expect(hasAchievement([{ id: "muralha", at: 5 }])).toEqual({ id: "muralha", at: 5 });
    expect(hasAchievement(undefined)).toBeNull();
  });
});
