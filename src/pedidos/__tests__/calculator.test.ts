import { describe, expect, it } from "vitest";
import { calcMembers, calcShares, canJoinAll, contaChoices, emptyId, pendingOf, realId, withJoined } from "../calculator";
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

describe("contas separadas no computador", () => {
  const p1 = pend("p1", ["a", "b"]);
  const p2 = pend("p2", ["c"]);
  const open = ["a", "b", "c", "d"];
  const ids = (l: ReturnType<typeof contaChoices>) => l.map((x) => [x.pending?.id ?? null, x.ids]);

  it("uma conta só: é ela, com todas as comandas dela", () => {
    expect(ids(contaChoices(["a"], [p1, p2], open))).toEqual([["p1", ["a", "b"]]]);
    expect(ids(contaChoices(["d"], [p1, p2], open))).toEqual([[null, ["d"]]]);
  });
  it("mesa com duas contas e uma comanda solta: três escolhas, sem somar", () => {
    const r = contaChoices(["a", "b", "c", "d"], [p1, p2], open);
    expect(ids(r)).toEqual([["p1", ["a", "b"]], ["p2", ["c"]], [null, ["d"]]]);
    expect(canJoinAll(r)).toBe(false);
  });
  it("uma conta no computador e comandas soltas: dá para pôr todas juntas, com os descontos dela", () => {
    expect(canJoinAll(contaChoices(["a", "d"], [p1], open))).toBe(true);
    expect(pendingOf(["a", "b", "d"], [p1])?.id).toBe("p1");
    expect(pendingOf(["a", "c"], [p1, p2])).toBeNull();
  });
  it("na ordem do grupo, e sem a conta que já fechou", () => {
    const g = (id: string, c: string, n: number) => ({ ...pend(id, [c]), grupo: "g", grupoN: n });
    expect(ids(contaChoices(["a", "b"], [g("y", "b", 2), g("x", "a", 1)], open))).toEqual([["x", ["a"]], ["y", ["b"]]]);
    expect(ids(contaChoices(["a"], [p1], []))).toEqual([]);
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
  it("inteira: uma parte só", () => {
    expect(calcShares({ mode: "livre", totalCents: 1000 })).toEqual([{ label: "Conta inteira", cents: 1000 }]);
  });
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

describe("calcMembers (as abertas, as só da entrada e as que fecharam)", () => {
  const open = [
    { id: "a", number: 1001, table: 4, openedAt: 100 },
    { id: "b", number: 1002, table: 4, openedAt: 200 },
  ];
  const A = { id: "a", number: 1001 };
  const only = (n: number) => ({ id: emptyId(n), number: n });

  it("comanda aberta traz a mesa; a que só paga a entrada fica marcada, sem mesa", () => {
    expect(calcMembers([A, only(1021)], open).members).toEqual([
      { id: "a", number: 1001, table: 4, openedAt: 100, empty: false },
      { id: "vazia:1021", number: 1021, table: null, openedAt: null, empty: true },
    ]);
  });
  it("comanda que fechou no meio sai da conta, e o número fica para avisar", () => {
    const r = calcMembers([A, { id: "zz", number: 1005 }], open);
    expect(r.members.map((m) => m.id)).toEqual(["a"]);
    expect(r.closed).toEqual([1005]);
  });
  it("a que era só entrada e foi aberta de verdade vira a comanda real, no mesmo lugar", () => {
    const r = calcMembers([only(1002), A], open);
    expect(r.members.map((m) => m.id)).toEqual(["b", "a"]);
    expect(realId(r.opened)("entrada:vazia:1002")).toBe("entrada:b");
    expect(realId(r.opened)("entrada:vazia:10021")).toBe("entrada:vazia:10021");
  });
  it("sem repetir: se a real já estava na conta, a 'só entrada' some", () => {
    expect(calcMembers([{ id: "b", number: 1002 }, only(1002)], open).members.map((m) => m.id)).toEqual(["b"]);
  });
});
