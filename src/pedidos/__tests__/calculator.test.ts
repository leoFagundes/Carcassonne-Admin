import { describe, expect, it } from "vitest";
import { calcShares, matchingPending, withJoined } from "../calculator";
import type { PendingConta } from "../pendingConta";

const pend = (id: string, comandaIds: string[], printedAt: number | null = 1): PendingConta =>
  ({ id, comandaIds, numbers: [], tables: [], printedAt, split: { mode: "livre", people: 2, owners: {}, moves: {} } }) as unknown as PendingConta;

describe("withJoined (conta junta montada no computador)", () => {
  it("ao pôr uma comanda que está numa conta junta, entram as outras abertas dela", () => {
    expect(withJoined(["a"], [pend("p", ["a", "b", "c"])], ["a", "b"])).toEqual(["a", "b"]);
  });
  it("sem conta junta, fica como está", () => {
    expect(withJoined(["a", "x"], [pend("p", ["b"])], ["a", "b", "x"])).toEqual(["a", "x"]);
  });
});

describe("matchingPending", () => {
  it("só usa a conta do computador quando as comandas são exatamente as dela", () => {
    const p = pend("p", ["a", "b"]);
    expect(matchingPending(["b", "a"], [p])?.id).toBe("p");
    expect(matchingPending(["a"], [p])).toBeNull();
    expect(matchingPending(["a", "b", "c"], [p])).toBeNull();
  });
});

const bill = {
  totalCents: 9900,
  serviceCents: 900,
  contaDiscountCents: 0,
  rows: [
    { key: "pizza", qty: 1, netCents: 6000, serviceBaseCents: 6000, parts: [{ comandaId: "A", cents: 6000, serviceBaseCents: 6000 }] },
    { key: "chope", qty: 2, netCents: 2000, serviceBaseCents: 2000, parts: [{ comandaId: "A", cents: 2000, serviceBaseCents: 2000 }] },
    { key: "refri", qty: 1, netCents: 1000, serviceBaseCents: 1000, parts: [{ comandaId: "B", cents: 1000, serviceBaseCents: 1000 }] },
  ],
};
const comandas = [
  { id: "A", number: 12 },
  { id: "B", number: 34 },
];

describe("calcShares", () => {
  it("igual entre pessoas", () => {
    expect(calcShares({ mode: "igual", totalCents: 1000, people: 3 })).toEqual([
      { label: "Pessoa 1", cents: 334 },
      { label: "Pessoa 2", cents: 333 },
      { label: "Pessoa 3", cents: 333 },
    ]);
  });
  it("por comanda, com meia pizza para a 34", () => {
    expect(calcShares({ mode: "comanda", bill, comandas, moves: { pizza: { A: 1, B: 1 } } })).toEqual([
      { label: "Comanda 12", cents: 5500 },
      { label: "Comanda 34", cents: 4400 },
    ]);
  });
  it("por item, linha sem dono é de todos", () => {
    const shares = calcShares({ mode: "itens", bill, people: 2, owners: { pizza: [0] } });
    expect(shares.map((s) => s.label)).toEqual(["Pessoa 1", "Pessoa 2"]);
    expect(shares.reduce((s, x) => s + x.cents, 0)).toBe(9900);
    expect(shares[0].cents).toBe(6600 + 1650);
  });
});
