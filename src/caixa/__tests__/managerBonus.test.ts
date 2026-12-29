import { describe, expect, it } from "vitest";
import { managerBonus, resolveManagerBonus } from "../calc";
import { DEFAULT_MANAGER_BONUS, sanitizeCashMonth, sanitizeManagerBonus } from "../defaults";

// Mês com R$ 80.000 de arrecadação, R$ 78.500 de líquido e R$ 72.000 de venda
const month = { total: 8_000_000, net: 7_850_000, sales: 7_200_000 };

describe("bônus do gerente", () => {
  it("1% da arrecadação dividido entre 2 gerentes", () => {
    expect(managerBonus(month, { bps: 100, base: "total", managers: 2 })).toEqual({ base: 8_000_000, total: 80_000, each: 40_000 });
  });

  it("usa a base escolhida: líquido ou venda", () => {
    expect(managerBonus(month, { bps: 100, base: "net", managers: 1 }).total).toBe(78_500);
    expect(managerBonus(month, { bps: 150, base: "sales", managers: 3 })).toEqual({ base: 7_200_000, total: 108_000, each: 36_000 });
  });

  it("arredonda ao centavo e não fica negativo", () => {
    expect(managerBonus({ total: 10_001, net: 0, sales: 0 }, { bps: 100, base: "total", managers: 3 }).each).toBe(33);
    expect(managerBonus({ total: -500, net: 0, sales: 0 }, { bps: 100, base: "total", managers: 2 }).total).toBe(0);
  });

  it("regra do mês vale; sem ela, a última salva; sem nenhuma, a inicial", () => {
    const own = { bps: 200, base: "sales" as const, managers: 1 };
    const saved = { bps: 50, base: "net" as const, managers: 3 };
    expect(resolveManagerBonus(own, saved, DEFAULT_MANAGER_BONUS)).toEqual({ rule: own, source: "mes" });
    expect(resolveManagerBonus(undefined, saved, DEFAULT_MANAGER_BONUS)).toEqual({ rule: saved, source: "ultima" });
    expect(resolveManagerBonus(undefined, null, DEFAULT_MANAGER_BONUS)).toEqual({ rule: DEFAULT_MANAGER_BONUS, source: "inicial" });
  });

  it("lê do banco só regras válidas", () => {
    expect(sanitizeManagerBonus({ bps: 100, base: "total", managers: 2 })).toEqual({ bps: 100, base: "total", managers: 2 });
    expect(sanitizeManagerBonus({ bps: 100, base: "lucro", managers: 2 })).toBeNull();
    expect(sanitizeManagerBonus({ bps: 100, base: "total", managers: 0 })).toBeNull();
    expect(sanitizeManagerBonus({ bps: 20000, base: "total", managers: 2 })).toBeNull();
    expect(sanitizeManagerBonus(undefined)).toBeNull();
    expect(sanitizeCashMonth({ goal: 100, managerBonus: { bps: 100, base: "net", managers: 2 } }).managerBonus).toEqual({ bps: 100, base: "net", managers: 2 });
    expect(sanitizeCashMonth({ goal: 100, managerBonus: { bps: "x" } }).managerBonus).toBeUndefined();
  });
});
