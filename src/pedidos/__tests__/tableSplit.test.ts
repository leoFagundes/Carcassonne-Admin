import { describe, expect, it } from "vitest";
import type { CashMethod } from "@/caixa/types";
import { staffMethod } from "../staffPay";
import { alreadyImported, formsFor, importTableSplit, matchTableSplit, mergeImported, sanitizeTableSplit, splitConfig, splitFor, tableSplitDocFrom, tableSplitId, type TableSplit } from "../tableSplit";

const method = (id: string, kind: CashMethod["kind"], order: number, active = true): CashMethod => ({ id, name: id.toUpperCase(), kind, feeBps: 0, active, order });
const METHODS = [method("pix", "pix", 3), method("din", "dinheiro", 1), method("cre2", "credito", 4), method("cre", "credito", 2), method("deb-off", "debito", 5, false)];

const base = (over: Partial<TableSplit> = {}): TableSplit => ({
  id: "x",
  comandaIds: ["a", "b"],
  emptyNumbers: [],
  numbers: [1001, 1002],
  mode: "igual",
  people: 3,
  owners: {},
  moves: {},
  contributions: [],
  payments: [],
  totalCents: 30000,
  byUid: "u1",
  byName: "Ana",
  sentAt: 1000,
  ...over,
});

describe("tableSplitId", () => {
  it("é o mesmo para as mesmas comandas, em qualquer ordem", () => {
    expect(tableSplitId(["b", "a"], [1003])).toBe(tableSplitId(["a", "b"], [1003]));
    expect(tableSplitId(["a", "b"], [])).toBe("a_b");
    expect(tableSplitId(["a"], [1004, 1003])).toBe("a_v1003_v1004");
  });
});

describe("tableSplitDocFrom / sanitizeTableSplit", () => {
  it("vai e volta do banco igual (quem consumiu e exceções como lista)", () => {
    const doc = tableSplitDocFrom({
      comandas: [
        { id: "a", number: 1001 },
        { id: "vazia:1003", number: 1003 },
      ],
      mode: "itens",
      people: 2,
      owners: { "item:l1:-": [0, 1] },
      moves: { "item:l2:-": { a: 1 } },
      service: false,
      payments: [{ id: "p1", kind: "pix", amountCents: 5000, receivedCents: null, person: "Bia" }],
      totalCents: 20000,
      byUid: "u1",
      byName: "Ana",
    });
    expect(doc.comandaIds).toEqual(["a"]);
    expect(doc.emptyNumbers).toEqual([1003]);
    expect(doc.numbers).toEqual([1001, 1003]);
    expect(doc.owners).toEqual([{ key: "item:l1:-", who: [0, 1] }]);
    const back = sanitizeTableSplit("id1", { ...doc, sentAt: { toMillis: () => 777 } });
    expect(back.owners).toEqual({ "item:l1:-": [0, 1] });
    expect(back.moves).toEqual({ "item:l2:-": { a: 1 } });
    expect(back.contributions).toEqual([]);
    expect(back.service).toBe(false);
    expect(sanitizeTableSplit("x", { ...doc, service: undefined })).not.toHaveProperty("service");
    expect(back.payments[0].kind).toBe("pix");
    expect(back.sentAt).toBe(777);
    expect(back.byName).toBe("Ana");
  });

  it("documento estragado vira uma divisão vazia, sem quebrar", () => {
    const s = sanitizeTableSplit("z", { mode: "hack", people: 999, payments: "x", comandaIds: [1, "ok"] });
    expect(s.mode).toBe("igual");
    expect(s.people).toBe(30);
    expect(s.payments).toEqual([]);
    expect(s.comandaIds).toEqual(["ok"]);
  });
});

describe("matchTableSplit", () => {
  const closing = [
    { id: "a", number: 1001 },
    { id: "b", number: 1002 },
  ];

  it("serve quando as comandas são as mesmas", () => {
    expect(matchTableSplit(base(), closing)).toEqual({ related: true, exact: true, missing: [], extra: [] });
  });

  it("não tem nada a ver quando nenhuma comanda bate", () => {
    expect(matchTableSplit(base(), [{ id: "z", number: 1009 }]).related).toBe(false);
  });

  it("aponta a comanda só de entrada que falta juntar e a que sobra na conta", () => {
    const split = base({ comandaIds: ["a"], emptyNumbers: [1003], numbers: [1001, 1003] });
    expect(matchTableSplit(split, closing)).toEqual({ related: true, exact: false, missing: [1003], extra: [1002] });
    const joined = [...closing.slice(0, 1), { id: "nova", number: 1003 }];
    expect(matchTableSplit(split, joined)).toEqual({ related: true, exact: true, missing: [], extra: [] });
  });

  it("comanda real da calculadora que não está na conta falta pelo número", () => {
    expect(matchTableSplit(base(), closing.slice(0, 1))).toEqual({ related: true, exact: false, missing: [1002], extra: [] });
  });
});

describe("importTableSplit", () => {
  it("sem valor fixo: leva a divisão e os pagamentos (tipo com uma forma vira ela; com mais de uma, fica só o tipo)", () => {
    const split = base({
      mode: "igual",
      people: 3,
      payments: [
        { id: "p1", kind: "credito", amountCents: 10000, receivedCents: null, person: "Pessoa 1" },
        { id: "p2", kind: "dinheiro", amountCents: 10000, receivedCents: 15000, person: "Pessoa 2" },
      ],
    });
    const r = importTableSplit(split, METHODS, []);
    expect(r.mode).toBe("igual");
    expect(r.people).toBe(3);
    expect(r.payments.map((p) => [p.methodId, p.methodName, p.kind, p.amountCents, p.receivedCents, p.person])).toEqual([
      ["tipo:credito", "Crédito", "credito", 10000, null, "Pessoa 1"],
      ["din", "DIN", "dinheiro", 10000, 15000, "Pessoa 2"],
    ]);
    expect(r.payments.map((p) => p.id)).toEqual(["m:p1", "m:p2"]);
    expect(r).not.toHaveProperty("service");
    expect(r.unmatched).toEqual([]);
  });

  it("leva os 10% tirados na mesa e a conta inteira (sem nome no pagamento)", () => {
    const r = importTableSplit(base({ mode: "livre", service: false, payments: [{ id: "p", kind: "pix", amountCents: 5000, receivedCents: null, person: "Conta inteira" }] }), METHODS, []);
    expect(r).toMatchObject({ mode: "livre", service: false });
    expect(r.payments[0].person).toBe("");
  });

  it("divisão antiga com valor fixo: Inteira e só os pagamentos", () => {
    const split = base({
      mode: "itens",
      owners: { k: [0] },
      contributions: [{ id: "c", label: "Bia", cents: 5000, from: null }],
      payments: [{ id: "p", kind: "pix", amountCents: 5000, receivedCents: null, person: "Bia" }],
    });
    const r = importTableSplit(split, METHODS, []);
    expect(r.mode).toBe("livre");
    expect(r.owners).toEqual({});
    expect(r.payments[0].methodId).toBe("pix");
    expect(r.payments[0].person).toBe("Bia");
  });

  it("Descontar do repique não recebe pagamento da mesa (tipo Outros sem forma do Caixa fica de fora)", () => {
    const split = base({ payments: [{ id: "p", kind: "outro", amountCents: 500, receivedCents: null, person: "Pessoa 1" }] });
    const r = importTableSplit(split, [...METHODS, staffMethod()], []);
    expect(r.payments).toEqual([]);
    expect(r.unmatched.map((u) => u.kind)).toEqual(["outro"]);
  });

  it("tipo sem forma ativa no Caixa fica de fora e é avisado", () => {
    const split = base({ payments: [{ id: "p", kind: "debito", amountCents: 5000, receivedCents: null, person: "Pessoa 1" }] });
    const r = importTableSplit(split, METHODS, []);
    expect(r.payments).toEqual([]);
    expect(r.unmatched).toEqual([{ kind: "debito", amountCents: 5000, person: "Pessoa 1" }]);
  });

  it("troca a comanda só de entrada pela comanda aberta no fechamento", () => {
    const split = base({
      mode: "comanda",
      comandaIds: ["a"],
      emptyNumbers: [1003],
      numbers: [1001, 1003],
      moves: { "entrada:vazia:1003": { a: 1, "vazia:1003": 1 }, "entrada:vazia:10031": { a: 1 } },
      owners: { "entrada:vazia:1003": [0] },
    });
    const r = importTableSplit(split, METHODS, [{ id: "real3", number: 1003 }]);
    expect(r.moves).toEqual({ "entrada:real3": { a: 1, real3: 1 }, "entrada:vazia:10031": { a: 1 } });
    expect(r.owners).toEqual({ "entrada:real3": [0] });
  });
});

describe("usar a divisão sem repetir pagamento", () => {
  const pc = (id: string, amountCents = 1000) => ({ id, methodId: "pix", methodName: "Pix", kind: "pix" as const, amountCents, receivedCents: null, person: "" });
  it("fica o do computador, entra o da mesa uma vez só e sai o que foi apagado lá", () => {
    expect(mergeImported([pc("a"), pc("m:1"), pc("m:2")], [pc("m:1", 900), pc("m:3")]).map((p) => [p.id, p.amountCents])).toEqual([["a", 1000], ["m:1", 900], ["m:3", 1000]]);
  });
  it("não tira o que veio de outra divisão da mesma conta", () => {
    expect(mergeImported([pc("m:9")], [pc("m:1")], [{ id: "9", kind: "pix", amountCents: 1000, receivedCents: null, person: "x" }]).map((p) => p.id)).toEqual(["m:9", "m:1"]);
  });
  it("a forma escolhida no fechamento continua ao trazer pagamentos novos, se o tipo não mudou", () => {
    const type = { ...pc("m:1"), kind: "credito" as const, methodId: "tipo:credito", methodName: "Crédito" };
    const visa = { ...type, methodId: "cre", methodName: "CRE" };
    expect(mergeImported([visa], [{ ...type, amountCents: 900 }, pc("m:2")]).map((p) => [p.id, p.methodId, p.amountCents])).toEqual([["m:1", "cre", 900], ["m:2", "pix", 1000]]);
    // Corrigido na mesa para débito: vale o da mesa
    expect(mergeImported([visa], [{ ...type, kind: "debito", methodId: "tipo:debito", methodName: "Débito" }])[0].methodId).toBe("tipo:debito");
  });
  it("oferece as formas do tipo só para o que veio da mesa e só quando há mais de uma", () => {
    const credit = { ...pc("m:1"), kind: "credito" as const, methodId: "tipo:credito" };
    expect(formsFor(credit, METHODS).map((m) => m.id)).toEqual(["cre2", "cre"]);
    expect(formsFor({ ...credit, methodId: "cre" }, METHODS)).toHaveLength(2);
    expect(formsFor({ ...credit, id: "1" }, METHODS)).toEqual([]);
    expect(formsFor(pc("m:2"), METHODS)).toEqual([]);
    expect(formsFor(credit, [method("tipo:credito", "credito", 0)])).toEqual([]);
  });
  it("sabe quando já está tudo lançado", () => {
    const s = base({ payments: [{ id: "1", kind: "pix", amountCents: 1, receivedCents: null, person: "x" }] });
    expect(alreadyImported(s, [pc("m:1")])).toBe(true);
    expect(alreadyImported(s, [pc("1")])).toBe(false);
    expect(alreadyImported(base(), [])).toBe(false);
  });
});

describe("splitConfig (a divisão mudou?)", () => {
  it("ignora pagamentos, total, ordem e o que não vale no modo", () => {
    const a = base({ mode: "igual", people: 3, comandaIds: ["a", "b"], owners: { x: [0] }, totalCents: 1 });
    expect(splitConfig(a)).toBe(splitConfig({ ...a, comandaIds: ["b", "a"], owners: {}, totalCents: 9 } as typeof a));
    expect(splitConfig(a)).not.toBe(splitConfig({ ...a, people: 4 }));
    expect(splitConfig(a)).not.toBe(splitConfig({ ...a, service: false }));
    const m = { x: { a: 1, b: 1 }, y: { b: 2 } };
    expect(splitConfig({ ...a, mode: "comanda", moves: m })).toBe(splitConfig({ ...a, mode: "comanda", moves: { y: { b: 2 }, x: { b: 1, a: 1 } }, people: 7 }));
  });
});

describe("splitFor (aviso no Ao vivo)", () => {
  it("a mais nova que cita a comanda, sem as de ontem", () => {
    const now = 100 * 3_600_000;
    const s = (id: string, ids: string[], h: number) => base({ id, comandaIds: ids, sentAt: now - h * 3_600_000 });
    expect(splitFor([s("velha", ["a"], 30), s("x", ["a"], 3), s("y", ["a", "b"], 1)], ["a"], now)?.id).toBe("y");
    expect(splitFor([s("velha", ["a"], 30)], ["a"], now)).toBeNull();
    expect(splitFor([s("x", ["a"], 1)], ["z"], now)).toBeNull();
  });
});
