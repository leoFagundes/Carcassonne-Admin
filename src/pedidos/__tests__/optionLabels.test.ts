import { describe, expect, it } from "vitest";
import { optionLabelCounts, renameOptionLabels, shortOptionLabel, type MenuSale } from "../catalog";

const sale = (...labels: string[]): MenuSale => ({
  active: true,
  sector: null,
  options: labels.map((label, i) => ({ id: `o${i}`, label, code: 10 + i, priceCents: 100, ...(i === 1 ? { half: true as const } : {}) })),
  addons: [],
});

describe("nomes das opções em massa", () => {
  const items = [
    { id: "a", sale: sale("Broto (4 pedaços)", "Grande (8 pedaços)") },
    { id: "b", sale: sale("Broto (4 pedaços)", "Grande (8 pedaços)") },
    { id: "c", sale: sale("500 ml") },
    { id: "d", sale: sale("") },
    { id: "e", sale: null },
  ];
  it("conta cada nome (sem o vazio), do mais usado para o menos", () => {
    expect(optionLabelCounts(items)).toEqual([
      { label: "Broto (4 pedaços)", count: 2 },
      { label: "Grande (8 pedaços)", count: 2 },
      { label: "500 ml", count: 1 },
    ]);
  });
  it("sugere o nome sem o que está entre parênteses", () => {
    expect(shortOptionLabel("Broto (4 pedaços)")).toBe("Broto");
    expect(shortOptionLabel("Grande(8 pedaços)")).toBe("Grande");
    expect(shortOptionLabel("Dose (50 ml) dupla")).toBe("Dose dupla");
    expect(shortOptionLabel("500 ml")).toBe("500 ml");
    expect(shortOptionLabel("(só parênteses)")).toBe("(só parênteses)");
  });
  it("troca em todos os itens e devolve só os que mudaram (o resto da opção fica)", () => {
    const out = renameOptionLabels(items, { "Broto (4 pedaços)": "Broto", "Grande (8 pedaços)": " Grande ", "500 ml": "500 ml", "Inexistente": "x" });
    expect(Object.keys(out)).toEqual(["a", "b"]);
    expect(out.a.options).toEqual([
      { id: "o0", label: "Broto", code: 10, priceCents: 100 },
      { id: "o1", label: "Grande", code: 11, priceCents: 100, half: true },
    ]);
  });
  it("nome novo vazio não troca; corta em 40 letras", () => {
    expect(renameOptionLabels(items, { "500 ml": "  " })).toEqual({});
    expect(renameOptionLabels(items, { "500 ml": "x".repeat(50) }).c.options[0].label).toHaveLength(40);
  });
});
