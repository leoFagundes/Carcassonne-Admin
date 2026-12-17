import { describe, expect, it } from "vitest";
import { firstDay, linktreeDay, linktreeOrder, periodRange, sumInRange, viewsSeries } from "../linktree";

const ids = (list: { id: string }[]) => list.map((l) => l.id);

describe("ordem do linktree", () => {
  it("sem destaque: ordem normal, sem os ocultos", () => {
    const links = [
      { id: "c", order: 2 },
      { id: "a", order: 0 },
      { id: "x", order: 1, isVisible: false },
      { id: "b", order: 1 },
    ];
    expect(ids(linktreeOrder(links))).toEqual(["a", "b", "c"]);
  });

  it("destacados primeiro, na ordem normal entre eles", () => {
    const links = [
      { id: "a", order: 0 },
      { id: "b", order: 1 },
      { id: "c", order: 2, isFeatured: true },
      { id: "d", order: 3 },
      { id: "e", order: 4, isFeatured: true },
    ];
    expect(ids(linktreeOrder(links))).toEqual(["c", "e", "a", "b", "d"]);
  });

  it("destacado oculto não aparece", () => {
    expect(ids(linktreeOrder([{ id: "a", order: 0 }, { id: "b", order: 1, isFeatured: true, isVisible: false }]))).toEqual(["a"]);
  });
});

describe("estatísticas do linktree", () => {
  // 17/12 às 01:30 UTC = 16/12 às 22:30 em Brasília
  const night = new Date("2026-12-17T01:30:00Z");

  it("o dia é o de Brasília, não o UTC", () => {
    expect(linktreeDay(night)).toBe("2026-12-16");
  });

  it("período: 7 dias = hoje e os 6 antes; total = sem início; personalizado", () => {
    expect(periodRange("7d", "", "", night)).toEqual({ start: "2026-12-10", end: "2026-12-16" });
    expect(periodRange("30d", "", "", night)).toEqual({ start: "2026-11-17", end: "2026-12-16" });
    expect(periodRange("all", "", "", night)).toEqual({ start: null, end: "2026-12-16" });
    expect(periodRange("custom", "2026-12-01", "2026-12-05", night)).toEqual({ start: "2026-12-01", end: "2026-12-05" });
    expect(periodRange("custom", "", "", night)).toEqual({ start: null, end: "2026-12-16" });
  });

  it("soma só os dias do período", () => {
    const byDay = { "2026-12-01": 2, "2026-12-10": 3, "2026-12-16": 4, "2026-12-17": 9 };
    expect(sumInRange(byDay, "2026-12-10", "2026-12-16")).toBe(7);
    expect(sumInRange(byDay, null, "2026-12-16")).toBe(9);
    expect(sumInRange(undefined, null, "2026-12-16")).toBe(0);
  });

  it("primeiro dia entre vários mapas", () => {
    expect(firstDay({ "2026-12-03": 1 }, undefined, { "2026-11-20": 1 })).toBe("2026-11-20");
    expect(firstDay(undefined)).toBe("");
  });

  it("série por dia preenche os dias sem acesso", () => {
    const s = viewsSeries({ "2026-12-14": 2, "2026-12-16": 5 }, "2026-12-14", "2026-12-16");
    expect(s.map((p) => [p.label, p.views])).toEqual([["14/12", 2], ["15/12", 0], ["16/12", 5]]);
  });

  it("série por mês acima de 62 dias, e desde o primeiro acesso no total", () => {
    const byDay = { "2026-09-05": 1, "2026-10-01": 2, "2026-10-20": 3, "2026-12-16": 4 };
    expect(viewsSeries(byDay, null, "2026-12-16").map((p) => [p.key, p.views])).toEqual([
      ["2026-09", 1],
      ["2026-10", 5],
      ["2026-11", 0],
      ["2026-12", 4],
    ]);
    expect(viewsSeries(undefined, null, "2026-12-16")).toEqual([]);
  });
});
