import { describe, expect, it } from "vitest";
import { groupByTable, linkTables, onlyShown } from "../tables";

const c = (id: string, number: number, table: number, totalCents: number, lastOrderAt: number | null = null) => ({ id, number, table, totalCents, lastOrderAt, openedAt: 0 });

describe("visão por mesas", () => {
  it("junta as comandas de cada mesa, em ordem de mesa e de número, com o total", () => {
    const g = groupByTable([c("a", 1003, 9, 500, 30), c("b", 1001, 4, 1000, 10), c("c", 1002, 9, 700, 50)]);
    expect(g.map((t) => t.table)).toEqual([4, 9]);
    expect(g[1].comandas.map((x) => x.number)).toEqual([1002, 1003]);
    expect(g[1].totalCents).toBe(1200);
    expect(g[1].lastOrderAt).toBe(50);
  });
  it("sem comanda, sem mesa", () => {
    expect(groupByTable([])).toEqual([]);
  });
});

describe("visão por mesas: mesas juntas", () => {
  // Mesa 1: a; mesa 2: b; mesa 3: c, d; mesa 4: e; mesa 5: f
  const list = [c("a", 1001, 1, 100), c("b", 1002, 2, 200), c("c", 1003, 3, 300), c("d", 1004, 3, 400), c("e", 1005, 4, 500), c("f", 1006, 5, 600)];
  const tables = (p: { comandaIds: string[]; grupo?: string }[]) => linkTables(groupByTable(list), p).map((t) => t.tables);

  it("conta com comandas de duas mesas: um cartão só", () => {
    expect(tables([{ comandaIds: ["a", "b"] }])).toEqual([[1, 2], [3], [4], [5]]);
    const one = linkTables(groupByTable(list), [{ comandaIds: ["a", "b"] }])[0];
    expect(one.comandas.map((x) => x.number)).toEqual([1001, 1002]);
    expect(one.totalCents).toBe(300);
  });

  it("grupo (mesa separada em contas) com contas de mesas diferentes: um cartão só (a d, fora do grupo, fica na mesa 3)", () => {
    expect(tables([{ comandaIds: ["c"], grupo: "G" }, { comandaIds: ["e"], grupo: "G" }])).toEqual([[1], [2], [3], [3, 4], [5]]);
  });

  it("só as comandas da conta junta entram no cartão; as outras da mesa ficam no cartão dela", () => {
    // Mesa 3: c e d. d junta com e (mesa 4): c continua no cartão da mesa 3
    const r = linkTables(groupByTable(list), [{ comandaIds: ["d", "e"] }]);
    expect(r.map((t) => t.tables)).toEqual([[1], [2], [3], [3, 4], [5]]);
    expect(r[2].comandas.map((x) => x.id)).toEqual(["c"]);
    expect(r[3].comandas.map((x) => x.id)).toEqual(["d", "e"]);
    expect(r[3].totalCents).toBe(900);
    expect(r[3].allIds).toEqual(["d", "e"]);
  });

  it("duas contas diferentes dividindo uma mesa: dois cartões", () => {
    expect(tables([{ comandaIds: ["c", "e"] }, { comandaIds: ["d", "f"] }])).toEqual([[1], [2], [3, 4], [3, 5]]);
  });

  it("busca: o cartão mostra só as achadas e guarda todas", () => {
    const r = onlyShown(linkTables(groupByTable(list), [{ comandaIds: ["d", "e"] }]), new Set(["e", "a"]));
    expect(r.map((t) => t.tables)).toEqual([[1], [3, 4]]);
    expect(r[1].totalCents).toBe(500);
    expect(r[1].allIds).toEqual(["d", "e"]);
  });

  it("conta de uma mesa só não junta nada; comanda fora da lista (busca) não liga", () => {
    expect(tables([{ comandaIds: ["c", "d"] }, { comandaIds: ["a", "zz"] }])).toEqual([[1], [2], [3], [4], [5]]);
  });
});
