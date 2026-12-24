import { describe, expect, it } from "vitest";
import { sanitizePayments } from "../contas";
import { DEFAULT_CLOSING_RULES, sanitizeClosingRules } from "../closingRules";
import { rulesSummary } from "../rulesSummary";
import { isStaffPayment, STAFF_METHOD_ID, staffKeysOf, staffMethod, staffMonthKey, staffMonthSummary, withStaffMethod } from "../staffPay";

describe("Descontar do repique (forma de pagamento do consumo da equipe)", () => {
  it("regra desligada por padrão; liga só com true", () => {
    expect(DEFAULT_CLOSING_RULES.staffCharge).toBe(false);
    expect(sanitizeClosingRules({}).staffCharge).toBe(false);
    expect(sanitizeClosingRules({ staffCharge: true }).staffCharge).toBe(true);
    expect(sanitizeClosingRules({ staffCharge: "sim" }).staffCharge).toBe(false);
    expect(rulesSummary(sanitizeClosingRules({ staffCharge: true })).staffCharge).toBe("ligado");
    expect(rulesSummary(sanitizeClosingRules({})).staffCharge).toBe("desligado");
  });

  it("a forma: tipo Outros, sem taxa", () => {
    expect(staffMethod()).toMatchObject({ id: STAFF_METHOD_ID, name: "Descontar do repique", kind: "outro", feeBps: 0, active: true });
  });

  it("entra no fim das formas só com a regra ligada e alguém da equipe ativo", () => {
    const methods = [{ id: "pix", name: "Pix", kind: "pix" as const, feeBps: 0, active: true, order: 0 }];
    expect(withStaffMethod(methods, true, 2).map((m) => m.id)).toEqual(["pix", STAFF_METHOD_ID]);
    expect(withStaffMethod(methods, false, 2)).toBe(methods);
    expect(withStaffMethod(methods, true, 0)).toBe(methods);
  });

  it("o pagamento guarda quem consumiu; em outra forma o campo some", () => {
    const [staff, other] = sanitizePayments([
      { id: "p1", methodId: STAFF_METHOD_ID, methodName: "Descontar do repique", kind: "outro", amountCents: 3000, person: "Ana", staffId: "s1" },
      { id: "p2", methodId: "pix", methodName: "Pix", kind: "pix", amountCents: 100, person: "", staffId: "s1" },
    ]);
    expect(staff).toMatchObject({ staffId: "s1", staffName: "Ana", person: "Ana" });
    expect(isStaffPayment(staff)).toBe(true);
    expect(other).not.toHaveProperty("staffId");
    expect(isStaffPayment(other)).toBe(false);
  });

  it("conta dividida: a parte fica em person e quem consumiu em staffName", () => {
    const [p] = sanitizePayments([{ id: "p1", methodId: STAFF_METHOD_ID, methodName: "Descontar do repique", kind: "outro", amountCents: 3000, person: "Pessoa 2", staffId: "s1", staffName: "Ana" }]);
    expect(p).toMatchObject({ person: "Pessoa 2", staffId: "s1", staffName: "Ana" });
  });

  it("sem a pessoa não conta como consumo da equipe", () => {
    const [p] = sanitizePayments([{ id: "p1", methodId: STAFF_METHOD_ID, methodName: "Descontar do repique", kind: "outro", amountCents: 3000, person: "" }]);
    expect(isStaffPayment(p)).toBe(false);
  });
});

describe("consumo do mês de cada pessoa (aviso ao descontar do repique)", () => {
  const sp = (staffId: string, amountCents: number) => ({ id: staffId + amountCents, methodId: STAFF_METHOD_ID, methodName: "Descontar do repique", kind: "outro" as const, amountCents, receivedCents: null, person: "", staffId, staffName: staffId });
  const pix = { id: "p", methodId: "pix", methodName: "Pix", kind: "pix" as const, amountCents: 500, receivedCents: null, person: "" };

  it("chaves por mês e pessoa (para achar as contas de alguém no mês)", () => {
    expect(staffKeysOf([sp("s1", 1000), pix, sp("s1", 500), sp("s2", 300)], "2026-12-24")).toEqual(["2026-12:s1", "2026-12:s2"]);
    expect(staffKeysOf([pix], "2026-12-24")).toEqual([]);
    expect(staffMonthKey("2026-12", "s1")).toBe("2026-12:s1");
  });

  it("soma o que a pessoa já tem no mês, sem contas de teste nem reabertas", () => {
    const c = (payments: unknown[], over: object = {}) => ({ payments, teste: false, reopenedAt: null, ...over }) as never;
    expect(
      staffMonthSummary([c([sp("s1", 1000), sp("s1", 500)]), c([sp("s1", 700), pix]), c([sp("s1", 9999)], { teste: true }), c([sp("s1", 8888)], { reopenedAt: 1 }), c([sp("s2", 300)])], "s1"),
    ).toEqual({ cents: 2200, contas: 2 });
    expect(staffMonthSummary([], "s1")).toEqual({ cents: 0, contas: 0 });
  });
});
