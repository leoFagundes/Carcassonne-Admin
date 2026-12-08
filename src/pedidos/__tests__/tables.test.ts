import { describe, expect, it } from "vitest";
import { groupByTable } from "../tables";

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
