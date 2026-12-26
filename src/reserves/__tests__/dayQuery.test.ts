import { describe, expect, it } from "vitest";
import { bookingDateOf, dayQueryValues } from "../dayQuery";

describe("dayQueryValues", () => {
  it("pede dia e mês com e sem zero na frente", () => {
    expect(dayQueryValues(2026, 1, 5)).toEqual({ year: "2026", months: ["1", "01"], days: ["5", "05"] });
  });

  it("com dois dígitos, um valor só", () => {
    expect(dayQueryValues(2026, 12, 26)).toEqual({ year: "2026", months: ["12"], days: ["26"] });
  });
});

describe("bookingDateOf", () => {
  it("grava como o site: dois dígitos", () => {
    expect(bookingDateOf(2026, 1, 5)).toEqual({ day: "05", month: "01", year: "2026" });
  });
});
