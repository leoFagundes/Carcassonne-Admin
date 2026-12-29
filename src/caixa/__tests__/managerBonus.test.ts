import { describe, expect, it } from "vitest";
import { managerBonus, resolveManagerBonus } from "../calc";
import { DEFAULT_MANAGER_BONUS, sanitizeCashMonth, sanitizeManagerBonus } from "../defaults";
import type { CashManagerBonus } from "../types";

// Mês com R$ 80.000 de arrecadação, R$ 78.500 de líquido e R$ 72.000 de venda; meta de R$ 70.000
const month = { total: 8_000_000, net: 7_850_000, sales: 7_200_000, goal: 7_000_000 };
const rule = (r: Partial<CashManagerBonus> = {}): CashManagerBonus => ({ bps: 100, base: "total", managers: 2, requireGoal: false, ...r });

describe("bônus do gerente", () => {
  it("1% da arrecadação dividido entre 2 gerentes, independente da meta", () => {
    expect(managerBonus({ ...month, goal: 0 }, rule())).toEqual({ base: 8_000_000, total: 80_000, each: 40_000, status: "livre", paid: 80_000, paidEach: 40_000 });
  });

  it("usa a base escolhida: líquido ou venda", () => {
    expect(managerBonus(month, rule({ base: "net", managers: 1 })).total).toBe(78_500);
    expect(managerBonus(month, rule({ bps: 150, base: "sales", managers: 3 }))).toMatchObject({ base: 7_200_000, total: 108_000, each: 36_000 });
  });

  it("arredonda ao centavo e não fica negativo", () => {
    expect(managerBonus({ total: 10_001, net: 0, sales: 0, goal: 0 }, rule({ managers: 3 })).each).toBe(33);
    expect(managerBonus({ total: -500, net: 0, sales: 0, goal: 0 }, rule()).total).toBe(0);
  });

  it("só batendo a meta: paga com a venda na meta, zera abaixo dela ou sem meta", () => {
    const r = rule({ requireGoal: true });
    expect(managerBonus(month, r)).toMatchObject({ status: "batida", paid: 80_000, paidEach: 40_000 });
    expect(managerBonus({ ...month, goal: 7_200_000 }, r).status).toBe("batida");
    expect(managerBonus({ ...month, goal: 9_000_000 }, r)).toMatchObject({ status: "nao-batida", total: 80_000, paid: 0, paidEach: 0 });
    expect(managerBonus({ ...month, goal: 0 }, r)).toMatchObject({ status: "sem-meta", paid: 0 });
  });

  it("regra geral em todos os meses; mês travado fica com a regra guardada", () => {
    const kept = rule({ bps: 200, base: "sales", managers: 1 });
    const general = rule({ bps: 50, base: "net", managers: 3 });
    expect(resolveManagerBonus({ locked: true, managerBonus: kept }, general, DEFAULT_MANAGER_BONUS)).toEqual({ rule: kept, source: "travado" });
    // Destravado (mesmo com uma regra antiga no documento): segue a geral
    expect(resolveManagerBonus({ managerBonus: kept }, general, DEFAULT_MANAGER_BONUS)).toEqual({ rule: general, source: "geral" });
    expect(resolveManagerBonus({ locked: true }, general, DEFAULT_MANAGER_BONUS)).toEqual({ rule: general, source: "geral" });
    expect(resolveManagerBonus({}, null, DEFAULT_MANAGER_BONUS)).toEqual({ rule: DEFAULT_MANAGER_BONUS, source: "inicial" });
  });

  it("lê do banco só regras válidas; regra antiga sem a opção da meta vale sempre", () => {
    expect(sanitizeManagerBonus({ bps: 100, base: "total", managers: 2 })).toEqual(rule());
    expect(sanitizeManagerBonus({ bps: 100, base: "total", managers: 2, requireGoal: true })).toEqual(rule({ requireGoal: true }));
    expect(sanitizeManagerBonus({ bps: 100, base: "lucro", managers: 2 })).toBeNull();
    expect(sanitizeManagerBonus({ bps: 100, base: "total", managers: 0 })).toBeNull();
    expect(sanitizeManagerBonus({ bps: 20000, base: "total", managers: 2 })).toBeNull();
    expect(sanitizeManagerBonus(undefined)).toBeNull();
    expect(sanitizeCashMonth({ goal: 100, managerBonus: { bps: 100, base: "net", managers: 2 } }).managerBonus).toEqual(rule({ base: "net" }));
    expect(sanitizeCashMonth({ goal: 100, managerBonus: { bps: "x" } }).managerBonus).toBeUndefined();
  });
});
