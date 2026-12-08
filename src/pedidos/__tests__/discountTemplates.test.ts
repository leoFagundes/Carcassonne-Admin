import { describe, expect, it } from "vitest";
import { computeBill, type Adjustment, type BillComanda, type BillLine } from "../bill";
import { DEFAULT_CLOSING_RULES, sanitizeClosingRules } from "../closingRules";
import { applyTemplate, freeUnits, isFromTemplate, sanitizeDiscountTemplate, templateScope, type DiscountTemplate } from "../discountTemplates";

const line = (id: string, code: number, name: string, unitCents: number, qty = 1): BillLine => ({ id, kind: "item", code, name, detail: "", qty, unitCents });
const comandas: BillComanda[] = [
  { id: "a", number: 1001, table: 1, openedAt: Date.parse("2026-12-11T00:00:00Z"), lines: [line("L1", 101, "Chopp", 1800, 2), line("L2", 201, "Pizza", 4500), line("L3", 300, "Batata", 3000)] },
];
const CATS: Record<number, string> = { 101: "Bebidas", 201: "Pizzas", 300: "Petiscos" };
const T = (over: Partial<DiscountTemplate> = {}): DiscountTemplate => ({ id: "func", name: "Funcionário", bps: 2000, categories: ["Bebidas"], codes: [], active: true, ...over });
let n = 0;
const id = () => `n${++n}`;

describe("modelos de desconto", () => {
  it("lê do banco: nome, % entre 0,01 e 100, categorias e códigos; o resto sai", () => {
    expect(sanitizeDiscountTemplate({ id: "func", name: "  Funcionário ", bps: 2000, categories: ["Bebidas", "", 3], codes: [101, "x", 0] })).toEqual(T({ codes: [101] }));
    expect(sanitizeDiscountTemplate({ id: "x", name: "", bps: 1000 })).toBeNull();
    expect(sanitizeDiscountTemplate({ id: "x", name: "A", bps: 0 })).toBeNull();
    expect(sanitizeDiscountTemplate({ id: "x", name: "A", bps: 10001 })).toBeNull();
    expect(sanitizeClosingRules({ discounts: [T(), { name: "" }] }).discounts).toEqual([T()]);
    expect(DEFAULT_CLOSING_RULES.discounts).toEqual([]);
  });

  it("aplica % nos itens da categoria (todas as unidades) e marca o nome do modelo", () => {
    const adjs = applyTemplate(T(), comandas, [], CATS, "Leo", id);
    expect(adjs).toHaveLength(1);
    expect(adjs[0]).toMatchObject({ target: { kind: "linha", lineId: "L1", qty: 2 }, mode: "percentual", amount: 2000, reason: "Funcionário", byName: "Leo" });
    expect(isFromTemplate(adjs[0], T())).toBe(true);
    const bill = computeBill(comandas, DEFAULT_CLOSING_RULES, adjs, { service: false, autoCombos: false });
    expect(bill.rows.find((r) => r.label === "Chopp")!.netCents).toBe(2880);
  });

  it("por código também; item que já tem ajuste fica como está", () => {
    const manual: Adjustment = { id: "m", target: { kind: "linha", lineId: "L2", qty: 1 }, mode: "cortesia", amount: 0, reason: "brinde", byName: "Leo" };
    const adjs = applyTemplate(T({ categories: ["Bebidas"], codes: [201, 300] }), comandas, [manual], CATS, "Leo", id);
    expect(adjs.map((a) => (a.target.kind === "linha" ? a.target.lineId : ""))).toEqual(["L1", "L3"]);
  });

  it("sem categoria e sem código: desconto na conta toda", () => {
    const adjs = applyTemplate(T({ categories: [], codes: [], bps: 1000 }), comandas, [], CATS, "Leo", id);
    expect(adjs).toEqual([expect.objectContaining({ target: { kind: "conta" }, mode: "percentual", amount: 1000 })]);
  });

  it("descreve o alcance do modelo", () => {
    expect(templateScope(T({ categories: ["Bebidas", "Pizzas"], codes: [300] }))).toBe("Bebidas, Pizzas e 1 item");
    expect(templateScope(T({ categories: [], codes: [1, 2] }))).toBe("2 itens");
    expect(templateScope(T({ categories: [], codes: [] }))).toBe("conta toda");
  });
});

describe("modelos de desconto e combos", () => {
  it("só nas unidades fora de combo: o combo continua montado", () => {
    const rules = { ...DEFAULT_CLOSING_RULES, combos: [{ id: "c", name: "Promo", priceCents: 5000, active: true, slots: [{ id: "b", label: "Bebida", codes: [101], entrada: false }, { id: "p", label: "Pizza", codes: [201], entrada: false }] }] };
    const opts = { service: false, autoCombos: true };
    const before = computeBill(comandas, rules, [], opts);
    const free = freeUnits(before);
    expect(free).toEqual({ L1: 1, L3: 1 });
    const adjs = applyTemplate(T(), comandas, [], CATS, "Leo", id, free);
    expect(adjs.map((a) => a.target)).toEqual([{ kind: "linha", lineId: "L1", qty: 1 }]);
    const after = computeBill(comandas, rules, adjs, opts);
    expect(after.rows.some((r) => r.type === "combo")).toBe(true);
  });
});
