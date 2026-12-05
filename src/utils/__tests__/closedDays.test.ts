import { describe, expect, it } from "vitest";
import { cleanBlockedDates, closedDayConflict, rentalClosedDays, upcomingBlocked } from "../closedDays";
import { openStatus } from "../generalSettings";
import { dueDateFor } from "@/rental/availability";
import { planOrder } from "@/rental/orders";
import { adminOrderWarnings } from "@/rental/adminOrders";
import { makeCtx, withSettings } from "@/rental/__tests__/fixtures";

const blocked = [
  { date: "2026-12-25", reason: " Natal " },
  { date: "2026-12-24", reason: "Natal" },
  { date: "2026-12-20", reason: "Evento fechado", scope: "reserves" },
  { date: "2026-12-25", reason: "repetida" },
  { date: "25/12/2026" },
  null,
];

describe("dias fechados: a lista", () => {
  it("limpa, ordena, tira repetidas e datas quebradas; sem scope = fecha tudo", () => {
    expect(cleanBlockedDates(blocked)).toEqual([
      { date: "2026-12-20", reason: "Evento fechado", scope: "reserves" },
      { date: "2026-12-24", reason: "Natal" },
      { date: "2026-12-25", reason: "Natal" },
    ]);
  });

  it("o aluguel só leva os que fecham tudo", () => {
    expect(rentalClosedDays(blocked).map((d) => d.date)).toEqual(["2026-12-24", "2026-12-25"]);
  });

  it("próximos a partir de hoje", () => {
    expect(upcomingBlocked(blocked, "2026-12-21").map((d) => d.date)).toEqual(["2026-12-24", "2026-12-25"]);
  });
});

describe("dias fechados no aluguel", () => {
  const closed = ["2026-12-24", "2026-12-25"];

  it("devolução que cai em dia fechado passa para o próximo dia aberto", () => {
    expect(dueDateFor("2026-12-17", 7, { closedDates: closed })).toBe("2026-12-26");
    // Junto com dia da semana fechado (sábado 26 e domingo 27 fechados → segunda 28)
    expect(dueDateFor("2026-12-17", 7, { closedDates: closed, openWeekdays: [1, 2, 3, 4, 5] })).toBe("2026-12-28");
    expect(dueDateFor("2026-12-10", 7, { closedDates: closed })).toBe("2026-12-17");
  });

  it("cliente não retira em dia fechado; o balcão vê o aviso para liberar", () => {
    const ctx = withSettings(makeCtx(), { closedDays: [{ date: "2026-11-05", reason: "Feriado" }] });
    expect(planOrder({ gameIds: ["g1"], startDate: "2026-11-05", rulesVersion: 1 }, ctx)).toMatchObject({ ok: false, code: "day_closed" });
    expect(planOrder({ gameIds: ["g1"], startDate: "2026-11-06", rulesVersion: 1 }, ctx)).toMatchObject({ ok: true });
    expect(adminOrderWarnings(1, "2026-11-05", { today: ctx.today, settings: ctx.settings, activeGamesCount: 0 })).toContain("weekday_not_allowed");
  });

  it("devolução do pedido já sai no próximo dia aberto", () => {
    const ctx = withSettings(makeCtx(), { closedDays: [{ date: "2026-11-12" }] });
    expect(planOrder({ gameIds: ["g1"], startDate: "2026-11-05", rulesVersion: 1 }, ctx)).toMatchObject({
      ok: true,
      items: [{ dueDate: "2026-11-13" }],
    });
  });

  it("aluguel já marcado num dia que foi fechado depois: aviso para a equipe", () => {
    const days = [{ date: "2026-12-24", reason: "Natal" }];
    expect(closedDayConflict({ status: "reserved", startDate: "2026-12-24", dueDate: "2026-12-31" }, days, "2026-12-01")).toEqual({
      kind: "pickup",
      date: "2026-12-24",
      reason: "Natal",
    });
    expect(closedDayConflict({ status: "picked_up", startDate: "2026-12-17", dueDate: "2026-12-24" }, days, "2026-12-20")).toMatchObject({ kind: "return" });
    expect(closedDayConflict({ status: "returned", startDate: "2026-12-17", dueDate: "2026-12-24" }, days, "2026-12-20")).toBeNull();
    expect(closedDayConflict({ status: "picked_up", startDate: "2026-12-17", dueDate: "2026-12-24" }, days, "2026-12-26")).toBeNull();
  });
});

describe("dias fechados no selo \"Aberto agora\"", () => {
  // Horário em São Paulo (UTC-3)
  const sp = (local: string) => new Date(`${local}-03:00`).getTime();
  const hours = Array(7).fill({ open: "18:00", close: "02:00" });
  const xmas = [{ date: "2026-12-25", reason: "Natal" }];

  it("no dia: fechado hoje com o motivo", () => {
    expect(openStatus(hours, sp("2026-12-25T20:00:00"), xmas)).toEqual({ state: "closed", text: "Fechado hoje · Natal" });
  });

  it("a madrugada do dia anterior continua aberta", () => {
    expect(openStatus(hours, sp("2026-12-25T01:00:00"), xmas)).toEqual({ state: "open", text: "Aberto agora · fecha às 2h" });
  });

  it("na véspera, o \"abre\" pula o dia fechado", () => {
    expect(openStatus(hours, sp("2026-12-24T10:00:00"), xmas)).toEqual({ state: "closed", text: "Fechado · abre hoje às 18h" });
    expect(openStatus(hours, sp("2026-12-25T03:00:00"), xmas)).toEqual({ state: "closed", text: "Fechado hoje · Natal" });
    expect(openStatus(hours, sp("2026-12-24T03:00:00"), xmas)).toEqual({ state: "closed", text: "Fechado · abre hoje às 18h" });
  });
});
