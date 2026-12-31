import { describe, expect, it } from "vitest";
import { computeBill, sharedOutOf, wholeGross, type Adjustment, type BillComanda, type BillLine, type BillOptions } from "../bill";
import { DEFAULT_CLOSING_RULES } from "../closingRules";
import { billPrintRows, contaDocFrom, printableFromBill, sanitizeBillOptions, sanitizeConta } from "../contas";
import { dayItems } from "../dayListing";
import { daySummary } from "../daySummary";
import { lockText, reopenedDraft, type PendingConta } from "../pendingConta";
import { hasExtras } from "../tableContas";
import { cancelProblem } from "../cancelComanda";
import { allocateShared, hasShared, sanitizeShared, syncShared, type SharedIn, type SharedLine, type SharedOut, type SyncContext } from "../sharedLines";

const THU = Date.parse("2026-12-11T00:00:00Z");
const line = (id: string, name: string, unitCents: number, qty = 1): BillLine => ({ id, kind: "item", code: 201, name, detail: "", qty, unitCents });
const comanda = (id: string, number: number, lines: BillLine[]): BillComanda => ({ id, number, table: 5, openedAt: THU, lines });
const ON: BillOptions = { service: true, autoCombos: true };
const R = DEFAULT_CLOSING_RULES;

const out = (over: Partial<SharedOut> = {}): SharedOut => ({
  id: "d1",
  dir: "out",
  key: "item:p:-",
  lineId: "p",
  comandaId: "a",
  number: 1001,
  ownW: 1,
  to: [{ comandaId: "b", number: 1003, w: 1, cents: 0, serviceBaseCents: 0 }],
  ...over,
});
const A = (shared: SharedLine[], adjs: Adjustment[] = [], price = 6001) => computeBill([comanda("a", 1001, [line("p", "Pizza", price)])], R, adjs, { ...ON, shared });
const B = (shared: SharedLine[]) => computeBill([comanda("b", 1003, [line("q", "Chopp", 1500)])], R, [], { ...ON, shared });
const NONE = A([]);

describe("dividir item com outra conta do grupo", () => {
  it("as duas contas somam exatamente o item, com entrada e serviço certos", () => {
    const shared = [out()];
    const a = A(shared);
    const ins = sharedOutOf(a, shared);
    const b = B(ins);
    expect(ins).toMatchObject([{ comandaId: "b", cents: 3000, serviceBaseCents: 3000, fromNumber: 1001, wholeCents: 6001, code: 201 }]);
    expect(a.rows[0]).toMatchObject({ netCents: 3001, serviceBaseCents: 3001 });
    expect(a.subtotalCents + b.subtotalCents).toBe(NONE.subtotalCents + B([]).subtotalCents);
    expect(a.serviceBaseCents + b.serviceBaseCents).toBe(6001 + 1500);
    expect(b.byComanda[0].totalCents).toBe(b.totalCents);
    expect(a.rows[0].share?.note).toBe("dividido com 1003 · valor cheio R$ 60,01");
    expect(b.rows.find((r) => r.share)?.share?.note).toBe("parte da comanda 1001 · valor cheio R$ 60,01");
  });

  it("três partes: nenhum centavo some", () => {
    const shared = [out({ to: ["b", "c"].map((id, i) => ({ comandaId: id, number: 1003 + i, w: 1, cents: 0, serviceBaseCents: 0 })) })];
    for (const price of [1, 2, 100, 101, 5999, 6000]) {
      const a = A(shared, [], price);
      expect(a.rows[0].netCents + sharedOutOf(a, shared).reduce((s, x) => s + x.cents, 0)).toBe(price);
    }
  });

  it("só quem está de fora paga", () => {
    const a = A([out({ ownW: 0 })]);
    expect(a.rows[0].netCents).toBe(0);
    expect(a.rows[0].share).toMatchObject({ note: "pago por 1003 · valor cheio R$ 60,01", to: [{ cents: 6001 }] });
  });

  it("desconto no item vale sobre o valor cheio e segue dividido (a chave da linha muda)", () => {
    const shared = [out()];
    const a = A(shared, [{ id: "x", target: { kind: "linha", lineId: "p", qty: 1 }, mode: "percentual", amount: 1000, reason: "Demora", byName: "G" }], 6000);
    expect(a.rows[0]).toMatchObject({ netCents: 2700, discountCents: 600, grossCents: 3300 });
    expect(wholeGross(a.rows[0])).toBe(6000);
    expect(sharedOutOf(a, shared)[0].cents).toBe(2700);
  });

  it("conta que já fechou fica com a parte dela; o resto se ajusta", () => {
    const to = [
      { comandaId: "b", number: 1003, w: 1, cents: 2000, serviceBaseCents: 2000, fixed: true },
      { comandaId: "c", number: 1004, w: 1, cents: 0, serviceBaseCents: 0 },
    ];
    expect(allocateShared(6000, 1, to, [2000, 0])).toEqual({ own: 2000, to: [2000, 2000] });
    // O item ficou mais barato depois que a outra pagou
    expect(allocateShared(3000, 1, to, [2000, 0])).toEqual({ own: 500, to: [2000, 500] });
    expect(allocateShared(1000, 1, to, [2000, 0])).toEqual({ own: 0, to: [2000, 0] });
    // Só sobrou quem já fechou: o que falta fica com o dono
    expect(allocateShared(3000, 0, [to[0]], [2000])).toEqual({ own: 1000, to: [2000] });
  });

  it("fechar uma não muda um centavo das outras", () => {
    for (let total = 1; total < 400; total += 7)
      for (const w of [[1, 1, 1], [2, 1, 1], [1, 2, 3], [0, 1, 1]]) {
        const to = [{ w: w[1] }, { w: w[2] }];
        const before = allocateShared(total, w[0], to, [0, 0]);
        expect(before.own + before.to[0] + before.to[1]).toBe(total);
        expect(allocateShared(total, w[0], [{ ...to[0], fixed: true }, to[1]], [before.to[0], 0])).toEqual(before);
      }
  });
});

describe("acertar a divisão com as outras contas da tela", () => {
  const ctx = (over: Partial<SyncContext> = {}): SyncContext => ({
    ids: ["a"],
    isOpen: () => true,
    isMate: (id) => id === "b",
    isReady: () => true,
    incoming: [],
    rows: new Map([["d1", { key: "item:p:-", lineId: "p", to: [{ comandaId: "b", number: 1003, w: 1, cents: 3000, serviceBaseCents: 3000 }] }]]),
    ...over,
  });
  const inB: SharedIn = { id: "d1", dir: "in", comandaId: "b", label: "Pizza", of: "item", qty: 1, cents: 3000, serviceBaseCents: 3000, fromId: "a", fromNumber: 1001, wholeCents: 6000 };

  it("guarda quanto ficou com cada uma e não muda de novo", () => {
    const r = syncShared([out()], ctx());
    expect(r.shared).toMatchObject([{ to: [{ cents: 3000 }] }]);
    expect(r.undone).toEqual([]);
    expect(syncShared(r.shared, ctx()).shared).toEqual(r.shared);
  });
  it("a outra fechou: trava", () => {
    expect(syncShared([out()], ctx({ isOpen: (id) => id !== "b" })).shared).toMatchObject([{ to: [{ cents: 3000, fixed: true }] }]);
  });
  it("a outra saiu do grupo sem fechar, o item sumiu ou a comanda dele saiu: desfaz", () => {
    expect(syncShared([out()], ctx({ isMate: () => false }))).toMatchObject({ shared: [], undone: ["d1"] });
    expect(syncShared([out()], ctx({ rows: new Map() }))).toMatchObject({ shared: [], undone: ["d1"] });
    expect(syncShared([out()], ctx({ ids: ["z"] }))).toMatchObject({ shared: [], undone: ["d1"] });
  });
  it("a de fora veio para esta conta: vira quem paga daqui", () => {
    expect(syncShared([out()], ctx({ ids: ["a", "b"], isMate: () => false }))).toMatchObject({ shared: [], undone: [], moved: [{ key: "item:p:-", comandaId: "b", w: 1, ownW: 1 }] });
  });
  it("quem recebe: segue a conta de lá; trava se ela fechou; espera carregar; some se desfez", () => {
    const c = (over: Partial<SyncContext> = {}) => ctx({ ids: ["b"], isMate: (id) => id === "a", rows: new Map(), ...over });
    expect(syncShared([], c({ incoming: [inB] })).shared).toEqual([inB]);
    expect(syncShared([inB], c({ incoming: [{ ...inB, cents: 2000 }] })).shared).toMatchObject([{ cents: 2000 }]);
    expect(syncShared([inB], c({ isOpen: () => false })).shared).toEqual([inB]);
    expect(syncShared([inB], c({ isReady: () => false })).shared).toEqual([inB]);
    expect(syncShared([inB], c()).shared).toEqual([]);
    expect(syncShared([inB], c({ isMate: () => false })).shared).toEqual([]);
    expect(syncShared([inB], c({ ids: ["z"], incoming: [inB] })).shared).toEqual([]);
  });
});

describe("divisão gravada", () => {
  const shared = [out()];
  const a = A(shared);
  const b = B(sharedOutOf(a, shared));
  const doc = (bill: typeof a, id: string, number: number, options: BillOptions) =>
    sanitizeConta(id, JSON.parse(JSON.stringify(contaDocFrom({ bill, treino: false, comandas: [{ id, number, table: 5 }], workday: "2026-12-10", options, rules: R, adjustments: [], split: { mode: "livre", shares: [] }, payments: [], closedBy: "u", closedByName: "Bia" }))));
  const ca = doc(a, "a", 1001, { ...ON, shared });
  const cb = doc(b, "b", 1003, { ...ON, shared: sharedOutOf(a, shared) });

  it("volta do banco igual; lixo sai", () => {
    expect(ca.options.shared).toEqual(shared);
    expect(ca.rows[0].share).toMatchObject({ dir: "out" });
    expect(sanitizeShared([null, { id: "x" }, { id: "x", dir: "out", comandaId: "a", key: "k", to: [] }, { id: "y", dir: "in", comandaId: "b", label: "P", cents: -1, fromId: "a" }])).toEqual([]);
    expect("shared" in sanitizeBillOptions({})).toBe(false);
  });
  it("Resumo do dia e listagem contam um item só, com o valor inteiro", () => {
    expect(daySummary([ca, cb]).topItems.find((x) => x.label === "Pizza")).toEqual({ label: "Pizza", qty: 1, cents: 6001 });
    expect(dayItems([ca, cb]).find((x) => x.label === "Pizza")).toMatchObject({ qty: 1, netCents: 6001, grossCents: 6001, code: 201 });
  });
  it("o papel diz com quem foi dividido", () => {
    const rows = billPrintRows(printableFromBill(b), { serviceOn: true });
    const i = rows.findIndex((r) => "left" in r && r.left === "1x Pizza");
    expect(rows[i]).toMatchObject({ right: "30,00" });
    expect(rows[i + 1]).toMatchObject({ sub: true });
    expect((rows[i + 1] as { left: string }).left).toContain("parte da comanda 1001");
  });
  it("reabrir traz a divisão de volta, sem os pagamentos", () => {
    const d = reopenedDraft(ca, [{ id: "a", number: 1001, table: 5, orderCount: 1 }]);
    expect(d.options.shared).toEqual(shared);
    expect(d.payments).toEqual([]);
  });
  it("fora do fechamento, as contas ficam travadas", () => {
    const p = { payments: [], options: { ...ON, shared } } as unknown as PendingConta;
    expect(lockText(p)).toMatch(/item dividido/);
    expect(lockText({ ...p, options: ON })).toBeNull();
    expect(hasShared(ON)).toBe(false);
    expect(hasExtras({ options: { ...ON, shared }, adjustments: [], payments: [], split: { mode: "livre", people: 2, owners: {}, moves: {} } })).toBe(true);
    expect(cancelProblem({ reason: "x", typed: "1001", number: 1001, joinedWith: [], shared: true })).toMatch(/dividido com outra conta/);
  });
});
