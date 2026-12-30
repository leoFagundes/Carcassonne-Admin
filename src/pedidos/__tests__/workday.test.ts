import { describe, expect, it } from "vitest";
import { contaWorkday, dayLabel, payDayChoice, isFromPreviousDay, sameWorkday, splitByWorkday, staleComandaMessage, shiftDay, workdayDate } from "../workday";

// Sábado 2026-12-12 22:00 em Brasília = 01:00Z do dia 13
const SAT_22 = Date.parse("2026-12-13T01:00:00Z");
// Domingo 2026-12-13 03:00 em Brasília (ainda é o sábado de trabalho) = 06:00Z
const SUN_03 = Date.parse("2026-12-13T06:00:00Z");
// Domingo 2026-12-13 20:00 em Brasília = 23:00Z
const SUN_20 = Date.parse("2026-12-13T23:00:00Z");

const c = (number: number, openedAt: number | null) => ({ number, openedAt });

describe("dia de trabalho da comanda", () => {
  it("vira às 6h", () => {
    expect(workdayDate(SAT_22)).toBe("2026-12-12");
    expect(workdayDate(SUN_03)).toBe("2026-12-12");
    expect(workdayDate(SUN_20)).toBe("2026-12-13");
  });

  it("comanda de ontem ainda aberta: é de dia anterior; a da madrugada não", () => {
    expect(isFromPreviousDay(c(1001, SAT_22), SUN_03)).toBe(false);
    expect(isFromPreviousDay(c(1001, SAT_22), SUN_20)).toBe(true);
    expect(isFromPreviousDay(c(1001, null), SUN_20)).toBe(false);
  });

  it("aviso para o garçom com o dia da semana e a data", () => {
    expect(dayLabel("2026-12-12")).toBe("sábado (12/12)");
    expect(staleComandaMessage(c(1001, SAT_22))).toBe("A comanda 1001 de sábado (12/12) ainda está aberta. Peça ao caixa para fechar antes de lançar.");
  });

  it("conta: dia da comanda que abriu primeiro; dias diferentes não juntam", () => {
    expect(contaWorkday([c(1002, SUN_20), c(1001, SAT_22)], SUN_20)).toBe("2026-12-12");
    expect(contaWorkday([], SUN_20)).toBe("2026-12-13");
    expect(sameWorkday([c(1, SAT_22), c(2, SUN_03)])).toBe(true);
    expect(sameWorkday([c(1, SAT_22), c(2, SUN_20)])).toBe(false);
  });

  it("comanda de dia anterior fechando hoje: pergunta em que dia o pagamento entrou", () => {
    expect(payDayChoice([c(1001, SAT_22)], SUN_20)).toEqual({ comandaDay: "2026-12-12", today: "2026-12-13" });
    // Ainda no mesmo dia de trabalho (antes da virada): não pergunta
    expect(payDayChoice([c(1001, SAT_22)], SUN_03)).toBeNull();
    expect(payDayChoice([], SUN_20)).toBeNull();
  });

  it("Ao vivo: as de hoje e, à parte, as de dias anteriores (mais antigo primeiro)", () => {
    const fri = Date.parse("2026-12-12T01:00:00Z"); // sexta 22:00
    const { today, older } = splitByWorkday([c(1, SUN_20), c(2, SAT_22), c(3, fri), c(4, SAT_22)], SUN_20);
    expect(today.map((x) => x.number)).toEqual([1]);
    expect(older.map((g) => [g.date, g.comandas.map((x) => x.number)])).toEqual([
      ["2026-12-11", [3]],
      ["2026-12-12", [2, 4]],
    ]);
  });
});

describe("shiftDay", () => {
  it("anda dias inteiros, atravessando mês e ano", () => {
    expect(shiftDay("2026-12-08", -1)).toBe("2026-12-07");
    expect(shiftDay("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftDay("2026-03-01", -1)).toBe("2026-02-28");
  });
});
