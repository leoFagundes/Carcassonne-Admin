import { describe, expect, it } from "vitest";
import { dayInfo, dayKey, monthGrid, monthSummary, occupancyLevel, summarizeByDay, upcomingDays } from "./reserveMonth";

const r = (d: number, status: "confirmed" | "canceled", adults: number, childs = 0, month = 12) => ({ bookingDate: { year: 2026, month, day: d }, status, adults, childs });
const f = (d: number, status: "confirmed" | "standby" = "confirmed") => ({ bookingDate: { year: 2026, month: 12, day: d }, status });

describe("summarizeByDay", () => {
  it("soma pessoas e reservas ativas, canceladas e freelas por dia", () => {
    const s = summarizeByDay([r(9, "confirmed", 4, 2), r(9, "confirmed", 3), r(9, "canceled", 5), r(10, "canceled", 2)], [f(9), f(9, "standby")]);
    expect(s["2026-12-09"]).toEqual({ people: 9, active: 2, canceled: 1, canceledPeople: 5, freelas: 2, freelasStandby: 1 });
    expect(s["2026-12-10"]).toEqual({ people: 0, active: 0, canceled: 1, canceledPeople: 2, freelas: 0, freelasStandby: 0 });
  });
  it("datas gravadas como texto (\"2026\", \"9\") caem no mesmo dia", () => {
    const s = summarizeByDay([{ bookingDate: { year: "2026", month: "12", day: "9" }, status: "confirmed", adults: 2, childs: 0 }], [{ bookingDate: { year: "2026", month: "12", day: "09" }, status: "confirmed" }]);
    expect(Object.keys(s)).toEqual(["2026-12-09"]);
    expect(s["2026-12-09"]).toMatchObject({ people: 2, freelas: 1 });
  });
  it("adultos ou crianças faltando contam zero", () => {
    const s = summarizeByDay([{ bookingDate: { year: 2026, month: 1, day: 2 }, status: "confirmed", adults: undefined as unknown as number, childs: 3 }], []);
    expect(s["2026-01-02"].people).toBe(3);
  });
});

describe("monthGrid", () => {
  it("começa no domingo e só as semanas necessárias (dezembro de 2026: 5 semanas)", () => {
    const g = monthGrid(2026, 12);
    expect(g.length).toBe(5);
    expect(g[0][0]).toMatchObject({ key: "2026-11-29", inMonth: false, weekday: 0 });
    expect(g[0][2]).toMatchObject({ key: "2026-12-01", inMonth: true, day: 1 });
    expect(g[4][6]).toMatchObject({ key: "2027-01-02", inMonth: false });
  });
  it("mês que pede 6 semanas", () => {
    expect(monthGrid(2026, 8).length).toBe(6); // agosto/2026 começa num sábado
  });
});

describe("monthSummary", () => {
  it("só os dias do mês, com o dia mais cheio", () => {
    const s = summarizeByDay([r(29, "confirmed", 50, 0, 11), r(5, "confirmed", 10), r(6, "confirmed", 30), r(6, "canceled", 2)], [f(5)]);
    expect(monthSummary(s, 2026, 12)).toEqual({ people: 40, active: 2, canceled: 1, freelas: 1, daysWithReserves: 2, busiest: { key: "2026-12-06", people: 30 } });
  });
  it("mês vazio", () => {
    expect(monthSummary({}, 2026, 12)).toEqual({ people: 0, active: 0, canceled: 0, freelas: 0, daysWithReserves: 0, busiest: null });
  });
});

describe("upcomingDays", () => {
  it("hoje e os próximos, com os totais (dia sem nada também aparece)", () => {
    const s = summarizeByDay([r(10, "confirmed", 6)], []);
    const list = upcomingDays(s, "2026-12-09", 3);
    expect(list.map((d) => d.key)).toEqual(["2026-12-09", "2026-12-10", "2026-12-11"]);
    expect(list[1].stats.people).toBe(6);
    expect(list[0].stats.people).toBe(0);
  });
  it("vira o mês e o ano", () => {
    expect(upcomingDays({}, "2026-12-31", 2).map((d) => d.key)).toEqual(["2026-12-31", "2027-01-01"]);
  });
});

describe("dayInfo", () => {
  const cfg = { disabledDays: [1, 2], blockedDates: [{ date: "2026-12-24", reason: "Véspera de Natal" }, { date: "2026-12-26", scope: "reserves" as const }], specialDates: [{ date: "2026-12-31", description: "Réveillon" }] };
  it("dia fechado com o motivo e se fecha tudo ou só reservas", () => {
    expect(dayInfo("2026-12-24", 4, cfg)).toMatchObject({ closed: { reason: "Véspera de Natal", all: true } });
    expect(dayInfo("2026-12-26", 6, cfg)).toMatchObject({ closed: { reason: "", all: false } });
  });
  it("dia da semana sem reservas e data especial", () => {
    expect(dayInfo("2026-12-14", 1, cfg)).toMatchObject({ noReserves: true, closed: null });
    expect(dayInfo("2026-12-31", 4, cfg)).toMatchObject({ special: "Réveillon", noReserves: false });
  });
  it("dia aberto extra libera o dia da semana sem reservas; dia fechado vale mais", () => {
    const withOpen = {
      ...cfg,
      openDates: [{ date: "2026-12-21", reason: "Semana de festas" }, { date: "2026-12-22" }, { date: "2026-12-24" }],
    };
    expect(dayInfo("2026-12-21", 1, withOpen)).toMatchObject({ noReserves: false, opened: "Semana de festas" });
    expect(dayInfo("2026-12-22", 2, withOpen)).toMatchObject({ noReserves: false, opened: "Aberto à parte" });
    expect(dayInfo("2026-12-24", 4, withOpen)).toMatchObject({ opened: null, closed: { all: true } });
    expect(dayInfo("2026-12-14", 1, withOpen)).toMatchObject({ noReserves: true, opened: null });
  });
  it("sem configurações: nada marcado", () => {
    expect(dayInfo("2026-12-14", 1, null)).toEqual({ closed: null, noReserves: false, opened: null, special: null });
  });
});

describe("occupancyLevel", () => {
  it("pela lotação máxima do dia", () => {
    expect(occupancyLevel(0, 100, 0)).toBe(0);
    expect(occupancyLevel(20, 100, 0)).toBe(1);
    expect(occupancyLevel(55, 100, 0)).toBe(2);
    expect(occupancyLevel(85, 100, 0)).toBe(3);
    expect(occupancyLevel(100, 100, 0)).toBe(4);
  });
  it("sem lotação configurada: em relação ao dia mais cheio do mês", () => {
    expect(occupancyLevel(30, 0, 60)).toBe(2);
    expect(occupancyLevel(60, 0, 60)).toBe(3);
  });
});

it("dayKey", () => {
  expect(dayKey(2026, 1, 5)).toBe("2026-01-05");
});

describe("nextBusyDay", () => {
  it("primeiro dia depois do informado com reserva ativa", async () => {
    const { nextBusyDay } = await import("./reserveMonth");
    const s = summarizeByDay([r(20, "confirmed", 2), r(23, "canceled", 4), r(26, "confirmed", 3), r(26, "confirmed", 1), r(28, "confirmed", 5)], []);
    expect(nextBusyDay(s, "2026-12-21")).toEqual({ key: "2026-12-26", year: 2026, month: 12, day: 26, weekday: 6, active: 2, people: 4 });
  });

  it("vira o ano e devolve null quando não há mais nada", async () => {
    const { nextBusyDay } = await import("./reserveMonth");
    const s = summarizeByDay([{ bookingDate: { year: "2027", month: "1", day: "2" }, status: "confirmed", adults: 2 }], []);
    expect(nextBusyDay(s, "2026-12-31")?.key).toBe("2027-01-02");
    expect(nextBusyDay(s, "2027-01-02")).toBeNull();
  });
});
