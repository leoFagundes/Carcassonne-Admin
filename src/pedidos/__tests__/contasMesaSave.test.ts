import { describe, expect, it } from "vitest";
import { computeGroups, groupsImpact, saveGroups, type ContasSaveServices } from "../../app/(admin)/pedidos/contasMesaSave";
import { DEFAULT_CLOSING_RULES } from "../closingRules";
import type { AutoCombo } from "../closingRules";
import { formatBRL } from "@/rental/money";
import type { Comanda, ComandaOrder } from "../orders";
import type { PendingConta } from "../pendingConta";
import { planGroups } from "../tableContas";

const comanda = (id: string, number: number) => ({ id, number, table: 42, treino: false, openedAt: 1, orderCount: 0 }) as unknown as Comanda;
const BY_ID = new Map(["a", "b", "c", "d", "e"].map((id, i) => [id, comanda(id, 1001 + i)]));

const pend = (id: string, comandaIds: string[], extra: Partial<PendingConta> = {}): PendingConta => ({
  id,
  treino: false,
  comandaIds,
  numbers: [],
  tables: [42],
  options: { service: true, autoCombos: true, consumo: true, skipCombos: [] },
  adjustments: [],
  split: { mode: "livre", people: 2, owners: {}, moves: {} },
  payments: [],
  printed: { totalCents: 0, serviceCents: 0, contaDiscountCents: 0, rows: [], byName: "", orderCounts: {} },
  printedAt: null,
  ...extra,
});

function fake() {
  const calls: string[] = [];
  const services: ContasSaveServices = {
    savePrintedConta: (async (id: string | null, d: { comandaIds: string[] }) => (calls.push(`impressa ${id ?? "nova"} ${d.comandaIds.join("+")}`), id ?? "n")) as never,
    saveDraftConta: (async (d: { comandaIds: string[] }) => (calls.push(`montagem nova ${d.comandaIds.join("+")}`), "n")) as never,
    saveDraftContaAt: (async (id: string, d: { comandaIds: string[] }) => void calls.push(`montagem ${id} ${d.comandaIds.join("+")}`)) as never,
    deletePendingConta: (async (id: string) => void calls.push(`apaga ${id}`)) as never,
    updatePendingConta: (async (id: string) => void calls.push(`grupo ${id}`)) as never,
    printConta: (async (x: { numbers: number[] }) => (calls.push(`papel ${x.numbers.join("+")}`), "j")) as never,
  };
  return { calls, services };
}

const run = (groups: string[][], pendings: PendingConta[], print: boolean, services: ContasSaveServices) =>
  saveGroups({ ...planGroups(groups, pendings), byId: BY_ID, orders: {}, rules: DEFAULT_CLOSING_RULES, combos: [], byName: "Ana", sector: "Bar", print, services });

describe("gravar as contas da mesa", () => {
  it("imprimir: cada conta sai; a impressa que não mudou não sai de novo", async () => {
    const { calls, services } = fake();
    const r = await run([["a", "b", "c"], ["d"], ["e"]], [pend("p1", ["a", "b", "c"], { printedAt: 5 })], true, services);
    expect(calls).toEqual(["impressa nova d", "papel 1004", "impressa nova e", "papel 1005"]);
    expect(r).toEqual({ printed: 2, failed: [] });
  });
  it("imprimir: conta que mudou sai de novo no mesmo registro", async () => {
    const { calls, services } = fake();
    await run([["a", "b", "c"]], [pend("p1", ["a", "b"], { printedAt: 5 })], true, services);
    expect(calls).toEqual(["impressa p1 a+b+c", "papel 1001+1002+1003"]);
  });
  it("só separar: juntas ficam em montagem, sozinha não precisa de conta, impressa que mudou volta para montagem", async () => {
    const { calls, services } = fake();
    await run([["a", "b"], ["c"], ["d", "e"]], [pend("p1", ["a", "b", "c"], { printedAt: 5 })], false, services);
    expect(calls).toEqual(["montagem p1 a+b", "montagem nova d+e"]);
    const two = fake();
    await run([["a"], ["b"]], [pend("p1", ["a", "b"])], false, two.services);
    expect(two.calls).toEqual(["apaga p1"]);
  });
  it("conta antiga espalhada é apagada antes; com pagamento nunca", async () => {
    const { calls, services } = fake();
    await run([["a", "b", "c", "d"]], [pend("p1", ["a", "b"]), pend("old", ["c", "d"])], false, services);
    expect(calls).toEqual(["apaga old", "montagem p1 a+b+c+d"]);
    const paid = fake();
    const pay = [{ id: "x" }] as unknown as PendingConta["payments"];
    await saveGroups({ plans: [], drop: [pend("old", ["c", "d"], { payments: pay })], byId: BY_ID, orders: {}, rules: DEFAULT_CLOSING_RULES, combos: [], byName: "", sector: "Bar", print: false, services: paid.services });
    expect(paid.calls).toEqual([]);
  });
  it("uma falha não para as outras", async () => {
    const { calls, services } = fake();
    services.printConta = (async (x: { numbers: number[] }) => {
      if (x.numbers[0] === 1004) throw new Error("offline");
      calls.push(`papel ${x.numbers.join("+")}`);
      return "j";
    }) as never;
    const r = await run([["d"], ["e"]], [], true, services);
    expect(r.failed).toEqual([{ numbers: [1004], message: "não foi possível gravar (confira a internet)" }]);
    expect(calls).toContain("papel 1005");
  });
});

describe("gravar as contas da mesa: grupo", () => {
  function recorder() {
    const docs: string[] = [];
    const tag = (d: { comandaIds: string[]; grupo?: string; grupoN?: number }) => `${d.comandaIds.join("+")}${d.grupo ? ` ${d.grupo}#${d.grupoN}` : ""}`;
    const services: ContasSaveServices = {
      savePrintedConta: (async (id: string | null, d: never) => (docs.push(`impressa ${id ?? "nova"} ${tag(d)}`), id ?? "n")) as never,
      saveDraftConta: (async (d: never) => (docs.push(`montagem nova ${tag(d)}`), "n")) as never,
      saveDraftContaAt: (async (id: string, d: never) => void docs.push(`montagem ${id} ${tag(d)}`)) as never,
      deletePendingConta: (async (id: string) => void docs.push(`apaga ${id}`)) as never,
      updatePendingConta: (async (id: string, d: { grupo: string; grupoN: number }) => void docs.push(`grupo ${id} ${d.grupo}#${d.grupoN}`)) as never,
      printConta: (async () => "j") as never,
    };
    return { docs, services };
  }
  const go = (groups: string[][], pendings: PendingConta[], print: boolean, services: ContasSaveServices, grupo: string | null) =>
    saveGroups({ ...planGroups(groups, pendings), byId: BY_ID, orders: {}, rules: DEFAULT_CLOSING_RULES, combos: [], byName: "Ana", sector: "Bar", print, services, grupo });

  it("duas contas ou mais: todas com o mesmo grupo e o número da conta; a de uma comanda fica gravada", async () => {
    const { docs, services } = recorder();
    await go([["a", "b"], ["c"]], [pend("p1", ["a", "b", "c"])], false, services, "g1");
    expect(docs).toEqual(["montagem p1 a+b g1#1", "montagem nova c g1#2"]);
  });
  it("impressa que não mudou só ganha o grupo, sem sair de novo", async () => {
    const { docs, services } = recorder();
    await go([["a", "b"], ["c"]], [pend("p1", ["a", "b"], { printedAt: 5 })], true, services, "g1");
    expect(docs).toEqual(["grupo p1 g1#1", "impressa nova c g1#2"]);
  });
  it("uma conta só: sai do grupo", async () => {
    const { docs, services } = recorder();
    await go([["a", "b"]], [pend("p1", ["a", "b"], { printedAt: 5, grupo: "g1", grupoN: 1 })], false, services, null);
    expect(docs).toEqual(["grupo p1 #0"]);
  });
});

describe("gravar as contas da mesa: imprimir de novo", () => {
  it("conta impressa que não mudou sai de novo quando pedido (mudou depois, ou imprimir tudo)", async () => {
    const { calls, services } = fake();
    const pendings = [pend("p1", ["a", "b"], { printedAt: 5 }), pend("p2", ["c"], { printedAt: 5 })];
    await saveGroups({ ...planGroups([["a", "b"], ["c"]], pendings), byId: BY_ID, orders: {}, rules: DEFAULT_CLOSING_RULES, combos: [], byName: "Ana", sector: "Bar", print: true, services, reprint: (p) => p.id === "p2" });
    expect(calls).toEqual(["impressa p2 c", "papel 1003"]);
  });
});

describe("contas com pagamento ou item dividido", () => {
  const rules = { ...DEFAULT_CLOSING_RULES };
  const chopp = (id: string, name = "Chopp", unitCents = 3000) => [{ id: `o${id}`, comandaId: id, items: [{ key: `l${id}`, kind: "item", refId: null, optionId: null, code: name === "Chopp" ? 1 : 2, name, qty: 1, unitCents, addons: [], parts: [], note: "" }] }] as unknown as ComandaOrder[];
  const orders = { a: chopp("a"), b: chopp("b"), c: chopp("c", "Fritas"), d: [], e: [] };
  const input = (groups: string[][], list: PendingConta[], over: Partial<Parameters<typeof groupsImpact>[0]> = {}) => ({ ...planGroups(groups, list, over.was), byId: BY_ID, orders, rules, combos: [], from: list, ...over });
  const pay = (amountCents: number) => [{ id: "x", methodId: "pix", methodName: "Pix", kind: "pix", amountCents, receivedCents: null, person: "" }] as unknown as PendingConta["payments"];
  // A chave da linha na conta (para montar a divisão como a tela monta)
  const row = computeGroups(input([["a"]], []))[0].bill.rows.find((r) => r.lineId !== null)!;
  const out = { id: "s", dir: "out" as const, key: row.key, lineId: row.lineId, comandaId: "a", number: 1001, ownW: 1, to: [{ comandaId: "b", number: 1002, w: 1, cents: 1500, serviceBaseCents: 1500 }] };
  const part = { id: "s", dir: "in" as const, comandaId: "b", label: "Chopp", of: "item" as const, qty: 1, code: 1, cents: 1500, serviceBaseCents: 1500, fromId: "a", fromNumber: 1001, wholeCents: 3000 };
  const O = { service: true, autoCombos: true, consumo: true, skipCombos: [] };
  const split = () => [pend("p1", ["a"], { grupo: "G", grupoN: 1, options: { ...O, shared: [out] } }), pend("p2", ["b"], { grupo: "G", grupoN: 2, options: { ...O, shared: [part] } })];
  const combo = [{ id: "K", name: "Combo", active: true, priceCents: 4000, slots: [{ id: "s1", label: "Chopp", codes: [1], entrada: false }, { id: "s2", label: "Fritas", codes: [2], entrada: false }] }] as AutoCombo[];

  it("entrar em conta paga: diz quanto já recebeu e quanto passa a faltar", () => {
    const list = [pend("p1", ["a"], { payments: pay(1000) })];
    const x = input([["a", "c"]], list);
    const total = computeGroups(x)[0].bill.totalCents;
    const r = groupsImpact(x);
    expect(r.blocked).toBeNull();
    expect(r.notes).toEqual([`A conta de 1001 já recebeu ${formatBRL(1000)}. Com a 1003, passa a faltar ${formatBRL(total - 1000)}.`]);
  });
  it("entrar em conta com item dividido: nada muda na divisão, nada a avisar", async () => {
    const x = input([["a", "c"], ["b"]], split());
    expect(groupsImpact(x)).toEqual({ notes: [], blocked: null });
    expect(computeGroups(x).map((r) => r.state.options.shared)).toEqual([[out], [part]]);
    const { calls, services } = fake();
    await saveGroups({ ...x, byName: "", sector: "Bar", print: false, services, grupo: "G" });
    expect(calls).toEqual(["montagem p1 a+c"]);
  });
  it("combo que leva o item dividido: avisa e desfaz nas duas contas", async () => {
    const x = input([["a", "c"], ["b"]], split(), { combos: combo });
    const res = computeGroups(x);
    expect(res[0].bill.rows.some((r) => r.type === "combo")).toBe(true);
    expect(res.map((r) => r.state.options.shared)).toEqual([undefined, undefined]);
    expect(groupsImpact(x)).toMatchObject({ blocked: null, notes: [expect.stringMatching(/desfaz a divisão de Chopp da 1001 com a 1002/)] });
    const { calls, services } = fake();
    await saveGroups({ ...x, byName: "", sector: "Bar", print: false, services, grupo: "G" });
    expect(calls).toEqual(["montagem p1 a+c", "montagem p2 b"]);
  });
  it("combo que mexeria no que a outra conta já pagou: não grava por aqui", () => {
    const [p1, p2] = split();
    expect(groupsImpact(input([["a", "c"], ["b"]], [p1, { ...p2, payments: pay(1500) }], { combos: combo })).blocked).toMatch(/conta de 1002, que já tem pagamento/);
    const fixed = { ...p1, options: { ...O, shared: [{ ...out, to: [{ ...out.to[0], fixed: true }] }] } };
    expect(groupsImpact(input([["a", "c"], ["b"]], [fixed, p2], { combos: combo })).blocked).toMatch(/já fechou/);
  });
  it("desfazer: a divisão e quem paga o quê voltam", () => {
    const was = split().map((p) => ({ ...p, split: { ...p.split, mode: "igual" as const, people: 4 } }));
    const now = [pend("p1", ["a", "c"], { grupo: "G", grupoN: 1 }), pend("p2", ["b"], { grupo: "G", grupoN: 2 })];
    const res = computeGroups(input([["a"], ["b"]], now, { combos: combo, was }));
    expect(res.map((r) => [r.state.options.shared, r.state.split.people])).toEqual([[[out], 4], [[part], 4]]);
  });
});
