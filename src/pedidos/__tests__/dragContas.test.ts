import { describe, expect, it } from "vitest";
import { NEW_GRUPO, moveOptions, planDrop, scopeCalls, type DragItem, type DropTarget, type Scope } from "../dragContas";
import type { PendingConta } from "../pendingConta";

const pend = (id: string, comandaIds: string[], extra: Partial<PendingConta> = {}): PendingConta => ({
  id,
  treino: false,
  comandaIds,
  numbers: comandaIds.map((x) => NUM[x]),
  tables: [1],
  options: { service: true, autoCombos: true, consumo: true, skipCombos: [] },
  adjustments: [],
  split: { mode: "livre", people: 2, owners: {}, moves: {} },
  payments: [],
  printed: { totalCents: 0, serviceCents: 0, contaDiscountCents: 0, rows: [], byName: "", orderCounts: {} },
  printedAt: null,
  ...extra,
});

// Mesa 1: a+b (conta junta) e c solta. Mesa 2: d e e soltas. Mesa 3: separada em 2 contas (f | g+h).
const NUM: Record<string, number> = { a: 1001, b: 1002, c: 1003, d: 2001, e: 2002, f: 3001, g: 3002, h: 3003 };
const TABLE: Record<string, number> = { a: 1, b: 1, c: 1, d: 2, e: 2, f: 3, g: 3, h: 3 };
const open = Object.keys(NUM).map((id) => ({ id, number: NUM[id], table: TABLE[id] }));
const pAB = pend("pAB", ["a", "b"]);
const g1 = pend("g1", ["f"], { grupo: "G", grupoN: 1 });
const g2 = pend("g2", ["g", "h"], { grupo: "G", grupoN: 2 });
const base = [pAB, g1, g2];

const drop = (item: DragItem, target: DropTarget, pendings = base) => planDrop(item, target, { open, pendings });
const com = (id: string): DragItem => ({ kind: "comanda", id });
/** O arranjo como texto, para comparar fácil: "G: f+d | g+h" e "-: a+b+c". */
const show = (scopes: Scope[]) => scopes.map((s) => `${s.grupo ?? "-"}: ${s.groups.map((g) => g.join("+")).join(" | ")}`);
const ok = (r: ReturnType<typeof planDrop>) => {
  if (!r.ok) throw new Error(`recusou: ${r.reason}`);
  return r;
};

describe("arrastar: juntar", () => {
  it("comanda solta sobre outra solta: viram uma conta", () => {
    const r = ok(drop(com("c"), { kind: "comanda", id: "d" }));
    expect(show(r.after)).toEqual(["-: d+c"]);
    expect(r.label).toBe("Juntar com a 2001");
    expect(r.message).toBe("1003 e 2001 viraram uma conta.");
  });

  it("comanda sobre uma comanda de conta junta: entra na conta", () => {
    const r = ok(drop(com("c"), { kind: "comanda", id: "a" }));
    expect(show(r.after)).toEqual(["-: a+b+c"]);
    expect(r.label).toBe("Juntar na conta de 1001 + 1002");
    expect(r.message).toBe("A 1003 entrou na conta de 1001 + 1002.");
  });

  it("guarda o arranjo de antes (para desfazer)", () => {
    const r = ok(drop(com("c"), { kind: "comanda", id: "a" }));
    expect(show(r.before)).toEqual(["-: a+b | c"]);
  });

  it("comanda de uma conta junta para outra: sai de uma e entra na outra", () => {
    const pDE = pend("pDE", ["d", "e"]);
    const r = ok(drop(com("a"), { kind: "conta", pendingId: "pDE" }, [...base, pDE]));
    expect(show(r.after)).toEqual(["-: b | d+e+a"]);
  });
});

describe("arrastar: separar", () => {
  it("faixa de separar: sai da conta junta", () => {
    const r = ok(drop(com("a"), { kind: "sozinha" }));
    expect(show(r.after)).toEqual(["-: b | a"]);
    expect(r.message).toBe("A 1001 saiu da conta.");
  });

  it("comanda já sozinha: nada a fazer", () => {
    expect(drop(com("c"), { kind: "sozinha" })).toMatchObject({ ok: false });
  });
});

describe("arrastar: mesa separada em contas", () => {
  it("passa para outra conta da mesa (a que ficou vazia some; com uma conta só, deixa de ser separada)", () => {
    const r = ok(drop(com("f"), { kind: "conta", pendingId: "g2" }));
    expect(show(r.after)).toEqual(["-: g+h+f"]);
  });

  it("nova conta da mesa", () => {
    const r = ok(drop(com("h"), { kind: "nova", grupo: "G" }));
    expect(show(r.after)).toEqual(["G: f | g | h"]);
    expect(r.label).toBe("Nova conta");
    expect(r.message).toBe("A 3003 virou a Conta 3.");
  });

  it("comanda de fora entra numa das contas e passa a ser da mesa separada", () => {
    const r = ok(drop(com("d"), { kind: "conta", pendingId: "g1" }));
    expect(show(r.after)).toEqual(["G: f+d | g+h"]);
    expect(r.label).toBe("Passar para a Conta 1");
  });

  it("fora (faixa de separar): sai do grupo", () => {
    const r = ok(drop(com("g"), { kind: "sozinha" }));
    expect(show(r.after)).toEqual(["G: f | h", "-: g"]);
    expect(r.label).toBe("Separar do grupo");
    expect(r.message).toBe("A 3002 saiu do grupo.");
  });

  it("fora, sozinha na conta do grupo: sai do grupo (que fica com uma conta e deixa de ser grupo)", () => {
    const r = ok(drop(com("f"), { kind: "sozinha" }));
    expect(show(r.after)).toEqual(["-: f | g+h"]);
  });

  it("no grupo maior (fora das contas), já sozinha: nada muda", () => {
    expect(drop(com("f"), { kind: "nova", grupo: "G" })).toMatchObject({ ok: false });
  });
});

describe("arrastar: mesas", () => {
  it("mesa sobre mesa: uma conta só com tudo", () => {
    const r = ok(drop({ kind: "mesa", table: 2 }, { kind: "mesa", table: 1 }));
    expect(show(r.after)).toEqual(["-: a+b+c+d+e"]);
    expect(r.label).toBe("Juntar a mesa 2 com a mesa 1");
    expect(r.message).toBe("Mesas 2 e 1 viraram uma conta.");
  });

  it("comanda sobre o cartão de outra mesa: entra na conta da mesa", () => {
    const r = ok(drop(com("d"), { kind: "mesa", table: 1 }));
    expect(show(r.after)).toEqual(["-: a+b+c+d"]);
    expect(r.label).toBe("Juntar à mesa 1");
  });

  it("mesa separada em contas não junta inteira (nem recebe mesa inteira)", () => {
    expect(drop({ kind: "mesa", table: 1 }, { kind: "mesa", table: 3 })).toMatchObject({ ok: false, reason: expect.stringContaining("separada") });
    expect(drop({ kind: "mesa", table: 3 }, { kind: "mesa", table: 1 })).toMatchObject({ ok: false, reason: expect.stringContaining("separada") });
    expect(drop(com("c"), { kind: "mesa", table: 3 })).toMatchObject({ ok: false, reason: expect.stringContaining("separada") });
  });

  it("a mesa dela mesma: nada a fazer", () => {
    expect(drop(com("c"), { kind: "mesa", table: 1 })).toMatchObject({ ok: false });
    expect(drop({ kind: "mesa", table: 1 }, { kind: "mesa", table: 1 })).toMatchObject({ ok: false });
  });
});

describe("arrastar: o que não aceita", () => {
  it("conta com pagamento lançado (origem ou destino)", () => {
    const paid = [{ ...pAB, payments: [{ id: "x", method: "pix", amountCents: 100, at: 0, byName: "", payer: "" }] } as unknown as PendingConta, g1, g2];
    expect(drop(com("c"), { kind: "comanda", id: "a" }, paid)).toMatchObject({ ok: false, reason: expect.stringContaining("pagamento") });
    expect(drop(com("a"), { kind: "sozinha" }, paid)).toMatchObject({ ok: false, reason: expect.stringContaining("pagamento") });
  });

  it("a própria conta", () => {
    expect(drop(com("a"), { kind: "comanda", id: "b" })).toMatchObject({ ok: false, reason: "Já está nesta conta." });
    expect(drop(com("a"), { kind: "comanda", id: "a" })).toMatchObject({ ok: false });
  });

  it("mais de 10 comandas numa conta", () => {
    const many = Array.from({ length: 10 }, (_, i) => `m${i}`);
    const big = pend("big", many);
    const o = [...open, ...many.map((id, i) => ({ id, number: 5000 + i, table: 5 }))];
    expect(planDrop(com("c"), { kind: "conta", pendingId: "big" }, { open: o, pendings: [...base, big] })).toMatchObject({ ok: false, reason: expect.stringContaining("10") });
  });
});

describe("arrastar: conta impressa", () => {
  it("avisa as contas impressas que mudam", () => {
    const printed = [{ ...pAB, printedAt: 5 }, g1, g2];
    expect(ok(drop(com("c"), { kind: "comanda", id: "a" }, printed)).printed).toEqual([[1001, 1002]]);
    expect(ok(drop(com("c"), { kind: "comanda", id: "d" }, printed)).printed).toEqual([]);
  });
});

describe("arrastar: gravação", () => {
  it("um planGroups para tudo, uma chamada por grupo", () => {
    const r = ok(drop(com("d"), { kind: "conta", pendingId: "g1" }));
    const { calls, drop: gone } = scopeCalls(r.after, base);
    expect(calls.map((c) => [c.grupo, c.plans.map((p) => `${p.ids.join("+")}:${p.status}:${p.pending?.id ?? ""}`)])).toEqual([["G", ["f+d:muda:g1", "g+h:igual:g2"]]]);
    expect(gone).toEqual([]);
  });

  it("grupo com uma conta só grava sem grupo; conta que sumiu vai para apagar", () => {
    const r = ok(drop(com("f"), { kind: "conta", pendingId: "g2" }));
    const { calls, drop: gone } = scopeCalls(r.after, base);
    expect(calls.map((c) => c.grupo)).toEqual([null]);
    expect(gone.map((p) => p.id)).toEqual(["g1"]);
  });

  it("desfazer: o arranjo de antes volta com o grupo", () => {
    const r = ok(drop(com("f"), { kind: "conta", pendingId: "g2" }));
    expect(show(r.before)).toEqual(["G: f | g+h"]);
  });
});

describe("arrastar: subconta dentro da conta", () => {
  const pABC = pend("pABC", ["a", "b", "c"]);
  it("comanda sobre outra da mesma conta (3+): as duas viram uma conta dentro do grupo, o resto continua junto", () => {
    const r = ok(drop(com("c"), { kind: "comanda", id: "b" }, [pABC, g1, g2]));
    expect(show(r.after)).toEqual([`${NEW_GRUPO}: a | b+c`]);
    expect(r.label).toBe("Formar uma conta com a 1002");
    expect(r.message).toBe("1003 e 1002 viraram a Conta 2.");
  });

  it("dentro de uma conta do grupo também (fica no mesmo grupo)", () => {
    const g2big = pend("g2", ["g", "h", "e"], { grupo: "G", grupoN: 2 });
    const r = ok(drop(com("e"), { kind: "comanda", id: "h" }, [pAB, g1, g2big]));
    expect(show(r.after)).toEqual(["G: f | g | h+e"]);
    expect(r.message).toBe("2002 e 3003 viraram a Conta 3.");
  });

  it("conta de duas: já estão juntas", () => {
    expect(drop(com("a"), { kind: "comanda", id: "b" })).toMatchObject({ ok: false, reason: "Já está nesta conta." });
  });
});

describe("arrastar: cartão com mesas juntas", () => {
  const o = [...open, { id: "x", number: 4001, table: 4 }];
  const d2 = (item: DragItem, target: DropTarget) => planDrop(item, target, { open: o, pendings: base });
  it("comanda sobre o cartão das mesas 1 + 2: entra numa conta com as duas", () => {
    const r = ok(d2(com("x"), { kind: "mesa", table: 1, tables: [1, 2] }));
    expect(show(r.after)).toEqual(["-: a+b+c+d+e+x"]);
    expect(r.label).toBe("Juntar às mesas 1 + 2");
    expect(r.message).toBe("A 4001 entrou na conta das mesas 1 + 2.");
  });
  it("cartão das mesas 1 + 2 sobre a mesa 4", () => {
    const r = ok(d2({ kind: "mesa", table: 1, tables: [1, 2] }, { kind: "mesa", table: 4 }));
    expect(show(r.after)).toEqual(["-: x+a+b+c+d+e"]);
    expect(r.label).toBe("Juntar as mesas 1 + 2 com a mesa 4");
    expect(r.message).toBe("Mesas 1, 2 e 4 viraram uma conta.");
  });
  it("comanda de uma das mesas do cartão: já é dele", () => {
    expect(d2(com("d"), { kind: "mesa", table: 1, tables: [1, 2] })).toMatchObject({ ok: false, reason: "Já é desta mesa." });
    expect(d2({ kind: "mesa", table: 2 }, { kind: "mesa", table: 1, tables: [1, 2] })).toMatchObject({ ok: false });
  });
});

describe("arrastar: mesa sobre uma conta", () => {
  it("as comandas da mesa entram na conta (texto no plural)", () => {
    const r = ok(drop({ kind: "mesa", table: 2 }, { kind: "conta", pendingId: "pAB" }));
    expect(show(r.after)).toEqual(["-: a+b+d+e"]);
    expect(r.message).toBe("As 2001 + 2002 entraram na conta de 1001 + 1002.");
  });
});

describe("mover para (sem arrastar)", () => {
  const opts = (id: string, pendings = base) => moveOptions(id, { open, pendings });
  const labels = (r: ReturnType<typeof moveOptions>, group: "conta" | "juntar") => r.options.filter((o) => o.group === group).map((o) => o.label);

  it("comanda solta: só juntar, a mesma mesa primeiro", () => {
    const r = opts("c");
    expect(r.blocked).toBeNull();
    expect(labels(r, "conta")).toEqual([]);
    expect(labels(r, "juntar")).toEqual(["Juntar na conta de 1001 + 1002", "Juntar com a 2001", "Juntar com a 2002", "Passar para a Conta 1", "Passar para a Conta 2"]);
  });

  it("cada opção leva o plano pronto e as comandas do destino", () => {
    const o = opts("c").options[0];
    expect(o.target).toEqual({ kind: "conta", pendingId: "pAB" });
    expect(o.ids).toEqual(["a", "b"]);
    expect(show(o.plan.after)).toEqual(["-: a+b+c"]);
  });

  it("na conta junta: separar e juntar com as outras", () => {
    const r = opts("a");
    expect(labels(r, "conta")).toEqual(["Separar da conta"]);
    expect(labels(r, "juntar")).toEqual(["Juntar com a 1003", "Juntar com a 2001", "Juntar com a 2002", "Passar para a Conta 1", "Passar para a Conta 2"]);
  });

  it("na mesa separada: sair do grupo, nova conta e as outras contas do grupo primeiro", () => {
    const r = opts("g");
    expect(labels(r, "conta")).toEqual(["Separar do grupo", "Nova conta"]);
    expect(labels(r, "juntar")[0]).toBe("Passar para a Conta 1");
  });

  it("conta com 3 ou mais: formar subconta com cada uma das outras", () => {
    const pABC = pend("pABC", ["a", "b", "c"]);
    expect(labels(opts("a", [pABC, g1, g2]), "conta")).toEqual(["Separar da conta", "Formar uma conta com a 1002", "Formar uma conta com a 1003"]);
  });

  it("conta com pagamento: nada a mover, com o motivo", () => {
    const paid = pend("pAB", ["a", "b"], { payments: [{ id: "x", method: "pix", cents: 100, at: 1, byName: "" }] as unknown as PendingConta["payments"] });
    const r = opts("a", [paid, g1, g2]);
    expect(r.blocked).toBe("Conta com pagamento lançado: mudar no fechamento.");
    expect(r.options).toEqual([]);
  });

  it("destino com pagamento fica de fora", () => {
    const paid = pend("pAB", ["a", "b"], { payments: [{ id: "x", method: "pix", cents: 100, at: 1, byName: "" }] as unknown as PendingConta["payments"] });
    expect(labels(opts("c", [paid, g1, g2]), "juntar")).not.toContain("Juntar na conta de 1001 + 1002");
  });
});
