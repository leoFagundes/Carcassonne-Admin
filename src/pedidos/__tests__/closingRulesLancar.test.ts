import { describe, expect, it } from "vitest";
import { DEFAULT_CLOSING_RULES, MAX_QUICK_NOTES, quickNotesFor, sanitizeClosingRules } from "../closingRules";

describe("regras do Lançar (observações, vibração, papel da mesa)", () => {
  it("padrão: as 4 observações em Todos, vibração ligada, papel por comanda", () => {
    expect(DEFAULT_CLOSING_RULES.quickNotes).toEqual([
      { text: "sem gelo", categories: [] },
      { text: "sem cebola", categories: [] },
      { text: "para viagem", categories: [] },
      { text: "sem açúcar", categories: [] },
    ]);
    expect(DEFAULT_CLOSING_RULES.vibrate).toBe(true);
    expect(DEFAULT_CLOSING_RULES.tablePaper).toBe("comanda");
  });

  it("documento antigo (sem os campos) lê com o padrão", () => {
    const r = sanitizeClosingRules({ cancelNotice: true });
    expect(r.quickNotes).toEqual(DEFAULT_CLOSING_RULES.quickNotes);
    expect(r.vibrate).toBe(true);
    expect(r.tablePaper).toBe("comanda");
  });

  it("lê as observações, tirando vazias e repetidas, e corta no limite", () => {
    const r = sanitizeClosingRules({
      quickNotes: [
        { text: "  Sem gelo ", categories: ["Bebidas", "Bebidas", 3] },
        { text: "sem GELO", categories: [] },
        { text: "", categories: [] },
        { text: "x".repeat(50), categories: "no" },
        "lixo",
      ],
      vibrate: false,
      tablePaper: "mesa",
    });
    expect(r.quickNotes).toEqual([
      { text: "Sem gelo", categories: ["Bebidas"] },
      { text: "x".repeat(30), categories: [] },
    ]);
    expect(r.vibrate).toBe(false);
    expect(r.tablePaper).toBe("mesa");
    const many = sanitizeClosingRules({ quickNotes: Array.from({ length: 40 }, (_, i) => ({ text: `n${i}`, categories: [] })) });
    expect(many.quickNotes).toHaveLength(MAX_QUICK_NOTES);
  });

  it("lista vazia gravada fica vazia (o gerente tirou todas)", () => {
    expect(sanitizeClosingRules({ quickNotes: [] }).quickNotes).toEqual([]);
  });

  it("papel estranho vira por comanda", () => {
    expect(sanitizeClosingRules({ tablePaper: "x" }).tablePaper).toBe("comanda");
  });

  it("quickNotesFor: Todos + as da categoria, sem repetir", () => {
    const notes = [
      { text: "para viagem", categories: [] },
      { text: "sem gelo", categories: ["Bebidas"] },
      { text: "bem passado", categories: ["Lanches", "Porções"] },
    ];
    expect(quickNotesFor(notes, "Bebidas")).toEqual(["para viagem", "sem gelo"]);
    expect(quickNotesFor(notes, "Porções")).toEqual(["para viagem", "bem passado"]);
    expect(quickNotesFor(notes, null)).toEqual(["para viagem"]);
  });
});
