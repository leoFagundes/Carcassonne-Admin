import { describe, expect, it } from "vitest";
import { CALC_KEEP_MS, dropSession, EMPTY_STORE, MAX_SESSIONS, newSession, parseStore, putSession, serializeStore, worthKeeping, type DivideStore } from "../calcStore";

const NOW = 1_800_000_000_000;
const one = newSession("s1", NOW - 1000, {
  comandas: [{ id: "a", number: 1001 }, { id: "vazia:1021", number: 1021 }],
  serviceOn: false,
  mode: "comanda",
  people: 3,
  owners: { "l1:1": [0, 2] },
  moves: { "l1:1": { b: 1 } },
  payments: [{ id: "p1", kind: "dinheiro", amountCents: 5000, receivedCents: 10000, person: "Pessoa 1" }],
  fresh: false,
  shared: true,
  sentId: "a_v1021",
  sentPayments: ["p1"],
  sentAt: NOW - 500,
  totalCents: 20000,
  leftCents: 15000,
});

describe("divisões guardadas no aparelho", () => {
  it("vai e volta igual, com a que estava na tela", () => {
    const store: DivideStore = { sessions: [one], openId: "s1" };
    expect(parseStore(serializeStore(store), NOW)).toEqual(store);
  });
  it("vence em 12 h; texto estragado ou de outra versão não quebra", () => {
    expect(parseStore(serializeStore({ sessions: [{ ...one, savedAt: NOW - CALC_KEEP_MS - 1 }], openId: "s1" }), NOW)).toEqual(EMPTY_STORE);
    expect(parseStore("{", NOW)).toEqual(EMPTY_STORE);
    expect(parseStore(JSON.stringify({ v: 9 }), NOW)).toEqual(EMPTY_STORE);
    expect(parseStore(null, NOW)).toEqual(EMPTY_STORE);
  });
  it("limpa o que não serve", () => {
    const raw = { v: 2, sessions: [{ ...one, mode: "xyz", people: 99, payments: [{ id: "p", kind: "cheque", amountCents: 100, person: "Pessoa 1" }, { id: "q", amountCents: -5, person: "x" }] }, { id: "s2", savedAt: NOW, comandas: [] }], openId: "nao" };
    const r = parseStore(JSON.stringify(raw), NOW);
    expect(r.sessions).toHaveLength(1);
    expect(r.sessions[0]).toMatchObject({ mode: "igual", people: 30, payments: [{ id: "p", kind: "outro" }] });
    expect(r.openId).toBeNull();
  });
  it("lê a calculadora antiga sem perder os pagamentos", () => {
    const old = { v: 1, savedAt: NOW - 10, seed: "", source: "comandas", ids: ["a", "vazia:1021"], valueText: "", serviceOn: null, mode: "igual", people: 2, owners: {}, moves: {}, contributions: [{ id: "c", label: "Ana", cents: 5000, from: null }], payments: [{ id: "p1", kind: "pix", amountCents: 5000, receivedCents: null, person: "Ana" }] };
    const [s] = parseStore(JSON.stringify(old), NOW).sessions;
    expect(s.comandas).toEqual([{ id: "a", number: 1 }, { id: "vazia:1021", number: 1021 }]);
    expect(s.payments).toHaveLength(1);
    expect(s.shared).toBe(true);
  });
  it("passou do limite: sai a mais antiga sem pagamento", () => {
    let store = EMPTY_STORE;
    for (let i = 0; i <= MAX_SESSIONS; i++) store = putSession(store, { ...one, id: `s${i}`, savedAt: NOW + i, payments: i === 0 ? one.payments : [] });
    expect(store.sessions).toHaveLength(MAX_SESSIONS);
    expect(store.sessions.some((s) => s.id === "s0")).toBe(true);
    expect(store.sessions.some((s) => s.id === "s1")).toBe(false);
  });
  it("apagar tira também da tela", () => {
    expect(dropSession({ sessions: [one], openId: "s1" }, "s1")).toEqual(EMPTY_STORE);
  });
  it("só abriu e saiu: não vale guardar", () => {
    expect(worthKeeping(newSession("x", NOW, { comandas: one.comandas }))).toBe(false);
    expect(worthKeeping(one)).toBe(true);
  });
});
