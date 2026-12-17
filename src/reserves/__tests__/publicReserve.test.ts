import { describe, expect, it } from "vitest";
import {
  addDeviceReserve,
  contactMatches,
  currentDeviceReserves,
  firstName,
  occupancyByDay,
  parseDeviceReserves,
  phoneDigits,
  reserveDateKey,
  sortUpcoming,
  toContactReserve,
  toPublicReserve,
  MAX_DEVICE_RESERVES,
} from "../publicReserve";

const raw = {
  code: "#H4KW9TMZ",
  bookingDate: { day: "5", month: "12", year: "2026" },
  time: "17:00",
  name: "  Gyovanna Emily Souza ",
  email: "Gy@Gmail.com ",
  phone: "+55 (61) 99876-5432",
  observation: "aniversário",
  table: "8",
  adults: 3,
  childs: 1,
  status: "confirmed",
  isArrived: false,
};

describe("reserva para o cliente", () => {
  it("consulta por e-mail e telefone: só ver, sem id nem código (que cancelam)", () => {
    const r = toContactReserve(toPublicReserve("abc", raw)!);
    expect(r).toEqual({ date: "2026-12-05", time: "17:00", firstName: "Gyovanna", adults: 3, childs: 1, status: "confirmed", arrived: false });
    const json = JSON.stringify(r);
    for (const secret of ["abc", "h4kw9tmz", "H4KW9TMZ", "Gmail", "99876"]) expect(json).not.toContain(secret);
  });

  it("só os campos seguros", () => {
    const r = toPublicReserve("abc", raw)!;
    expect(r).toEqual({ id: "abc", code: "h4kw9tmz", date: "2026-12-05", time: "17:00", firstName: "Gyovanna", adults: 3, childs: 1, status: "confirmed", arrived: false });
    const json = JSON.stringify(r);
    for (const secret of ["Gmail", "99876", "aniversário", "Souza"]) expect(json).not.toContain(secret);
    expect(toPublicReserve("x", { ...raw, bookingDate: { day: "40", month: "1", year: "2026" } })).toBeNull();
    expect(toPublicReserve("x", { ...raw, status: "canceled", adults: -2 })).toMatchObject({ status: "canceled", adults: 0 });
  });

  it("data e primeiro nome", () => {
    expect(reserveDateKey({ day: "01", month: "02", year: "2027" })).toBe("2027-02-01");
    expect(reserveDateKey(null)).toBeNull();
    expect(firstName("")).toBe("");
    expect(firstName(undefined)).toBe("");
  });

  it("lotação: só confirmadas, de hoje em diante", () => {
    const list = [
      raw,
      { ...raw, adults: 2, childs: 0 },
      { ...raw, status: "canceled", adults: 10 },
      { ...raw, bookingDate: { day: "1", month: "1", year: "2026" } },
      "lixo",
    ];
    expect(occupancyByDay(list, "2026-11-30")).toEqual({ "2026-12-05": 6 });
  });

  it("e-mail + telefone (com ou sem DDD, 55 ou o 9)", () => {
    expect(phoneDigits("+55 (61) 99876-5432")).toBe("61998765432");
    expect(contactMatches(raw, "gy@gmail.com", "61 99876-5432")).toBe(true);
    expect(contactMatches(raw, " GY@gmail.com", "9876-5432")).toBe(true);
    expect(contactMatches(raw, "gy@gmail.com", "99876-0000")).toBe(false);
    expect(contactMatches(raw, "outro@gmail.com", "61998765432")).toBe(false);
    expect(contactMatches(raw, "gy@gmail.com", "5432")).toBe(false);
  });

  it("próximas em ordem", () => {
    const a = toPublicReserve("a", raw)!;
    const b = toPublicReserve("b", { ...raw, bookingDate: { day: "2", month: "12", year: "2026" } })!;
    const old = toPublicReserve("c", { ...raw, bookingDate: { day: "2", month: "11", year: "2026" } })!;
    expect(sortUpcoming([a, old, b], "2026-11-30").map((r) => r.id)).toEqual(["b", "a"]);
  });
});

describe("reservas guardadas no aparelho", () => {
  it("lê com tolerância a lixo", () => {
    expect(parseDeviceReserves(null)).toEqual([]);
    expect(parseDeviceReserves("{")).toEqual([]);
    expect(parseDeviceReserves('{"id":"a"}')).toEqual([]);
    expect(
      parseDeviceReserves(JSON.stringify([{ id: "a1", date: "2026-12-05" }, { id: "a1", date: "2026-12-06" }, { id: "../x", date: "2026-12-05" }, { id: "b2", date: "ontem" }, 5])),
    ).toEqual([{ id: "a1", date: "2026-12-05" }]);
  });

  it("adiciona, atualiza, tira as passadas e guarda no máximo 10", () => {
    let list = addDeviceReserve([{ id: "old", date: "2026-11-01" }, { id: "a", date: "2026-12-01" }], { id: "a", date: "2026-12-02" }, "2026-11-30");
    expect(list).toEqual([{ id: "a", date: "2026-12-02" }]);
    for (let i = 0; i < 15; i++) list = addDeviceReserve(list, { id: `r${i}`, date: "2026-12-10" }, "2026-11-30");
    expect(list).toHaveLength(MAX_DEVICE_RESERVES);
    expect(list.at(-1)!.id).toBe("r14");
    expect(currentDeviceReserves([{ id: "x", date: "2026-11-29" }, { id: "y", date: "2026-11-30" }], "2026-11-30").map((r) => r.id)).toEqual(["y"]);
  });
});
