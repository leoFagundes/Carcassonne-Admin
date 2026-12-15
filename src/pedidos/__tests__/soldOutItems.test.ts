import { describe, expect, it } from "vitest";
import { activeSoldOut, MAX_SOLD_OUT, sanitizeSoldOut, toggleSoldOut } from "../soldOutItems";

// Sábado 2026-12-12 22:00 em Brasília; domingo 03:00 ainda é sábado de trabalho; domingo 20:00 já é domingo
const SAT_22 = Date.parse("2026-12-13T01:00:00Z");
const SUN_03 = Date.parse("2026-12-13T06:00:00Z");
const SUN_20 = Date.parse("2026-12-13T23:00:00Z");

describe("acabou hoje (itens em falta)", () => {
  it("lê o documento conferindo cada peça", () => {
    expect(sanitizeSoldOut(undefined)).toEqual({ day: "", items: [] });
    expect(sanitizeSoldOut({ day: "2026-12-12", items: ["a", "a", 3, "", "b"] })).toEqual({ day: "2026-12-12", items: ["a", "b"] });
    expect(sanitizeSoldOut({ day: "ontem", items: ["a"] })).toEqual({ day: "", items: ["a"] });
    expect(sanitizeSoldOut({ day: "2026-12-12", items: Array.from({ length: 300 }, (_, i) => `i${i}`) }).items).toHaveLength(MAX_SOLD_OUT);
  });

  it("vale só no dia de trabalho em que foi marcado (vira às 6h)", () => {
    const doc = { day: "2026-12-12", items: ["chopp"] };
    expect([...activeSoldOut(doc, SAT_22)]).toEqual(["chopp"]);
    expect([...activeSoldOut(doc, SUN_03)]).toEqual(["chopp"]);
    expect([...activeSoldOut(doc, SUN_20)]).toEqual([]);
  });

  it("marcar e desmarcar no mesmo dia", () => {
    const on = toggleSoldOut({ day: "", items: [] }, "chopp", SAT_22);
    expect(on).toEqual({ day: "2026-12-12", items: ["chopp"] });
    expect(toggleSoldOut(on, "batata", SAT_22)).toEqual({ day: "2026-12-12", items: ["chopp", "batata"] });
    expect(toggleSoldOut(on, "chopp", SAT_22)).toEqual({ day: "2026-12-12", items: [] });
  });

  it("marcar num dia novo esquece os de ontem", () => {
    expect(toggleSoldOut({ day: "2026-12-12", items: ["chopp"] }, "batata", SUN_20)).toEqual({ day: "2026-12-13", items: ["batata"] });
    // Um de ontem já não vale: tocar nele hoje marca de novo
    expect(toggleSoldOut({ day: "2026-12-12", items: ["chopp"] }, "chopp", SUN_20)).toEqual({ day: "2026-12-13", items: ["chopp"] });
  });
});
