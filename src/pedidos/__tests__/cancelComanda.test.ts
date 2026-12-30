import { describe, expect, it } from "vitest";
import { DEFAULT_CLOSING_RULES } from "../closingRules";
import { sanitizeConta } from "../contas";
import type { ComandaOrder } from "../orders";
import { cancelComandaDoc, cancelProblem } from "../cancelComanda";

const T = Date.parse("2026-12-11T00:00:00Z"); // quinta: entrada R$ 25
const comanda = { id: "c1", number: 1002, table: 42, openedAt: T, treino: true, orderCount: 2 };
const order = (id: string, items: unknown[]) => ({ id, items }) as unknown as ComandaOrder;
const item = (key: string, code: number, name: string, unitCents: number, qty = 1) => ({ key, kind: "item", refId: key, optionId: "o", code, name, qty, unitCents, addons: [], side: null, notes: "", sector: "Bar", parts: [] });
const ORDERS = [order("o1", [item("a", 10, "Chopp", 1800, 2)]), order("o2", [item("b", 20, "Pizza", 4500)])];

describe("cancelar comanda", () => {
  it("vira conta de R$ 0: todo item e a entrada cancelados, com o motivo; sem pagamento e sem serviço", () => {
    const doc = cancelComandaDoc({ comanda, orders: ORDERS, rules: DEFAULT_CLOSING_RULES, reason: "Cliente desistiu", byName: "Gerente", now: T });
    expect(doc.totalCents).toBe(0);
    expect(doc.payments).toEqual([]);
    expect(doc.numbers).toEqual([1002]);
    expect(doc.canceled).toEqual({ reason: "Cliente desistiu" });
    expect(doc.rows.length).toBeGreaterThan(0);
    expect(doc.rows.every((r) => r.adjust === "cancelar" && r.netCents === 0)).toBe(true);
    expect(doc.rows.reduce((s, r) => s + r.grossCents, 0)).toBe(1800 * 2 + 4500 + 2500);
    expect(doc.adjustments.every((a) => a.mode === "cancelar" && a.byName === "Gerente" && a.reason === "Comanda cancelada: Cliente desistiu")).toBe(true);
  });

  it("combo com Passaporte: o combo e a entrada também ficam cancelados", () => {
    const combo = { ...item("c", 900, "CarcaPromo", 7200), kind: "combo", parts: [{ slotId: "e", label: "Passaporte", qty: 1, itemId: null, optionId: null, name: "Passaporte", sector: null }] };
    const doc = cancelComandaDoc({ comanda, orders: [order("o1", [combo])], rules: DEFAULT_CLOSING_RULES, reason: "Cliente desistiu", byName: "G", now: T });
    expect(doc.rows.map((r) => [r.type, r.adjust, r.netCents])).toEqual([["item", "cancelar", 0], ["entrada", "cancelar", 0]]);
  });

  it("a marca de cancelada volta igual do banco (e conta normal não tem)", () => {
    const doc = cancelComandaDoc({ comanda, orders: ORDERS, rules: DEFAULT_CLOSING_RULES, reason: "Aberta por engano", byName: "G", now: T });
    expect(sanitizeConta("x", JSON.parse(JSON.stringify(doc))).canceled).toEqual({ reason: "Aberta por engano" });
    expect(sanitizeConta("y", { ...JSON.parse(JSON.stringify(doc)), canceled: undefined }).canceled).toBeNull();
  });

  it("comanda sem nada lançado também cancela (só a entrada)", () => {
    const doc = cancelComandaDoc({ comanda, orders: [], rules: DEFAULT_CLOSING_RULES, reason: "Aberta por engano", byName: "G", now: T });
    expect(doc.totalCents).toBe(0);
  });

  it("o que impede: motivo vazio, número digitado errado, conta junta com outra comanda", () => {
    const ok = { reason: "Cliente desistiu", typed: "1002", number: 1002, joinedWith: [] as number[] };
    expect(cancelProblem(ok)).toBeNull();
    expect(cancelProblem({ ...ok, reason: "  " })).toBe("Diga o motivo do cancelamento.");
    expect(cancelProblem({ ...ok, typed: "1003" })).toBe("Digite 1002 para confirmar.");
    expect(cancelProblem({ ...ok, joinedWith: [1006] })).toBe("Esta comanda está numa conta junta com 1006: separe no fechamento antes de cancelar.");
  });
});
