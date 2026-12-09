import { describe, expect, it } from "vitest";
import { CALC_KEEP_MS, parseCalcSaved, type CalcSaved } from "../calcStore";

const NOW = 1_800_000_000_000;
const base: CalcSaved = {
  v: 1,
  savedAt: NOW - 1000,
  seed: "1001,1002",
  source: "comandas",
  ids: ["a", "vazia:1021"],
  valueText: "",
  serviceOn: false,
  mode: "comanda",
  people: 3,
  owners: { "l1:1": [0, 2] },
  moves: { "l1:1": { b: 1 } },
  contributions: [{ id: "c1", label: "Fulano", cents: 3000, from: "Comanda 1002" }],
  payments: [{ id: "p1", kind: "dinheiro", amountCents: 5000, receivedCents: 10000, person: "Pessoa 1" }],
};

describe("parseCalcSaved", () => {
  it("devolve o que foi guardado há pouco", () => {
    expect(parseCalcSaved(JSON.stringify(base), NOW)).toEqual(base);
  });

  it("guardado há mais de 6 h: começa do zero", () => {
    expect(parseCalcSaved(JSON.stringify({ ...base, savedAt: NOW - CALC_KEEP_MS - 1 }), NOW)).toBeNull();
  });

  it("texto estragado ou de outra versão: começa do zero", () => {
    expect(parseCalcSaved("{", NOW)).toBeNull();
    expect(parseCalcSaved(JSON.stringify({ ...base, v: 9 }), NOW)).toBeNull();
    expect(parseCalcSaved(null, NOW)).toBeNull();
  });

  it("limpa o que não serve (valores negativos, tipos estranhos, modo inválido)", () => {
    const raw = {
      ...base,
      mode: "xyz",
      people: 99,
      ids: ["a", 3, ""],
      contributions: [{ id: "c", label: "", cents: -5, from: 7 }, { id: "d", label: "Ana", cents: 100, from: null }],
      payments: [{ id: "p", kind: "cheque", amountCents: 100, receivedCents: "x", person: "Pessoa 1" }],
    };
    const out = parseCalcSaved(JSON.stringify(raw), NOW)!;
    expect(out.mode).toBe("igual");
    expect(out.people).toBe(30);
    expect(out.ids).toEqual(["a"]);
    expect(out.contributions).toEqual([{ id: "d", label: "Ana", cents: 100, from: null }]);
    expect(out.payments).toEqual([{ id: "p", kind: "outro", amountCents: 100, receivedCents: null, person: "Pessoa 1" }]);
  });
});
