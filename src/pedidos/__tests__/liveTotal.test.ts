import { describe, expect, it } from "vitest";
import { DEFAULT_CLOSING_RULES, type ClosingRules } from "../closingRules";
import { liveValue, liveValueText } from "../liveTotal";

// Quarta e sexta, 20h
const WED = new Date(2026, 11, 30, 20).getTime();
const FRI = new Date(2027, 0, 1, 20).getTime();
const byWeekday = DEFAULT_CLOSING_RULES.entrada.byWeekday.map((_, d) => (d === 5 ? 2500 : d === 3 ? 2000 : 0));
const rules = { ...DEFAULT_CLOSING_RULES, entrada: { ...DEFAULT_CLOSING_RULES.entrada, enabled: true, byWeekday } } as ClosingRules;
const c = (totalCents: number, openedAt: number | null = WED, aniversariante = false) => ({ totalCents, openedAt, aniversariante });

describe("valor no Ao vivo", () => {
  it("sem consumo mostra a entrada do dia em que a comanda abriu", () => {
    expect(liveValue([c(0)], rules, FRI)).toEqual({ cents: 2000, label: "entrada" });
    expect(liveValue([c(0, FRI)], rules, FRI)).toEqual({ cents: 2500, label: "entrada" });
  });
  it("com consumo mostra só o consumo, sem somar a entrada", () => {
    expect(liveValue([c(1500)], rules, WED)).toEqual({ cents: 1500, label: "consumo" });
  });
  it("mesa: soma as entradas enquanto ninguém pediu; depois, o consumo", () => {
    expect(liveValue([c(0), c(0), c(0)], rules, WED)).toEqual({ cents: 6000, label: "entrada" });
    expect(liveValue([c(0), c(1500), c(0)], rules, WED)).toEqual({ cents: 1500, label: "consumo" });
  });
  it("aniversariante não tem entrada", () => {
    expect(liveValue([c(0, WED, true)], rules, WED)).toEqual({ cents: 0, label: "consumo" });
    expect(liveValue([c(0, WED, true), c(0)], rules, WED)).toEqual({ cents: 2000, label: "entrada" });
  });
  it("hora do servidor ainda não chegou: vale o preço de agora", () => {
    expect(liveValue([c(0, null)], rules, FRI)).toEqual({ cents: 2500, label: "entrada" });
  });
  it("sem regra de entrada (desligada, dia sem preço ou carregando) o valor fica como antes, sem nome", () => {
    const off = { ...rules, entrada: { ...rules.entrada, enabled: false } };
    expect(liveValue([c(0)], off, WED)).toEqual({ cents: 0, label: "" });
    expect(liveValue([c(700)], off, WED)).toEqual({ cents: 700, label: "" });
    expect(liveValue([c(0, WED + 86_400_000)], rules, WED)).toEqual({ cents: 0, label: "" });
    expect(liveValue([c(0)], null, WED)).toEqual({ cents: 0, label: "" });
    expect(liveValue([], rules, WED)).toEqual({ cents: 0, label: "" });
  });
  it("em frase", () => {
    expect(liveValueText({ cents: 2000, label: "entrada" }).replace(/\s/g, " ")).toBe("R$ 20,00 de entrada");
    expect(liveValueText({ cents: 1500, label: "consumo" }).replace(/\s/g, " ")).toBe("R$ 15,00");
  });
});
