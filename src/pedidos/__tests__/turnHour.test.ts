import { afterEach, describe, expect, it } from "vitest";
import { cleanTurnHour, DEFAULT_TURN_HOUR, setWorkdayTurnHour, workdayTurnHour } from "../turnHour";
import { workdayDate } from "../workday";
import { workdayStartMs } from "../closingRules";

describe("virada do dia de Pedidos (vinda do Caixa)", () => {
  afterEach(() => setWorkdayTurnHour(DEFAULT_TURN_HOUR));

  it("aceita só hora inteira de 0 a 12", () => {
    expect(cleanTurnHour(0)).toBe(0);
    expect(cleanTurnHour(12)).toBe(12);
    expect(cleanTurnHour(13)).toBeNull();
    expect(cleanTurnHour(5.5)).toBeNull();
    expect(cleanTurnHour("6")).toBeNull();
    expect(cleanTurnHour(undefined)).toBeNull();
  });

  it("começa no padrão e valor inválido volta ao padrão", () => {
    expect(workdayTurnHour()).toBe(6);
    setWorkdayTurnHour(4);
    expect(workdayTurnHour()).toBe(4);
    setWorkdayTurnHour(99);
    expect(workdayTurnHour()).toBe(6);
  });

  it("muda o dia de trabalho e o começo do dia", () => {
    // 05:00 de quinta (10/12) em Brasília = 08:00Z
    const fiveAm = Date.parse("2026-12-10T08:00:00Z");
    expect(workdayDate(fiveAm)).toBe("2026-12-09"); // virada às 6h: ainda é quarta
    setWorkdayTurnHour(4);
    expect(workdayDate(fiveAm)).toBe("2026-12-10"); // virada às 4h: já é quinta
    expect(workdayStartMs("2026-12-10")).toBe(Date.parse("2026-12-10T04:00:00-03:00"));
  });
});
