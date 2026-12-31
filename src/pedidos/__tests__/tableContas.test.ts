import { describe, expect, it } from "vitest";
import type { BillResult } from "../bill";
import type { PendingConta } from "../pendingConta";
import { carryIn, groupIds, hasExtras, initialAssign, lockedIds, normalizeAssign, planGroups, ruleNotes, trimState, withContaMates, withCortesias } from "../tableContas";

const pend = (id: string, comandaIds: string[], extra: Partial<PendingConta> = {}): PendingConta => ({
  id,
  treino: false,
  comandaIds,
  numbers: comandaIds.map((_, i) => 1001 + i),
  tables: [42],
  options: { service: true, autoCombos: true, consumo: true, skipCombos: [] },
  adjustments: [],
  split: { mode: "livre", people: 2, owners: {}, moves: {} },
  payments: [],
  printed: { totalCents: 0, serviceCents: 0, contaDiscountCents: 0, rows: [], byName: "", orderCounts: {} },
  printedAt: null,
  ...extra,
});

const IDS = ["a", "b", "c", "d", "e"]; // 1001…1005 da mesa 42

describe("contas da mesa: como começa", () => {
  it("sem conta junta: a mesa toda na conta 1", () => {
    expect(initialAssign(IDS, [])).toEqual([0, 0, 0, 0, 0]);
  });
  it("conta junta existente fica junta; as soltas vão juntas na primeira conta delas", () => {
    expect(initialAssign(IDS, [pend("p1", ["c", "d"])])).toEqual([0, 0, 1, 1, 0]);
    expect(initialAssign(IDS, [pend("p1", ["a", "b"])])).toEqual([0, 0, 1, 1, 1]);
  });
  it("conta de uma comanda só (impressa sozinha) fica sozinha", () => {
    expect(initialAssign(IDS, [pend("p1", ["e"], { printedAt: 1 })])).toEqual([0, 0, 0, 0, 1]);
  });
});

describe("organizar: quem vem junto", () => {
  it("as da mesma conta e as outras contas do grupo; conta de fora não", () => {
    const list = [pend("p1", ["a", "b"], { grupo: "G", grupoN: 1 }), pend("p2", ["c"], { grupo: "G", grupoN: 2 }), pend("p3", ["d", "e"])];
    expect(withContaMates(["b"], list)).toEqual(["b", "a", "c"]);
    expect(withContaMates(["d"], list)).toEqual(["d", "e"]);
    expect(withContaMates(["x"], list)).toEqual(["x"]);
  });
});

describe("contas da mesa: números das contas", () => {
  it("renumera na ordem em que aparecem, sem buracos", () => {
    expect(normalizeAssign([2, 2, 0, 5])).toEqual([0, 0, 1, 2]);
    expect(normalizeAssign([])).toEqual([]);
  });
  it("agrupa os ids por conta", () => {
    expect(groupIds(IDS, [0, 0, 0, 1, 2])).toEqual([["a", "b", "c"], ["d"], ["e"]]);
  });
});

describe("contas da mesa: o que muda no banco", () => {
  it("grupo herda a conta com mais comandas em comum; igual quando são as mesmas", () => {
    const p1 = pend("p1", ["a", "b"]);
    const { plans, drop } = planGroups([["a", "b", "c"], ["d"], ["e"]], [p1]);
    expect(plans.map((p) => [p.ids, p.pending?.id ?? null, p.status])).toEqual([
      [["a", "b", "c"], "p1", "muda"],
      [["d"], null, "nova"],
      [["e"], null, "nova"],
    ]);
    expect(drop).toEqual([]);
    expect(planGroups([["a", "b"]], [p1]).plans[0].status).toBe("igual");
  });
  it("uma conta serve um grupo só", () => {
    const { plans } = planGroups([["a"], ["b"]], [pend("p1", ["a", "b"])]);
    expect(plans.map((p) => p.pending?.id ?? null)).toEqual(["p1", null]);
  });
  it("conta antiga que nenhum grupo herdou é apagada", () => {
    const old = pend("old", ["c", "d"]);
    const { plans, drop } = planGroups([["a", "c"], ["b", "d"]], [pend("p1", ["a", "b"]), old]);
    expect(plans.map((p) => p.pending?.id ?? null)).toEqual(["p1", "old"]);
    expect(drop).toEqual([]);
    const spread = planGroups([["a"], ["b"], ["c"], ["d"]], [pend("p1", ["a", "b"]), old]);
    expect(spread.plans.map((p) => p.pending?.id ?? null)).toEqual(["p1", null, "old", null]);
    expect(planGroups([["a", "b", "c", "d"]], [pend("p1", ["a", "b"]), old]).drop.map((p) => p.id)).toEqual(["old"]);
  });
  it("desfazer: a conta volta para o grupo com as comandas de antes, mesmo no empate", () => {
    const now = pend("p1", ["c", "a"]);
    expect(planGroups([["c"], ["a"]], [now]).plans.map((p) => p.pending?.id ?? null)).toEqual(["p1", null]);
    expect(planGroups([["c"], ["a"]], [now], [pend("p1", ["a"])]).plans.map((p) => p.pending?.id ?? null)).toEqual([null, "p1"]);
  });
  it("conta com pagamento lançado trava as comandas dela", () => {
    const pay = { id: "x", methodId: "pix", methodName: "Pix", kind: "pix", amountCents: 1000 } as unknown as PendingConta["payments"][number];
    expect([...lockedIds([pend("p1", ["a", "b"], { payments: [pay] }), pend("p2", ["c", "d"])])]).toEqual(["a", "b"]);
  });
});

describe("contas da mesa: o que a conta leva quando muda", () => {
  it("sem conta antiga: o padrão do fechamento", () => {
    expect(trimState(null, ["a"], new Set())).toEqual({
      options: { service: true, autoCombos: true, consumo: true, skipCombos: [] },
      adjustments: [],
      split: { mode: "livre", people: 2, owners: {}, moves: {} },
      payments: [],
    });
  });
  it("tira o que era das comandas que saíram e volta a divisão para livre", () => {
    const p = pend("p1", ["a", "b"], {
      options: {
        service: false,
        autoCombos: true,
        addedLines: [
          { id: "x1", comandaId: "a", code: 0, name: "Gelo", detail: "", qty: 1, unitCents: 100, byName: "" },
          { id: "x2", comandaId: "b", code: 0, name: "Copo", detail: "", qty: 1, unitCents: 100, byName: "" },
        ],
      },
      adjustments: [
        { id: "j1", target: { kind: "entrada", comandaId: "b" }, mode: "cortesia", amount: 0, reason: "niver", byName: "" },
        { id: "j2", target: { kind: "linha", lineId: "Lb", qty: 1 }, mode: "valor", amount: 500, reason: "", byName: "" },
        { id: "j3", target: { kind: "entrada", comandaId: "a" }, mode: "cortesia", amount: 0, reason: "niver", byName: "" },
        { id: "j4", target: { kind: "conta" }, mode: "percentual", amount: 1000, reason: "", byName: "" },
      ] as PendingConta["adjustments"],
      split: { mode: "comanda", people: 2, owners: { r1: [0] }, moves: { Lb: { a: 1 } } },
    });
    const t = trimState(p, ["a"], new Set(["Lb"]));
    expect(t.adjustments.map((a) => a.id)).toEqual(["j3", "j4"]);
    expect(t.options.service).toBe(false);
    expect(t.options.addedLines?.map((l) => l.id)).toEqual(["x1"]);
    expect(t.split).toEqual({ mode: "livre", people: 2, owners: {}, moves: {} });
  });
  it("só entrou comanda: quem paga o quê continua", () => {
    const split = { mode: "igual" as const, people: 5, owners: {}, moves: {} };
    expect(trimState(pend("p1", ["a", "b"], { split }), ["a", "b", "c"], new Set()).split).toEqual(split);
  });
  it("saiu comanda de conta com item dividido: as outras trocas continuam", () => {
    const shared = [{ id: "s", dir: "out" as const, key: "k", lineId: null, comandaId: "a", number: 1001, ownW: 1, to: [{ comandaId: "z", number: 9, w: 1, cents: 1, serviceBaseCents: 0 }] }];
    const p = pend("p1", ["a", "b", "c"], { options: { service: true, autoCombos: true, shared }, split: { mode: "comanda", people: 2, owners: {}, moves: { L1: { a: 1, b: 1 }, L2: { c: 1 }, Lc: { a: 1 } } } });
    expect(trimState(p, ["a", "b"], new Set(["Lc"])).split).toEqual({ mode: "comanda", people: 2, owners: {}, moves: { L1: { a: 1, b: 1 } } });
  });
  it("mesmas comandas: fica tudo como estava", () => {
    const p = pend("p1", ["a", "b"], { split: { mode: "comanda", people: 2, owners: {}, moves: { L: { a: 1 } } } });
    expect(trimState(p, ["b", "a"], new Set()).split).toEqual(p.split);
  });
});

describe("contas da mesa: o que a comanda leva quando muda de conta", () => {
  const adj = (id: string, target: PendingConta["adjustments"][number]["target"], mode: "cortesia" | "valor" = "cortesia") => ({ id, target, mode, amount: 0, reason: "", byName: "" });
  const from = pend("p1", ["a", "b"], {
    options: {
      service: true,
      autoCombos: true,
      addedLines: [{ id: "x2", comandaId: "b", code: 0, name: "Copo", detail: "", qty: 1, unitCents: 100, byName: "" }],
      manualCombos: [{ id: "m1", combo: { id: "c", name: "Promo", priceCents: 1, active: true, slots: [] }, picks: [{ slotId: "s", lineId: "Lb", comandaId: "b" }] }],
    },
    adjustments: [adj("j1", { kind: "linha", lineId: "Lb", qty: 1 }), adj("j2", { kind: "entrada", comandaId: "b" }), adj("j3", { kind: "linha", lineId: "La", qty: 1 }), adj("j4", { kind: "conta" }, "valor")],
  });

  it("a b foi para uma conta nova: leva a cortesia do item, a da entrada, o item posto e o combo montado com ela", () => {
    const t = carryIn(trimState(null, ["b"], new Set()), ["b"], new Set(["Lb"]), [from], null);
    expect(t.adjustments.map((a) => a.id)).toEqual(["j1", "j2"]);
    expect(t.options.addedLines?.map((l) => l.id)).toEqual(["x2"]);
    expect(t.options.manualCombos?.map((m) => m.id)).toEqual(["m1"]);
    expect(hasExtras(t)).toBe(true);
  });

  it("a conta de origem não traz de volta; sem nada de outra conta, fica igual", () => {
    const own = trimState(from, ["a"], new Set(["Lb"]));
    expect(carryIn(own, ["a"], new Set(["La"]), [from], from)).toBe(own);
    expect(hasExtras(trimState(null, ["a"], new Set()))).toBe(false);
  });

  it("cortesias escolhidas por comanda trocam as dela; o resto fica", () => {
    const list = [adj("j1", { kind: "linha", lineId: "Lb", qty: 1 }), adj("j3", { kind: "linha", lineId: "La", qty: 1 }), adj("j5", { kind: "linha", lineId: "Lb2", qty: 1 }, "valor")];
    const lines = (id: string) => new Set(id === "b" ? ["Lb", "Lb2"] : ["La"]);
    const out = withCortesias(list, { b: [adj("n1", { kind: "linha", lineId: "Lb2", qty: 2 })] }, lines);
    expect(out.map((a) => a.id)).toEqual(["j3", "j5", "n1"]);
    expect(withCortesias(list, {}, lines)).toBe(list);
  });
});

describe("contas da mesa: o que a regra pôs na conta", () => {
  it("combos automáticos e desconto de consumo, sem repetir", () => {
    const row = (type: "item" | "combo", label: string, manual = false) => ({ type, label, manual }) as unknown as BillResult["rows"][number];
    const bill = { rows: [row("item", "Chopp"), row("combo", "CarcaPromo"), row("combo", "CarcaPromo"), row("combo", "Do gerente", true)], consumo: { applied: 1 } } as unknown as BillResult;
    expect(ruleNotes(bill)).toEqual(["CarcaPromo", "desconto de consumo"]);
    expect(ruleNotes({ rows: [], consumo: { applied: 0 } } as unknown as BillResult)).toEqual([]);
    const r = (x: object) => x as unknown as BillResult["rows"][number];
    const b2 = { rows: [r({ type: "entrada", auto: "aniversariante", qty: 1 }), r({ type: "item", qty: 2, adjustment: { mode: "cortesia" } })], consumo: { applied: 0 } } as unknown as BillResult;
    expect(ruleNotes(b2)).toEqual(["aniversariante", "2 cortesias"]);
  });
});
