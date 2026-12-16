import { describe, expect, it } from "vitest";
import { computeBill, splitByOwners, type BillComanda, type BillLine } from "../bill";
import { DEFAULT_CLOSING_RULES } from "../closingRules";
import { pendingChanges, pendingFor, pendingDocFrom, sanitizePendingConta, splitSourceFrom } from "../pendingConta";

const THU = Date.parse("2026-12-11T00:00:00Z");
const line = (id: string, code: number, name: string, unitCents: number, qty = 1): BillLine => ({ id, kind: "item", code, name, detail: "", qty, unitCents });
const comanda = (id: string, number: number, lines: BillLine[]): BillComanda => ({ id, number, table: 5, openedAt: THU, lines });

const bill = computeBill([comanda("c1", 12, [line("a", 101, "Pizza", 8000), line("b", 201, "Cerveja", 1000, 4)])], DEFAULT_CLOSING_RULES, [], { service: true, autoCombos: true });

describe("conta impressa (aguardando pagamento)", () => {
  it("guarda o que é preciso para dividir por item, sem o resto da conta", () => {
    const src = splitSourceFrom(bill);
    expect(src.totalCents).toBe(bill.totalCents);
    expect(src.rows.map((r) => r.label)).toEqual(bill.rows.filter((r) => r.netCents > 0).map((r) => r.label));
    // Dividir pela foto dá o mesmo que pela conta inteira
    const owners = { [bill.rows[0].key]: [0] };
    expect(splitByOwners(src, owners, 2)).toEqual(splitByOwners(bill, owners, 2));
  });

  it("monta o documento e lê de volta igual", () => {
    const doc = pendingDocFrom({
      treino: true,
      comandas: [{ id: "c1", number: 12, table: 5, orderCount: 3 }],
      options: { service: true, autoCombos: true, consumo: true, skipCombos: [] },
      adjustments: [],
      split: { mode: "comanda", people: 3, owners: { [bill.rows[0].key]: [0, 2] }, moves: { [bill.rows[0].key]: { c1: 1, c9: 2 } } },
      payments: [{ id: "p1", methodId: "pix", methodName: "Pix", kind: "pix", amountCents: 1000, receivedCents: null, person: "Pessoa 1" }],
      bill,
      byName: "Ana",
    });
    const back = sanitizePendingConta("x", { ...doc, printedAt: THU });
    expect(back.comandaIds).toEqual(["c1"]);
    expect(back.split).toEqual({ mode: "comanda", people: 3, owners: { [bill.rows[0].key]: [0, 2] }, moves: { [bill.rows[0].key]: { c1: 1, c9: 2 } } });
    expect(back.payments[0].amountCents).toBe(1000);
    expect(back.printed.orderCounts).toEqual({ c1: 3 });
    expect(back.printed.totalCents).toBe(bill.totalCents);
    expect(back.printedAt).toBe(THU);
  });

  it("documento estragado vira conta vazia, sem quebrar", () => {
    const p = sanitizePendingConta("x", { comandaIds: "c1", split: { mode: "nada", people: 999, owners: [{ key: 1 }] }, payments: [{}] });
    expect(p.comandaIds).toEqual([]);
    expect(p.split.mode).toBe("livre");
    expect(p.split.people).toBe(30);
    expect(p.split.owners).toEqual({});
    expect(p.payments[0].amountCents).toBe(0);
  });

  it("pedido novo depois da impressão: diz em qual comanda", () => {
    const p = sanitizePendingConta("x", { comandaIds: ["c1", "c2"], numbers: [12, 13], printedAt: 1000, printed: { orderCounts: { c1: 2, c2: 1 } } });
    expect(pendingChanges(p, [{ id: "c1", number: 12, orderCount: 2 }, { id: "c2", number: 13, orderCount: 1 }])).toEqual([]);
    expect(pendingChanges(p, [{ id: "c1", number: 12, orderCount: 3 }, { id: "c2", number: 13, orderCount: 1 }])).toEqual([12]);
  });

  it("acha a conta impressa de uma comanda", () => {
    const a = sanitizePendingConta("a", { comandaIds: ["c1", "c2"] });
    const b = sanitizePendingConta("b", { comandaIds: ["c3"] });
    expect(pendingFor([a, b], "c2")?.id).toBe("a");
    expect(pendingFor([a, b], "c9")).toBeNull();
  });
});

describe("conta junta no Ao vivo", () => {
  const conta = (id: string, comandaIds: string[], printedAt: number | null = 1000) =>
    sanitizePendingConta(id, {
      treino: true,
      comandaIds,
      numbers: comandaIds.map((_, i) => 1001 + i),
      tables: [4],
      printedAt,
      printed: { totalCents: 100, serviceCents: 0, contaDiscountCents: 0, rows: [], byName: "Ana", orderCounts: Object.fromEntries(comandaIds.map((c) => [c, 1])) },
    });
  const c = (id: string) => ({ id, number: 1, orderCount: 1 });

  it("as comandas da mesma conta (2 ou mais) ficam juntas, no lugar da primeira; o resto segue sozinho", async () => {
    const { groupByConta } = await import("../pendingConta");
    const list = [c("a"), c("b"), c("c"), c("d")];
    const out = groupByConta(list, [conta("p1", ["d", "b"]), conta("p2", ["c"])]);
    expect(out.map((x) => ("pending" in x ? `[${x.comandas.map((y) => y.id).join("+")}]` : x.id))).toEqual(["a", "[b+d]", "c"]);
  });

  it("conta junta com uma só comanda visível (a outra fora da busca) não vira grupo", async () => {
    const { groupByConta } = await import("../pendingConta");
    const out = groupByConta([c("a"), c("b")], [conta("p1", ["b", "z"])]);
    expect(out.map((x) => ("pending" in x ? "grupo" : x.id))).toEqual(["a", "b"]);
  });

  it("conta em montagem (juntou, não imprimiu) não acusa pedido novo", () => {
    const draft = conta("p1", ["a", "b"], null);
    expect(draft.printedAt).toBeNull();
    expect(pendingChanges(draft, [{ id: "a", number: 1001, orderCount: 5 }])).toEqual([]);
  });
});

describe("mesa separada no Ao vivo", () => {
  const conta = (id: string, comandaIds: string[], grupo?: string, grupoN?: number) => sanitizePendingConta(id, { comandaIds, grupo, grupoN });
  const c = (id: string) => ({ id, number: 1, orderCount: 1 });
  const show = (out: ReturnType<typeof import("../pendingConta").groupByMesa<{ id: string }>>) =>
    out.map((x) =>
      "contas" in x ? `{${x.contas.map((k) => `${k.n}:${k.comandas.map((y) => y.id).join("+")}`).join(" ")}}` : "pending" in x ? `[${x.comandas.map((y) => y.id).join("+")}]` : x.id,
    );

  it("as contas do mesmo grupo ficam juntas, cada uma com o número dela, no lugar da primeira", async () => {
    const { groupByMesa } = await import("../pendingConta");
    const out = groupByMesa([c("x"), c("c"), c("a"), c("b")], [conta("p1", ["a", "b"], "g", 1), conta("p2", ["c"], "g", 2)]);
    expect(show(out)).toEqual(["x", "{1:a+b 2:c}"]);
  });
  it("grupo com uma conta só visível vira conta junta (ou comanda sozinha)", async () => {
    const { groupByMesa } = await import("../pendingConta");
    expect(show(groupByMesa([c("a"), c("b")], [conta("p1", ["a", "b"], "g", 1), conta("p2", ["z"], "g", 2)]))).toEqual(["[a+b]"]);
    expect(show(groupByMesa([c("c")], [conta("p2", ["c"], "g", 2), conta("p1", ["z"], "g", 1)]))).toEqual(["c"]);
  });
  it("sem grupo: igual à conta junta de sempre", async () => {
    const { groupByMesa } = await import("../pendingConta");
    expect(show(groupByMesa([c("a"), c("b"), c("c")], [conta("p1", ["a", "c"])]))).toEqual(["[a+c]", "b"]);
  });
});
