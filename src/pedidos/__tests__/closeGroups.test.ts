import { describe, expect, it } from "vitest";
import { initialContas, matchGroups, regroup, type ContaSlot } from "../closeGroups";
import { pendingDocFrom, sanitizePendingConta, type PendingConta } from "../pendingConta";
import { computeBill } from "../bill";
import { DEFAULT_CLOSING_RULES } from "../closingRules";

const pend = (id: string, comandaIds: string[], extra: Record<string, unknown> = {}): PendingConta => sanitizePendingConta(id, { comandaIds, ...extra });
const ids = (contas: ContaSlot[]) => contas.map((c) => c.ids);

describe("grupo nas contas pendentes", () => {
  it("guarda o grupo e o número da conta", () => {
    const p = pend("p", ["a"], { grupo: "g1", grupoN: 2 });
    expect(p.grupo).toBe("g1");
    expect(p.grupoN).toBe(2);
  });
  it("grupo estragado some", () => {
    const p = pend("p", ["a"], { grupo: 5, grupoN: 0 });
    expect(p.grupo).toBeUndefined();
    expect(p.grupoN).toBeUndefined();
    expect(pend("p", ["a"], { grupo: "g", grupoN: 12 }).grupoN).toBeUndefined();
  });
  it("o documento só leva o grupo quando há", () => {
    const bill = computeBill([], DEFAULT_CLOSING_RULES, [], { service: true, autoCombos: true });
    const base = { treino: false, comandas: [{ id: "a", number: 1, table: 5, orderCount: 1 }], options: { service: true, autoCombos: true }, adjustments: [], split: { mode: "livre" as const, people: 2, owners: {}, moves: {} }, payments: [], bill, byName: "Ana" };
    expect("grupo" in pendingDocFrom(base)).toBe(false);
    expect(pendingDocFrom({ ...base, grupo: null })).not.toHaveProperty("grupo");
    const doc = pendingDocFrom({ ...base, grupo: "g1", grupoN: 3 });
    expect(doc.grupo).toBe("g1");
    expect(doc.grupoN).toBe(3);
  });
});

describe("fechamento: contas com que a tela abre", () => {
  const OPEN = ["a", "b", "c", "d"];
  it("nada pendente: uma conta com todas", () => {
    const r = initialContas(["a", "b"], [], OPEN);
    expect(r.grupo).toBeNull();
    expect(ids(r.contas)).toEqual([["a", "b"]]);
  });
  it("conta de um grupo traz as outras contas do grupo, na ordem do número", () => {
    const p1 = pend("p1", ["c", "b"], { grupo: "g", grupoN: 1 });
    const p2 = pend("p2", ["a"], { grupo: "g", grupoN: 2 });
    const r = initialContas(["a"], [p2, p1], OPEN);
    expect(r.grupo).toBe("g");
    expect(ids(r.contas)).toEqual([["c", "b"], ["a"]]);
    expect(r.contas.map((c) => c.key)).toEqual(["p1", "p2"]);
    expect(r.contas[0].pending?.id).toBe("p1");
  });
  it("comanda solta entra na primeira conta que já existe", () => {
    const p1 = pend("p1", ["a", "b"]);
    expect(ids(initialContas(["a", "d"], [p1], OPEN).contas)).toEqual([["a", "b", "d"]]);
    expect(ids(initialContas(["d", "a"], [p1], OPEN).contas)).toEqual([["a", "b", "d"]]);
  });
  it("contas separadas sem grupo, digitadas juntas, aparecem cada uma na sua", () => {
    const r = initialContas(["a", "c"], [pend("p1", ["a", "b"]), pend("p2", ["c"])], OPEN);
    expect(r.grupo).toBeNull();
    expect(ids(r.contas)).toEqual([["a", "b"], ["c"]]);
  });
  it("comanda fechada sai; conta que ficou vazia some", () => {
    const p1 = pend("p1", ["x", "b"], { grupo: "g", grupoN: 1 });
    const p2 = pend("p2", ["y"], { grupo: "g", grupoN: 2 });
    const r = initialContas(["b"], [p1, p2], OPEN);
    expect(ids(r.contas)).toEqual([["b"]]);
  });
});

describe("fechamento: separar de novo", () => {
  it("cada grupo novo fica com a conta antiga que mais se parece", () => {
    expect(matchGroups([["a", "b"], ["c"]], [["c"], ["a"], ["b"]])).toEqual([1, 0, null]);
    expect(matchGroups([["a"]], [["b"]])).toEqual([null]);
    // Empate: a conta antiga de número menor
    expect(matchGroups([["a"], ["b"]], [["a", "b"]])).toEqual([0]);
    // Conta com pagamento segue com as comandas dela, mesmo que entrem mais de outra
    expect(matchGroups([["a", "b"], ["c"]], [["a", "b", "c"]], ["c"])).toEqual([1]);
  });
  it("move as comandas, reaproveita as contas e diz o que mudou de conta", () => {
    const contas: ContaSlot[] = [
      { key: "p1", ids: ["a", "b"], pending: null },
      { key: "p2", ids: ["c"], pending: null },
    ];
    let n = 0;
    const r = regroup(contas, [["b"], ["a", "c"]], () => `nova-${++n}`);
    expect(r.contas.map((c) => [c.key, c.ids])).toEqual([
      ["p1", ["b"]],
      ["p2", ["a", "c"]],
    ]);
    expect(r.moved).toEqual([{ id: "a", from: "p1", to: "p2" }]);
    expect(r.dropped).toEqual([]);
  });
  it("conta nova ganha chave nova; conta antiga sem par sai", () => {
    const contas: ContaSlot[] = [
      { key: "p1", ids: ["a"], pending: null },
      { key: "p2", ids: ["b"], pending: null },
    ];
    const r = regroup(contas, [["a", "b"]], () => "nova-1");
    expect(r.contas.map((c) => [c.key, c.ids])).toEqual([["p1", ["a", "b"]]]);
    expect(r.moved).toEqual([{ id: "b", from: "p2", to: "p1" }]);
    expect(r.dropped.map((c) => c.key)).toEqual(["p2"]);
    const r2 = regroup([{ key: "p1", ids: ["a", "b"], pending: null }], [["a"], ["b"]], () => "nova-1");
    expect(r2.contas.map((c) => [c.key, c.ids])).toEqual([
      ["p1", ["a"]],
      ["nova-1", ["b"]],
    ]);
    expect(r2.moved).toEqual([{ id: "b", from: "p1", to: "nova-1" }]);
  });
});
