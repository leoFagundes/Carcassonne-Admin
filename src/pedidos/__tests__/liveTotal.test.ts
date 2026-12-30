import { describe, expect, it } from "vitest";
import { DEFAULT_CLOSING_RULES, type ClosingRules } from "../closingRules";
import { coveredEntradas, liveValue, liveValueParts, liveValueText } from "../liveTotal";
import type { BillLine } from "../bill";
import type { Comanda } from "../orders";

// Quarta e sexta, 20h
const WED = new Date(2026, 11, 30, 20).getTime();
const FRI = new Date(2027, 0, 1, 20).getTime();
const byWeekday = DEFAULT_CLOSING_RULES.entrada.byWeekday.map((_, d) => (d === 5 ? 2500 : d === 3 ? 2000 : 0));
const rules = { ...DEFAULT_CLOSING_RULES, entrada: { ...DEFAULT_CLOSING_RULES.entrada, enabled: true, byWeekday } } as ClosingRules;
let seq = 0;
const c = (totalCents: number, openedAt: number | null = WED, aniversariante = false, id = `c${++seq}`) =>
  ({ id, number: ++seq, table: 1, totalCents, openedAt, aniversariante }) as Comanda;
const val = (...a: Parameters<typeof liveValue>) => {
  const v = liveValue(...a);
  return [v.cents, v.kind];
};
const plain = (s: string) => s.replace(/\s/g, " ");

describe("valor no Ao vivo", () => {
  it("sem consumo mostra a entrada do dia em que a comanda abriu", () => {
    expect(val([c(0)], rules, FRI)).toEqual([2000, "entrada"]);
    expect(val([c(0, FRI)], rules, FRI)).toEqual([2500, "entrada"]);
  });
  it("com consumo soma a entrada e diz as duas partes", () => {
    const v = liveValue([c(6300)], rules, WED);
    expect(v).toMatchObject({ cents: 8300, consumoCents: 6300, entradaCents: 2000, kind: "soma" });
    expect(plain(liveValueParts(v))).toBe("consumo R$ 63,00 + entrada R$ 20,00");
    expect(plain(liveValueText(v))).toBe("R$ 83,00 com entrada");
  });
  it("mesa: soma a entrada de cada comanda, com ou sem pedido", () => {
    expect(val([c(0), c(0), c(0)], rules, WED)).toEqual([6000, "entrada"]);
    expect(val([c(0), c(1500), c(0)], rules, WED)).toEqual([7500, "soma"]);
  });
  it("aniversariante não tem entrada, com ou sem pedido", () => {
    expect(val([c(0, WED, true)], rules, WED)).toEqual([0, "consumo"]);
    expect(val([c(1500, WED, true)], rules, WED)).toEqual([1500, "consumo"]);
    expect(liveValueParts(liveValue([c(1500, WED, true)], rules, WED))).toBe("sem entrada");
    expect(val([c(0, WED, true), c(0)], rules, WED)).toEqual([2000, "entrada"]);
  });
  it("combo com Passaporte: a entrada já está no preço dele", () => {
    const v = liveValue([c(9000, WED, false, "a")], rules, WED, new Set(["a"]));
    expect(v).toMatchObject({ cents: 9000, kind: "consumo", free: "combo" });
    expect(liveValueParts(v)).toBe("entrada no combo");
  });
  it("hora do servidor ainda não chegou: vale o preço de agora", () => {
    expect(val([c(0, null)], rules, FRI)).toEqual([2500, "entrada"]);
  });
  it("sem regra de entrada (desligada, dia sem preço ou carregando) o valor fica sem nome", () => {
    const off = { ...rules, entrada: { ...rules.entrada, enabled: false } };
    expect(val([c(0)], off, WED)).toEqual([0, ""]);
    expect(val([c(700)], off, WED)).toEqual([700, ""]);
    expect(val([c(0, WED + 86_400_000)], rules, WED)).toEqual([0, ""]);
    expect(val([c(0)], null, WED)).toEqual([0, ""]);
    expect(val([], rules, WED)).toEqual([0, ""]);
    expect(plain(liveValueText(liveValue([c(1500)], off, WED)))).toBe("R$ 15,00");
  });
  it("em frase", () => {
    expect(plain(liveValueText(liveValue([c(0)], rules, WED)))).toBe("R$ 20,00 de entrada");
  });
});

describe("entradas cobertas pelo Passaporte do combo", () => {
  const combo = (qty: number, passports = 1): BillLine => ({ id: `l${++seq}`, kind: "combo", code: 1, name: "Combo", detail: "", qty, unitCents: 9000, passports });
  const [a, b, d] = [c(9000, WED, false, "a"), c(0, WED, false, "b"), c(0, WED, false, "d")];
  it("cobre a da própria comanda; o que sobra só vale na mesma conta", () => {
    expect([...coveredEntradas([a, b, d], { a: [combo(1)] }, [], rules, WED)]).toEqual(["a"]);
    expect([...coveredEntradas([a, b, d], { a: [combo(2)] }, [], rules, WED)]).toEqual(["a"]);
    expect([...coveredEntradas([a, b, d], { a: [combo(2)] }, [{ comandaIds: ["a", "b"], adjustments: [] }], rules, WED)]).toEqual(["a", "b"]);
  });
  it("combo cancelado na conta não cobre; sem combo ou sem regras, nada", () => {
    const l = combo(1);
    const adjustments = [{ id: "x", target: { kind: "linha" as const, lineId: l.id, qty: 1 }, mode: "cancelar" as const, amount: 0, reason: "", byName: "" }];
    expect(coveredEntradas([a], { a: [l] }, [{ comandaIds: ["a"], adjustments }], rules, WED).size).toBe(0);
    expect(coveredEntradas([a], {}, [], rules, WED).size).toBe(0);
    expect(coveredEntradas([a], { a: [l] }, [], null, WED).size).toBe(0);
  });
});
