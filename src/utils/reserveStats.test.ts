import { describe, expect, it } from "vitest";
import { groupSizes, HEAT_DAYS, monthlyReserveCounts, reserveHeatmap, reserveHour } from "./reserveStats";

const r = (date: string, time: string, adults: number, extra: Partial<{ childs: number; status: "confirmed" | "canceled"; code: string }> = {}) => {
  const [year, month, day] = date.split("-");
  return {
    bookingDate: { year, month, day },
    time,
    adults,
    childs: extra.childs ?? 0,
    status: extra.status ?? "confirmed",
    code: extra.code ?? date,
  } as never;
};

describe("estatísticas de reservas", () => {
  it("hora cheia do horário, inclusive o formato curto antigo", () => {
    expect(reserveHour("18:30")).toBe(18);
    expect(reserveHour("18:0")).toBe(18);
    expect(reserveHour("")).toBeNull();
    expect(reserveHour("xx")).toBeNull();
  });

  it("mapa de calor: dia × hora, só confirmadas, madrugada depois da noite", () => {
    // 2026-12-04 é sexta; 2026-12-05 é sábado
    const h = reserveHeatmap([
      r("2026-12-04", "20:00", 2),
      r("2026-12-04", "20:30", 4),
      r("2026-12-05", "0:30", 2),
      r("2026-12-05", "19:00", 2),
      r("2026-12-05", "19:00", 2, { status: "canceled" }),
    ]);
    expect(h.hours).toEqual([19, 20, 0]);
    const sex = HEAT_DAYS.findIndex((d) => d.short === "Sex");
    const sab = HEAT_DAYS.findIndex((d) => d.short === "Sáb");
    expect(h.counts[sex]).toEqual([0, 2, 0]);
    expect(h.counts[sab]).toEqual([1, 0, 1]);
    expect(h.colTotals).toEqual([1, 2, 1]);
    expect(h.rowTotals[sex]).toBe(2);
    expect(h.max).toBe(2);
    expect(h.total).toBe(4);
  });

  it("tamanho dos grupos: contagem, parcela, média e o mais comum", () => {
    const g = groupSizes([r("2026-12-04", "20:00", 2, { code: "A" }), r("2026-12-04", "20:00", 1, { childs: 1, code: "B" }), r("2026-12-04", "20:00", 6, { code: "C" })]);
    expect(g.rows).toEqual([
      { size: 2, count: 2, share: 2 / 3, codes: ["A", "B"] },
      { size: 6, count: 1, share: 1 / 3, codes: ["C"] },
    ]);
    expect(g.average).toBeCloseTo(10 / 3);
    expect(g.mostCommon).toBe(2);
    expect(groupSizes([])).toEqual({ rows: [], average: null, mostCommon: null });
  });

  it("reservas por mês do ano escolhido", () => {
    const m = monthlyReserveCounts([r("2026-12-04", "20:00", 2), r("2026-01-10", "20:00", 2), r("2025-12-04", "20:00", 2), r("2026-12-05", "20:00", 2, { status: "canceled" })], 2026);
    expect(m[0]).toBe(1);
    expect(m[11]).toBe(1);
    expect(m.reduce((s, v) => s + v, 0)).toBe(2);
  });
});
