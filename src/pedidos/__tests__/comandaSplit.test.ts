import { describe, expect, it } from "vitest";
import { cleanMoves, movesFromList, movesToList, rowShares, splitByComanda, type ComandaSplitSource } from "../comandaSplit";

// Conta junta das comandas A (12) e B (34): pizza 60 e 2 chopes 20 na A, refri 10 na B.
const bill: ComandaSplitSource = {
  rows: [
    { key: "pizza", qty: 1, netCents: 6000, serviceBaseCents: 6000, parts: [{ comandaId: "A", cents: 6000, serviceBaseCents: 6000 }] },
    { key: "chope", qty: 2, netCents: 2000, serviceBaseCents: 2000, parts: [{ comandaId: "A", cents: 2000, serviceBaseCents: 2000 }] },
    { key: "refri", qty: 1, netCents: 1000, serviceBaseCents: 1000, parts: [{ comandaId: "B", cents: 1000, serviceBaseCents: 1000 }] },
  ],
  serviceCents: 900,
  contaDiscountCents: 0,
};
const ids = ["A", "B"];

describe("splitByComanda", () => {
  it("sem mudanças: cada comanda paga o que é dela, com o serviço dela", () => {
    expect(splitByComanda(bill, ids, {})).toEqual([8800, 1100]);
  });

  it("meia pizza para a B: 30 sai da A e entra na B (com o serviço)", () => {
    expect(splitByComanda(bill, ids, { pizza: { A: 1, B: 1 } })).toEqual([5500, 4400]);
  });

  it("um dos dois chopes para a B (por unidade)", () => {
    expect(splitByComanda(bill, ids, { chope: { A: 1, B: 1 } })).toEqual([7700, 2200]);
  });

  it("a soma sempre dá o total da conta, com desconto na conta", () => {
    const withDisc = { ...bill, contaDiscountCents: 1001, serviceCents: 800 };
    const total = 9000 - 1001 + 800;
    const parts = splitByComanda(withDisc, ["A", "B"], { pizza: { A: 1, B: 2 } });
    expect(parts.reduce((s, x) => s + x, 0)).toBe(total);
  });

  it("combo com partes de duas comandas segue as partes", () => {
    const combo: ComandaSplitSource = {
      rows: [{ key: "combo", qty: 1, netCents: 5000, serviceBaseCents: 5000, parts: [{ comandaId: "A", cents: 3000, serviceBaseCents: 3000 }, { comandaId: "B", cents: 2000, serviceBaseCents: 2000 }] }],
      serviceCents: 0,
      contaDiscountCents: 0,
    };
    expect(splitByComanda(combo, ids, {})).toEqual([3000, 2000]);
  });

  it("ignora comanda que saiu da conta e peso zerado", () => {
    expect(splitByComanda(bill, ids, { pizza: { C: 1 } })).toEqual([8800, 1100]);
    expect(splitByComanda(bill, ids, { pizza: { A: 0, B: 0 } })).toEqual([8800, 1100]);
  });
});

describe("rowShares", () => {
  it("quanto cada comanda paga da linha (sem serviço)", () => {
    expect(rowShares(bill.rows[0], ids, { pizza: { A: 1, B: 1 } })).toEqual([3000, 3000]);
    expect(rowShares(bill.rows[0], ids, {})).toEqual([6000, 0]);
  });
});

describe("cleanMoves", () => {
  it("tira linha que sumiu, comanda que saiu e mudança igual ao normal", () => {
    const moves = { pizza: { A: 1, B: 1 }, sumiu: { B: 1 }, chope: { A: 2 }, refri: { C: 1 } };
    expect(cleanMoves(moves, bill.rows, ids)).toEqual({ pizza: { A: 1, B: 1 } });
  });
});

describe("lista no banco", () => {
  it("vai e volta igual, e descarta lixo", () => {
    const moves = { pizza: { A: 1, B: 1 } };
    expect(movesFromList(movesToList(moves))).toEqual(moves);
    expect(movesFromList([{ key: "x", by: [{ id: "A", w: -1 }] }, "lixo", { key: "", by: [] }])).toEqual({});
  });
});
