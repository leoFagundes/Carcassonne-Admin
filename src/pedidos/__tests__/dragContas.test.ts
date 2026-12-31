import { describe, expect, it } from "vitest";
import { NEW_GRUPO, isHome, moveOptions, planDrop, planTableMove, scopeCalls, type DragItem, type DropTarget, type Scope } from "../dragContas";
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

  it("comanda solta sobre o cartão de outra mesa: só muda de mesa (não junta conta)", () => {
    const r = ok(drop(com("d"), { kind: "mesa", table: 1 }));
    expect(r.tables?.[0]).toEqual({ id: "d", number: 2001, from: 2, to: 1 });
    expect(r.before).toEqual([]);
    expect(r.after).toEqual([]);
    expect(r.label).toBe("Passar para a mesa 1");
    expect(r.message).toBe("A 2001 passou para a mesa 1.");
  });

  it("comanda de uma conta junta muda de mesa: sai da conta", () => {
    const r = ok(drop(com("a"), { kind: "mesa", table: 2 }));
    expect(r.tables?.[0]).toMatchObject({ from: 1, to: 2 });
    expect(show(r.before)).toEqual(["-: a+b"]);
    expect(show(r.after)).toEqual(["-: b | a"]);
    expect(r.message).toBe("A 1001 passou para a mesa 2 e saiu da conta.");
  });

  it("comanda de mesa separada muda de mesa: sai do grupo", () => {
    const r = ok(drop(com("g"), { kind: "mesa", table: 1 }));
    expect(r.message).toBe("A 3002 passou para a mesa 1 e saiu do grupo.");
  });

  it("mudar de mesa: conta com pagamento não deixa; mesa de 1 a 999", () => {
    const paid = pend("pAB", ["a", "b"], { payments: [{ id: "x", method: "pix", cents: 100, at: 1, byName: "" }] as unknown as PendingConta["payments"] });
    expect(drop(com("a"), { kind: "mesa", table: 2 }, [paid, g1, g2])).toMatchObject({ ok: false, reason: "Conta com pagamento lançado: mudar no fechamento." });
    expect(planTableMove("c", 1000, { open, pendings: base })).toMatchObject({ ok: false, reason: "Mesa de 1 a 999." });
    // Mesa vazia (Mover para… com m12) também vale
    expect(ok(planTableMove("c", 12, { open, pendings: base })).tables?.[0]).toMatchObject({ from: 1, to: 12 });
  });

  it("no cartão da própria mesa, vinda de uma conta com outra mesa: sai da conta", () => {
    const pAD = pend("pAD", ["a", "d"]);
    // Cartão da mesa 1 sem a a (ela está no cartão das mesas 1 + 2)
    const r = ok(drop(com("a"), { kind: "mesa", table: 1, ids: ["b", "c"] }, [pAD, g1, g2]));
    expect(r.tables).toBeUndefined();
    expect(r.label).toBe("Separar da conta");
    expect(show(r.after)).toEqual(["-: d | a"]);
  });

  it("mesa separada em contas não junta inteira (nem recebe mesa inteira)", () => {
    expect(drop({ kind: "mesa", table: 1 }, { kind: "mesa", table: 3 })).toMatchObject({ ok: false, reason: expect.stringContaining("separada") });
    expect(drop({ kind: "mesa", table: 3 }, { kind: "mesa", table: 1 })).toMatchObject({ ok: false, reason: expect.stringContaining("separada") });
    // Comanda na mesa separada: só muda de mesa (não entra nas contas dela)
    expect(ok(drop(com("c"), { kind: "mesa", table: 3 })).tables?.[0]).toMatchObject({ from: 1, to: 3 });
  });

  it("a mesa dela mesma: nada a fazer", () => {
    expect(drop(com("c"), { kind: "mesa", table: 1 })).toMatchObject({ ok: false });
    expect(drop({ kind: "mesa", table: 1 }, { kind: "mesa", table: 1 })).toMatchObject({ ok: false });
  });
});

describe("arrastar: o que não aceita", () => {
  it("conta com pagamento lançado: ninguém sai, mas outra comanda (ou conta inteira) entra", () => {
    const paid = [{ ...pAB, payments: [{ id: "x", method: "pix", amountCents: 100, at: 0, byName: "", payer: "" }] } as unknown as PendingConta, g1, g2];
    expect(show(ok(drop(com("c"), { kind: "comanda", id: "a" }, paid)).after)).toEqual(["-: a+b+c"]);
    const whole = ok(drop({ kind: "conta", pendingId: "pCDE" }, { kind: "conta", pendingId: "pAB" }, [paid[0], pend("pCDE", ["c", "d", "e"])]));
    // Entraram mais do que já tinha: o pagamento continua na conta dele
    const { calls, drop: gone } = scopeCalls(whole.after, [paid[0], pend("pCDE", ["c", "d", "e"])]);
    expect([calls[0].plans.map((p) => p.pending?.id), gone.map((p) => p.id)]).toEqual([["pAB"], ["pCDE"]]);
    expect(drop(com("a"), { kind: "sozinha" }, paid)).toMatchObject({ ok: false, reason: expect.stringContaining("pagamento") });
  });

  it("item dividido: só quem participa da divisão fica; as outras saem e novas entram", () => {
    const out = { id: "s", dir: "out", key: "k", lineId: "k", comandaId: "g", number: 3002, ownW: 1, to: [{ comandaId: "f", number: 3001, w: 1, cents: 1, serviceBaseCents: 0 }] };
    const part = { id: "s", dir: "in", comandaId: "f", label: "Chopp", of: "item", qty: 1, cents: 1, serviceBaseCents: 0, fromId: "g", fromNumber: 3002, wholeCents: 2 };
    const list = [pAB, { ...g1, options: { ...g1.options, shared: [part] } }, { ...g2, options: { ...g2.options, shared: [out] } }] as PendingConta[];
    expect(show(ok(drop(com("h"), { kind: "sozinha" }, list)).after)).toEqual(["G: f | g", "-: h"]);
    expect(show(ok(drop(com("c"), { kind: "conta", pendingId: "g2" }, list)).after)).toEqual(["G: f | g+h+c"]);
    for (const id of ["f", "g"]) expect(drop(com(id), { kind: "sozinha" }, list)).toMatchObject({ ok: false, reason: expect.stringContaining("item dividido") });
    expect(planTableMove("g", 9, { open, pendings: list })).toMatchObject({ ok: false });
    expect(planTableMove("h", 9, { open, pendings: list })).toMatchObject({ ok: true });
    expect(drop({ kind: "conta", pendingId: "g2" }, { kind: "sozinha" }, list)).toMatchObject({ ok: false });
    expect(moveOptions("g", { open, pendings: list }).blocked).toContain("item dividido");
    expect(moveOptions("h", { open, pendings: list }).blocked).toBeNull();
    // Formar subconta com quem está presa também a tiraria da conta
    const three = [pAB, list[1], { ...list[2], comandaIds: ["g", "h", "c"] }];
    expect(drop(com("h"), { kind: "comanda", id: "g" }, three)).toMatchObject({ ok: false });
    expect(drop(com("h"), { kind: "comanda", id: "c" }, three)).toMatchObject({ ok: true });
  });
  it("mesa com duas contas pagas não vira uma só; com uma, entra nela", () => {
    const pay = [{ id: "x", amountCents: 1 }] as unknown as PendingConta["payments"];
    const c = pend("pC", ["c"], { payments: pay });
    const mesa: [DragItem, DropTarget] = [{ kind: "mesa", table: 2 }, { kind: "mesa", table: 1 }];
    expect(drop(...mesa, [{ ...pAB, payments: pay }, c])).toMatchObject({ ok: false, reason: expect.stringContaining("mais de uma conta") });
    expect(show(ok(drop(...mesa, [{ ...pAB, payments: pay }])).after)).toEqual(["-: a+b+c+d+e"]);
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

describe("arrastar: conta separada no grupo de uma conta junta", () => {
  const paidAB = pend("pAB", ["a", "b"], { payments: [{ id: "x" }] as unknown as PendingConta["payments"] });
  const sub = (item: DragItem, pendings = base, pendingId = "pAB") => drop(item, { kind: "sub", pendingId }, pendings);

  it("comanda de fora: a conta junta fica como está e a comanda vira a outra conta do grupo", () => {
    const r = ok(sub(com("c")));
    expect(show(r.after)).toEqual([`${NEW_GRUPO}: a+b | c`]);
    expect(show(r.before)).toEqual(["-: a+b | c"]);
    expect(r.message).toBe("A 1003 ficou numa conta separada, no grupo da 1001 + 1002.");
  });
  it("conta impressa que não muda por dentro continua impressa", () => {
    expect(ok(sub(com("c"), [pend("pAB", ["a", "b"], { printedAt: 1 }), g1, g2])).printed).toEqual([]);
  });
  it("com pagamento lançado também aceita (a conta paga não muda)", () => {
    expect(show(ok(sub(com("c"), [paidAB, g1, g2])).after)).toEqual([`${NEW_GRUPO}: a+b | c`]);
    expect(sub(com("a"), [paidAB, g1, g2])).toMatchObject({ ok: false });
  });
  it("comanda da própria conta: cada uma na sua, no mesmo grupo", () => {
    const r = ok(sub(com("b")));
    expect(show(r.after)).toEqual([`${NEW_GRUPO}: a | b`]);
    expect(r.message).toBe("A 1002 ficou numa conta separada, no grupo da 1001.");
  });
  it("uma conta junta sobre outra: as duas contas num grupo", () => {
    const pDE = pend("pDE", ["d", "e"]);
    expect(show(ok(sub({ kind: "conta", pendingId: "pDE" }, [pAB, pDE])).after)).toEqual([`${NEW_GRUPO}: a+b | d+e`]);
    expect(sub({ kind: "conta", pendingId: "pAB" })).toMatchObject({ ok: false });
  });
  it("comanda que veio de um grupo de duas contas: o grupo de lá se desfaz", () => {
    expect(show(ok(sub(com("f"))).after).sort()).toEqual(["-: g+h", `${NEW_GRUPO}: a+b | f`].sort());
  });
  it("conta que já é de um grupo: vira mais uma conta dele", () => {
    expect(show(ok(sub(com("c"), base, "g2")).after)).toEqual(["G: f | g+h | c"]);
  });
  it("um grupo vai até 9 contas", () => {
    const many = Array.from({ length: 9 }, (_, i) => `n${i}`);
    const opened = [...open, ...many.map((id, i) => ({ id, number: 5000 + i, table: 9 }))];
    const ps = many.map((id, i) => pend(id, [id], { grupo: "N", grupoN: i + 1 }));
    expect(planDrop(com("c"), { kind: "nova", grupo: "N" }, { open: opened, pendings: ps })).toMatchObject({ ok: false, reason: "Um grupo vai até 9 contas." });
  });
  it("Mover para…: cada grupo aparece uma vez, com as comandas dele", () => {
    const o = moveOptions("c", { open, pendings: base }).options.filter((x) => x.group === "grupo");
    expect(o.map((x) => x.ids)).toEqual([["a", "b"], ["f", "g", "h"]]);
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
  it("cartão com as comandas dele: a mesa 2 (só a e) sobre o cartão 1 + 2 (a + d) junta", () => {
    const pAD = pend("pAD", ["a", "d"]);
    const r = ok(planDrop({ kind: "mesa", table: 2, ids: ["e"] }, { kind: "mesa", table: 1, tables: [1, 2], ids: ["a", "d"] }, { open: o, pendings: [pAD, g1, g2] }));
    expect(show(r.after)).toEqual(["-: a+d+e"]);
    expect(planDrop(com("a"), { kind: "mesa", table: 1, tables: [1, 2], ids: ["a", "d"] }, { open: o, pendings: [pAD, g1, g2] })).toMatchObject({ ok: false, reason: "Já é desta mesa." });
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
  const labels = (r: ReturnType<typeof moveOptions>, group: "conta" | "juntar" | "grupo") => r.options.filter((o) => o.group === group).map((o) => o.label);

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
    expect(labels(r, "conta")).toEqual(["Separar da conta", "Conta separada no grupo"]);
    expect(labels(r, "juntar")).toEqual(["Juntar com a 1003", "Juntar com a 2001", "Juntar com a 2002", "Passar para a Conta 1", "Passar para a Conta 2"]);
  });

  it("na mesa separada: sair do grupo, nova conta e as outras contas do grupo primeiro", () => {
    const r = opts("g");
    expect(labels(r, "conta")).toEqual(["Separar do grupo", "Nova conta"]);
    expect(labels(r, "juntar")[0]).toBe("Passar para a Conta 1");
  });

  it("conta com 3 ou mais: formar subconta com cada uma das outras", () => {
    const pABC = pend("pABC", ["a", "b", "c"]);
    expect(labels(opts("a", [pABC, g1, g2]), "conta")).toEqual(["Separar da conta", "Conta separada no grupo", "Formar uma conta com a 1002", "Formar uma conta com a 1003"]);
  });

  it("conta com pagamento: nada a mover, com o motivo", () => {
    const paid = pend("pAB", ["a", "b"], { payments: [{ id: "x", method: "pix", cents: 100, at: 1, byName: "" }] as unknown as PendingConta["payments"] });
    const r = opts("a", [paid, g1, g2]);
    expect(r.blocked).toBe("Conta com pagamento lançado: mudar no fechamento.");
    expect(r.options).toEqual([]);
  });

  it("destino com pagamento também aparece (a tela confirma antes)", () => {
    const paid = pend("pAB", ["a", "b"], { payments: [{ id: "x", method: "pix", cents: 100, at: 1, byName: "" }] as unknown as PendingConta["payments"] });
    expect(labels(opts("c", [paid, g1, g2]), "juntar")).toContain("Juntar na conta de 1001 + 1002");
  });
});

describe("arrastar: a conta junta inteira", () => {
  const conta = (pendingId: string): DragItem => ({ kind: "conta", pendingId });

  it("sobre uma comanda solta: as duas entram junto", () => {
    const r = ok(drop(conta("pAB"), { kind: "comanda", id: "d" }));
    expect(show(r.after)).toEqual(["-: d+a+b"]);
    expect(r.label).toBe("Juntar com a 2001");
  });

  it("sobre outra conta junta: viram uma conta", () => {
    const pDE = pend("pDE", ["d", "e"]);
    const r = ok(drop(conta("pAB"), { kind: "conta", pendingId: "pDE" }, [...base, pDE]));
    expect(show(r.after)).toEqual(["-: d+e+a+b"]);
    expect(r.message).toBe("As 1001 + 1002 entraram na conta de 2001 + 2002.");
  });

  it("sobre uma comanda dela mesma: nada muda", () => {
    expect(drop(conta("pAB"), { kind: "comanda", id: "b" })).toMatchObject({ ok: false, reason: "Já está nesta conta." });
  });

  it("no cartão de outra mesa: todas mudam de mesa e continuam juntas", () => {
    const r = ok(drop(conta("pAB"), { kind: "mesa", table: 2 }));
    expect(r.tables).toEqual([
      { id: "a", number: 1001, from: 1, to: 2 },
      { id: "b", number: 1002, from: 1, to: 2 },
    ]);
    expect(r.after).toEqual([]);
    expect(r.message).toBe("As 1001 + 1002 passaram para a mesa 2.");
  });

  it("mesas juntas no cartão de uma delas: só a de fora muda", () => {
    const pAD = pend("pAD", ["a", "d"]);
    const r = ok(drop(conta("pAD"), { kind: "mesa", table: 2, ids: ["e"] }, [pAD, g1, g2]));
    expect(r.tables).toEqual([{ id: "a", number: 1001, from: 1, to: 2 }]);
  });

  it("conta de mesa separada muda de mesa: sai do grupo, junta", () => {
    const r = ok(planTableMove(["g", "h"], 7, { open, pendings: base }));
    expect(r.message).toBe("As 3002 + 3003 passaram para a mesa 7 e saíram do grupo.");
    expect(r.after.flatMap((s) => s.groups)).toContainEqual(["g", "h"]);
    expect(r.after.every((s) => s.grupo === null)).toBe(true);
  });

  it("na faixa de separar: cada comanda fica na sua conta", () => {
    const r = ok(drop(conta("pAB"), { kind: "sozinha" }));
    expect(r.label).toBe("Separar as comandas");
    expect(show(r.after)).toEqual(["-: a | b"]);
  });

  it("com pagamento lançado: não sai", () => {
    const paid = pend("pAB", ["a", "b"], { payments: [{ id: "x", method: "pix", cents: 100, at: 1, byName: "" }] as unknown as PendingConta["payments"] });
    expect(drop(conta("pAB"), { kind: "comanda", id: "c" }, [paid, g1, g2])).toMatchObject({ ok: false });
    expect(drop(conta("pAB"), { kind: "mesa", table: 2 }, [paid, g1, g2])).toMatchObject({ ok: false });
  });
});

describe("arrastar: o lugar de onde saiu", () => {
  const home = (item: DragItem, target: DropTarget, ids: string[]) => isHome(item, target, ids, base);
  it("a própria comanda, a conta e a mesa dela são o lugar de saída", () => {
    expect(home(com("f"), { kind: "comanda", id: "f" }, ["f"])).toBe(true);
    expect(home(com("g"), { kind: "conta", pendingId: "g2" }, ["g"])).toBe(true);
    expect(home(com("c"), { kind: "mesa", table: 1, ids: ["a", "b", "c"] }, ["c"])).toBe(true);
    expect(home({ kind: "conta", pendingId: "pAB" }, { kind: "comanda", id: "a" }, ["a", "b"])).toBe(true);
  });
  it("outra comanda, outra conta, o grupo e as faixas não são", () => {
    expect(home(com("g"), { kind: "comanda", id: "h" }, ["g"])).toBe(false);
    expect(home(com("g"), { kind: "conta", pendingId: "g1" }, ["g"])).toBe(false);
    expect(home(com("g"), { kind: "nova", grupo: "G" }, ["g"])).toBe(false);
    expect(home(com("g"), { kind: "sozinha" }, ["g"])).toBe(false);
    expect(home(com("c"), { kind: "mesa", table: 2, ids: ["d", "e"] }, ["c"])).toBe(false);
  });
});
