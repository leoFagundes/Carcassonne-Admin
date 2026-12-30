import { describe, expect, it } from "vitest";
import { billLinesFromOrders } from "../bill";
import { DEFAULT_CLOSING_RULES, sanitizeClosingRules } from "../closingRules";
import { liveLines, liveQty, sanitizeComandaOrder } from "../orders";
import { cancelLineProblem, cancelNoticeJobs, moveLineProblem, planCancel, planMove } from "../lineChanges";

const T = Date.parse("2026-12-11T23:00:00Z");
const item = (key: string, code: number, name: string, unitCents: number, qty = 1, sector = "Bar") => ({ key, kind: "item", refId: key, optionId: "o", code, name, qty, unitCents, addons: [], side: null, notes: "", sector, parts: [] });
const raw = (over: Record<string, unknown> = {}) => ({
  comandaId: "c1",
  number: 1001,
  table: 4,
  treino: false,
  createdAt: T,
  createdBy: "u1",
  waiterName: "Ana",
  totalCents: 3600 + 4500,
  items: [item("a", 10, "Chopp", 1800, 2), item("b", 20, "Pizza", 4500, 1, "Cozinha")],
  printJobIds: ["j1"],
  ...over,
});
const order = (over: Record<string, unknown> = {}) => sanitizeComandaOrder("o1", raw(over));

describe("envio com item cancelado ou transferido", () => {
  it("sem nada: tudo vale e não é transferência", () => {
    const o = order();
    expect(o.canceled).toEqual({});
    expect(o.moved).toEqual({});
    expect(o.transfer).toBeNull();
    expect(liveLines(o).map((l) => l.qty)).toEqual([2, 1]);
  });

  it("lê cancelamentos e transferências e desconta da linha (linha zerada some)", () => {
    const o = order({
      canceled: { a: [{ qty: 1, reason: "Saiu errado", byName: "Gerente", at: T }] },
      moved: { b: [{ qty: 1, toNumber: 1002, toOrderId: "o9", byName: "Caixa", at: T }] },
    });
    expect(o.canceled.a[0]).toEqual({ qty: 1, reason: "Saiu errado", byName: "Gerente", at: T });
    expect(o.moved.b[0].toNumber).toBe(1002);
    expect(liveQty(o, o.items[0])).toBe(1);
    expect(liveQty(o, o.items[1])).toBe(0);
    expect(liveLines(o).map((l) => [l.key, l.qty])).toEqual([["a", 1]]);
  });

  it("lixo no banco não quebra (qtd inválida some, nunca passa da linha)", () => {
    const o = order({ canceled: { a: [{ qty: "x" }, { qty: 9, reason: "r", byName: "G", at: T }], zz: "nada" } });
    expect(o.canceled.a).toHaveLength(1);
    expect(liveQty(o, o.items[0])).toBe(0);
  });

  it("transferência lembra de onde veio", () => {
    const o = order({ transfer: { fromNumber: 1001, fromOrderId: "o0" }, printJobIds: [] });
    expect(o.transfer).toEqual({ fromNumber: 1001, fromOrderId: "o0" });
  });

  it("a conta conta só o que sobrou e marca o que veio de outra comanda", () => {
    const o = order({ canceled: { a: [{ qty: 1, reason: "r", byName: "G", at: T }] } });
    const moved = sanitizeComandaOrder("o9", raw({ items: [item("b", 20, "Pizza", 4500)], transfer: { fromNumber: 1001, fromOrderId: "o1" } }));
    const lines = billLinesFromOrders([o, moved]);
    expect(lines.map((l) => [l.name, l.qty])).toEqual([
      ["Chopp", 1],
      ["Pizza", 1],
      ["Pizza", 1],
    ]);
    expect(lines[2].detail).toContain("veio da 1001");
  });
});

describe("cancelar item", () => {
  const o = order();
  it("o que impede: quantidade fora da linha, sem motivo", () => {
    expect(cancelLineProblem(o, "a", 2, "Saiu errado")).toBeNull();
    expect(cancelLineProblem(o, "a", 3, "Saiu errado")).toBe("Só tem 2 de Chopp para cancelar.");
    expect(cancelLineProblem(o, "a", 0, "Saiu errado")).toBe("Escolha quantos cancelar.");
    expect(cancelLineProblem(o, "a", 1, "  ")).toBe("Diga o motivo do cancelamento.");
    expect(cancelLineProblem(o, "x", 1, "r")).toBe("Esse item não está mais neste envio.");
  });

  it("acrescenta o cancelamento e diz quanto sai da comanda", () => {
    const p = planCancel({ order: o, key: "a", qty: 1, reason: "Saiu errado", byName: "Gerente", now: T });
    expect(p.canceled).toEqual({ a: [{ qty: 1, reason: "Saiu errado", byName: "Gerente", at: T }] });
    expect(p.deltaCents).toBe(-1800);
    expect(p.deltaItems).toBe(-1);
    const again = sanitizeComandaOrder("o1", { ...raw(), canceled: p.canceled });
    expect(cancelLineProblem(again, "a", 2, "r")).toBe("Só tem 1 de Chopp para cancelar.");
  });

  it("aviso no setor: um papel por setor, com CANCELAR em cima e o motivo", () => {
    const jobs = cancelNoticeJobs({ order: o, key: "b", qty: 1, reason: "Cliente desistiu", byName: "Gerente", sectorOrder: ["Bar", "Cozinha"] });
    expect(jobs).toEqual([
      {
        sector: "Cozinha",
        items: [{ qty: 0, name: "*** CANCELAR ***", obs: true }, { qty: 1, name: "Pizza" }],
        notes: "Motivo: Cliente desistiu (Gerente)",
      },
    ]);
  });

  it("item que não imprime não gera aviso", () => {
    const o2 = sanitizeComandaOrder("o2", raw({ items: [item("r", 30, "Refri", 700, 1, "-")] }));
    expect(cancelNoticeJobs({ order: o2, key: "r", qty: 1, reason: "r", byName: "G", sectorOrder: ["Bar"] })).toEqual([]);
  });
});

describe("transferir item", () => {
  const o = order();
  const dest = { id: "c2", number: 1002, table: 7, status: "aberta" as const };
  it("o que impede: mesma comanda, comanda fechada, quantidade", () => {
    expect(moveLineProblem(o, "a", 1, dest)).toBeNull();
    expect(moveLineProblem(o, "a", 1, { ...dest, id: "c1", number: 1001 })).toBe("Escolha outra comanda.");
    expect(moveLineProblem(o, "a", 1, null)).toBe("Digite a comanda que recebe o item.");
    expect(moveLineProblem(o, "a", 5, dest)).toBe("Só tem 2 de Chopp para transferir.");
  });

  it("comanda que não está aberta: abre na mesa informada (como no Lançar)", () => {
    const opening = (number: number, table: number | null) => ({ opening: true as const, number, table });
    expect(moveLineProblem(o, "a", 1, opening(1003, 7))).toBeNull();
    expect(moveLineProblem(o, "a", 1, opening(1003, null))).toBe("A 1003 não está aberta: informe a mesa para abrir.");
    expect(moveLineProblem(o, "a", 1, opening(1003, 0))).toBe("Mesa de 1 a 999.");
    expect(moveLineProblem(o, "a", 1, opening(1001, 7))).toBe("Escolha outra comanda.");
    expect(moveLineProblem(o, "a", 1, opening(0, 7))).toBe("Número de comanda inválido.");
    expect(moveLineProblem(o, "a", 5, opening(1003, 7))).toBe("Só tem 2 de Chopp para transferir.");
  });

  it("marca a saída na origem e monta o envio na comanda de destino (sem imprimir)", () => {
    const p = planMove({ order: o, key: "a", qty: 1, to: dest, toOrderId: "o9", byName: "Caixa", now: T });
    expect(p.moved).toEqual({ a: [{ qty: 1, toNumber: 1002, toOrderId: "o9", byName: "Caixa", at: T }] });
    expect(p.deltaCents).toBe(1800);
    expect(p.deltaItems).toBe(1);
    expect(p.newOrder).toMatchObject({ comandaId: "c2", number: 1002, table: 7, waiterName: "Caixa", totalCents: 1800, printJobIds: [], transfer: { fromNumber: 1001, fromOrderId: "o1" } });
    expect(p.newOrder.items).toEqual([{ ...o.items[0], qty: 1 }]);
  });
});

describe("regras novas (desligadas por padrão)", () => {
  it("aviso de cancelamento e alerta de comanda esquecida começam desligados", () => {
    expect(DEFAULT_CLOSING_RULES.cancelNotice).toBe(false);
    expect(DEFAULT_CLOSING_RULES.idleAlert).toEqual({ enabled: false, minutes: 120 });
    expect(sanitizeClosingRules({}).cancelNotice).toBe(false);
    expect(sanitizeClosingRules({ cancelNotice: true, idleAlert: { enabled: true, minutes: 45 } })).toMatchObject({ cancelNotice: true, idleAlert: { enabled: true, minutes: 45 } });
    expect(sanitizeClosingRules({ idleAlert: { enabled: true, minutes: 3 } }).idleAlert).toEqual({ enabled: true, minutes: 120 });
  });
});
