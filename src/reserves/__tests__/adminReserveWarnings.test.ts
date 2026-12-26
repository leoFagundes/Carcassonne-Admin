import { describe, expect, it } from "vitest";
import { adminReserveWarnings, dayPeople, type AdminReserveInput } from "../adminReserveWarnings";

// 26/12/2026 é sábado; 28/12/2026 é segunda.
const configs = {
  blockedDates: [{ date: "2026-12-31", reason: "Réveillon" }],
  openDates: [{ date: "2027-01-04" }],
  disabledDays: [1],
  maxMonthsInAdvance: 2,
  hoursToCloseReserve: 18,
  enabledTimes: ["18:00", "19:00"],
  maxCapacityInReserve: 12,
  maxCapacityInDay: 20,
};

const reserve = (over: Record<string, unknown> = {}) => ({
  id: "r1",
  name: "Maria Souza",
  phone: "(61) 99968-4186",
  time: "19:00",
  status: "confirmed",
  adults: 10,
  childs: 0,
  bookingDate: { day: "26", month: "12", year: "2026" },
  ...over,
});

const base: AdminReserveInput = {
  date: "2026-12-26",
  time: "19:00",
  people: 4,
  phone: "61 98888-7777",
  configs,
  dayReserves: [],
  today: "2026-12-26",
  hour: 10,
};

const ids = (input: Partial<AdminReserveInput>) => adminReserveWarnings({ ...base, ...input }).map((w) => w.id);

describe("adminReserveWarnings", () => {
  it("reserva normal não tem aviso", () => {
    expect(ids({})).toEqual([]);
  });

  it("data passada", () => {
    expect(ids({ date: "2026-12-20" })).toContain("past");
  });

  it("dia fechado, com o motivo", () => {
    const w = adminReserveWarnings({ ...base, date: "2026-12-31" });
    expect(w.map((x) => x.id)).toEqual(["closed"]);
    expect(w[0].text).toContain("Réveillon");
  });

  it("dia da semana sem reserva, a não ser aberto à parte", () => {
    expect(ids({ date: "2026-12-28" })).toEqual(["weekday"]);
    expect(ids({ date: "2027-01-04" })).toEqual([]);
  });

  it("além da antecedência", () => {
    expect(ids({ date: "2027-02-26" })).toEqual([]);
    expect(ids({ date: "2027-02-27" })).toEqual(["advance"]);
  });

  it("hoje depois do horário limite", () => {
    expect(ids({ hour: 17 })).toEqual([]);
    expect(ids({ hour: 18 })).toEqual(["too_late"]);
    expect(ids({ hour: 20, date: "2026-12-27" })).toEqual([]);
  });

  it("horário fora da lista", () => {
    expect(ids({ time: "21:15" })).toEqual(["time"]);
    expect(ids({ time: "" })).toEqual([]);
  });

  it("mais pessoas que o máximo por reserva", () => {
    expect(ids({ people: 13 })).toContain("per_reserve");
  });

  it("lotação do dia conta só as confirmadas", () => {
    const dayReserves = [reserve({ id: "a", adults: 10 }), reserve({ id: "b", adults: 6, phone: "1" }), reserve({ id: "c", status: "canceled" })];
    const w = adminReserveWarnings({ ...base, dayReserves, people: 5 });
    expect(w.map((x) => x.id)).toEqual(["capacity"]);
    expect(w[0].text).toBe("O dia passa da lotação: 16 já reservadas + 5 = 21 de 20.");
    expect(ids({ dayReserves, people: 4 })).toEqual([]);
  });

  it("editar não conta a própria reserva", () => {
    const dayReserves = [reserve({ id: "a", adults: 12 }), reserve({ id: "b", adults: 8, phone: "1" })];
    expect(ids({ dayReserves, people: 12, editingId: "a", phone: "(61) 99968-4186" })).toEqual([]);
    expect(ids({ dayReserves, people: 12, phone: "(61) 99968-4186" })).toEqual(["capacity", "duplicate"]);
    expect(dayPeople(dayReserves, "a")).toBe(8);
    expect(dayPeople(dayReserves)).toBe(20);
  });

  it("telefone repetido no dia, com ou sem 55 e máscara", () => {
    const dayReserves = [reserve({ adults: 2 })];
    const w = adminReserveWarnings({ ...base, dayReserves, phone: "+55 61 99968-4186" });
    expect(w.map((x) => x.id)).toEqual(["duplicate"]);
    expect(w[0].text).toBe("Já existe uma reserva com este telefone neste dia: Maria Souza, 19:00, 2 pessoas.");
    expect(ids({ dayReserves: [reserve({ status: "canceled" })], phone: "61999684186" })).toEqual([]);
  });

  it("reserva de outro dia na lista não conta", () => {
    const other = reserve({ bookingDate: { day: "5", month: "1", year: "2027" }, adults: 20 });
    expect(ids({ dayReserves: [other], phone: "(61) 99968-4186" })).toEqual([]);
  });

  it("sem configuração, só o que não depende dela", () => {
    expect(ids({ configs: null, date: "2026-12-20" })).toEqual(["past"]);
  });
});
