import { describe, expect, it } from "vitest";
import { goalPace } from "../calc";
import { missingCloseDays, pubCalendar, pubDayStatus } from "../pubDays";

describe("dias fechados e abertos extras no caixa", () => {
  it("só 'Fecha tudo' fecha o pub; 'Só reservas de mesa' não (o bar funciona)", () => {
    const cal = pubCalendar(
      [
        { date: "2026-12-24", reason: "Véspera de Natal" },
        { date: "2026-12-26", scope: "reserves" },
        { date: "2026-12-31", scope: "all" },
      ],
      [],
    );
    expect(pubDayStatus(cal, "2026-12-24")).toEqual({ kind: "closed", reason: "Véspera de Natal" });
    expect(pubDayStatus(cal, "2026-12-26")).toBeNull();
    expect(pubDayStatus(cal, "2026-12-31")).toEqual({ kind: "closed" });
  });

  it("dia aberto extra vale nas duas opções; dia fechado na mesma data vale mais", () => {
    const cal = pubCalendar(
      [{ date: "2026-12-22", reason: "Reforma" }],
      [
        { date: "2026-12-21", reason: "Semana de festas" },
        { date: "2026-12-22" },
        { date: "2026-12-28", scope: "reserves" },
      ],
    );
    expect(pubDayStatus(cal, "2026-12-21")).toEqual({ kind: "extra", reason: "Semana de festas" });
    expect(pubDayStatus(cal, "2026-12-22")).toEqual({ kind: "closed", reason: "Reforma" });
    expect(pubDayStatus(cal, "2026-12-28")).toEqual({ kind: "extra" });
  });

  it("dados ruins ou ausentes: nada muda", () => {
    const cal = pubCalendar(undefined, "x");
    expect(pubDayStatus(cal, "2026-12-24")).toBeNull();
  });

  it("sem fechamento: tira dia fechado, inclui dia aberto extra fora da escala", () => {
    // Dezembro/2026: dia 21 é segunda (1), 23 é quarta (3), 24 é quinta (4)
    const cal = pubCalendar([{ date: "2026-12-24" }], [{ date: "2026-12-21" }]);
    const missing = missingCloseDays({
      dates: ["2026-12-20", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25"],
      today: "2026-12-25",
      done: new Set(["2026-12-20"]),
      workWeekdays: new Set([0, 3, 4, 5, 6]),
      cal,
    });
    expect(missing).toEqual(["2026-12-21", "2026-12-23"]);
  });
});

describe("meta com dias fechados e abertos extras", () => {
  it("dia fechado sai da conta; dia aberto extra entra", () => {
    // Hoje 28/12/2026 (seg). Pub não abre segunda (1). Restam 28..31.
    const base = { goal: 100000, sales: 40000, ym: "2026-12", today: "2026-12-28", closedDates: [], closedWeekdays: new Set([1]) };
    expect(goalPace(base)?.daysLeft).toBe(3);
    const cal = pubCalendar([{ date: "2026-12-31" }], [{ date: "2026-12-28" }]);
    expect(goalPace({ ...base, pub: cal })?.daysLeft).toBe(3); // +28 (extra) −31 (fechado)
    expect(goalPace({ ...base, pub: pubCalendar([{ date: "2026-12-31" }], []) })).toMatchObject({ daysLeft: 2, perDay: 30000 });
  });
});
