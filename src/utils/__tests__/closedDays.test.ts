import { describe, expect, it } from "vitest";
import {
  badgeOpenDays,
  cleanBlockedDates,
  cleanOpenDates,
  closedDayConflict,
  openDateFor,
  rentalClosedDays,
  rentalOpenDays,
  upcomingBlocked,
} from "../closedDays";
import { openStatus } from "../generalSettings";
import { availabilityOptions, dueDateFor, isOpenDay } from "@/rental/availability";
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

// ---------- Dias abertos extras ----------

const opened = [
  { date: "2026-12-28", reason: " Semana de festas ", hours: { open: "16:00", close: "23:00" }, highlight: true },
  { date: "2026-12-29", scope: "reserves", highlight: "sim" },
  { date: "2026-12-21", hours: { open: "25:00", close: "23:00" } },
  { date: "2026-12-28", reason: "repetida" },
  { date: "28/12/2026" },
  null,
];

describe("dias abertos extras: a lista", () => {
  it("limpa, ordena, tira repetidas, datas e horários quebrados; sem scope = abre tudo; sem destaque = dia normal", () => {
    expect(cleanOpenDates(opened)).toEqual([
      { date: "2026-12-21" },
      { date: "2026-12-28", reason: "Semana de festas", hours: { open: "16:00", close: "23:00" }, highlight: true },
      { date: "2026-12-29", scope: "reserves" },
    ]);
  });

  it("o aluguel e o selo só levam os que abrem tudo; as reservas levam todos", () => {
    expect(rentalOpenDays(opened).map((d) => d.date)).toEqual(["2026-12-21", "2026-12-28"]);
    expect(badgeOpenDays(opened)).toEqual([{ date: "2026-12-21" }, { date: "2026-12-28", hours: { open: "16:00", close: "23:00" } }]);
    expect(openDateFor(opened, "2026-12-29")).toMatchObject({ scope: "reserves" });
    expect(openDateFor(opened, "2026-12-30")).toBeUndefined();
  });
});

describe("dias abertos extras no aluguel", () => {
  // Segunda (28) e terça (29) sem retirada
  const weekdays = [0, 3, 4, 5, 6];

  it("a data aberta conta como dia aberto; dia fechado vale mais", () => {
    expect(isOpenDay("2026-12-28", { openWeekdays: weekdays })).toBe(false);
    expect(isOpenDay("2026-12-28", { openWeekdays: weekdays, openDates: ["2026-12-28"] })).toBe(true);
    expect(isOpenDay("2026-12-28", { openWeekdays: weekdays, openDates: ["2026-12-28"], closedDates: ["2026-12-28"] })).toBe(false);
  });

  it("a devolução pode cair no dia aberto à parte", () => {
    expect(dueDateFor("2026-12-21", 7, { openWeekdays: weekdays })).toBe("2026-12-30");
    expect(dueDateFor("2026-12-21", 7, { openWeekdays: weekdays, openDates: ["2026-12-28"] })).toBe("2026-12-28");
  });

  it("as opções do aluguel levam os dias abertos", () => {
    expect(availabilityOptions({ pickupWeekdays: weekdays, openDays: [{ date: "2026-12-28" }] }).openDates).toEqual(["2026-12-28"]);
  });

  it("cliente retira no dia aberto à parte; o balcão não vê aviso", () => {
    // 2026-11-08 é domingo
    const ctx = withSettings(makeCtx(), { pickupWeekdays: [1, 2, 3, 4, 5, 6], openDays: [{ date: "2026-11-08" }] });
    expect(planOrder({ gameIds: ["g1"], startDate: "2026-11-08", rulesVersion: 1 }, ctx)).toMatchObject({ ok: true });
    expect(planOrder({ gameIds: ["g1"], startDate: "2026-11-15", rulesVersion: 1 }, ctx)).toMatchObject({ code: "weekday_not_allowed" });
    expect(adminOrderWarnings(1, "2026-11-08", { today: ctx.today, settings: ctx.settings, activeGamesCount: 0 })).not.toContain(
      "weekday_not_allowed",
    );
  });

  it("dia aberto à parte que também está fechado continua sem retirada", () => {
    const ctx = withSettings(makeCtx(), {
      pickupWeekdays: [1, 2, 3, 4, 5, 6],
      openDays: [{ date: "2026-11-08" }],
      closedDays: [{ date: "2026-11-08" }],
    });
    expect(planOrder({ gameIds: ["g1"], startDate: "2026-11-08", rulesVersion: 1 }, ctx)).toMatchObject({ ok: false, code: "day_closed" });
  });
});

describe("dias abertos extras no selo \"Aberto agora\"", () => {
  const sp = (local: string) => new Date(`${local}-03:00`).getTime();
  // Segunda fechada; os outros dias 18h às 2h
  const hours = Array.from({ length: 7 }, (_, i) => (i === 1 ? null : { open: "18:00", close: "02:00" }));

  it("abre a segunda com o horário próprio", () => {
    const extra = [{ date: "2026-12-28", hours: { open: "16:00", close: "23:00" } }];
    expect(openStatus(hours, sp("2026-12-28T17:00:00"), [], extra)).toEqual({ state: "open", text: "Aberto agora · fecha às 23h" });
    expect(openStatus(hours, sp("2026-12-28T10:00:00"), [], extra)).toEqual({ state: "closed", text: "Fechado · abre hoje às 16h" });
    // Domingo à noite: o "abre" já aponta a segunda aberta
    expect(openStatus(hours, sp("2026-12-28T03:00:00"), [], extra)).toEqual({ state: "closed", text: "Fechado · abre hoje às 16h" });
    expect(openStatus(hours, sp("2026-12-27T10:00:00"), [], extra)).toEqual({ state: "closed", text: "Fechado · abre hoje às 18h" });
  });

  it("sem horário próprio num dia da semana fechado: não muda nada", () => {
    expect(openStatus(hours, sp("2026-12-28T20:00:00"), [], [{ date: "2026-12-28" }])).toEqual(openStatus(hours, sp("2026-12-28T20:00:00")));
  });

  it("muda o horário de um dia que já abre", () => {
    expect(openStatus(hours, sp("2026-12-30T17:00:00"), [], [{ date: "2026-12-30", hours: { open: "14:00", close: "22:00" } }])).toEqual({
      state: "open",
      text: "Aberto agora · fecha às 22h",
    });
  });

  it("dia fechado na mesma data vale mais", () => {
    expect(
      openStatus(hours, sp("2026-12-28T17:00:00"), [{ date: "2026-12-28", reason: "Reforma" }], [{ date: "2026-12-28", hours: { open: "16:00", close: "23:00" } }]),
    ).toEqual({ state: "closed", text: "Fechado hoje · Reforma" });
  });
});
