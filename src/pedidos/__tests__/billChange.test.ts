import { describe, expect, it } from "vitest";
import { computeBill, type Adjustment, type BillComanda, type BillLine } from "../bill";
import { billChange } from "../billChange";
import { DEFAULT_CLOSING_RULES, type ClosingRules } from "../closingRules";

const THU = Date.parse("2026-12-11T00:00:00Z");
let seq = 0;
const line = (code: number, name: string, unitCents: number, qty = 1): BillLine => ({ id: `L${++seq}`, kind: "item", code, name, detail: "", qty, unitCents });
const comanda = (id: string, number: number, lines: BillLine[]): BillComanda => ({ id, number, table: 5, openedAt: THU, lines });
const PROMO: ClosingRules = {
  ...DEFAULT_CLOSING_RULES,
  combos: [
    {
      id: "carca",
      name: "CarcaPromo",
      priceCents: 7200,
      active: true,
      slots: [
        { id: "b", label: "Bebida", codes: [101], entrada: false },
        { id: "p", label: "Pizza", codes: [201], entrada: false },
        { id: "e", label: "Passaporte", codes: [], entrada: true },
      ],
    },
  ],
};
const ON = { service: true, autoCombos: true };
const adj = (a: Omit<Adjustment, "id" | "byName">): Adjustment => ({ id: `A${++seq}`, byName: "Gerente", ...a });

describe("Fechar conta: o que mudou no total", () => {
  const chopp = line(101, "Chopp", 1800);
  const pizza = line(201, "Pizza broto", 4500);
  const batata = line(300, "Batata", 3000);

  it("nada muda no total: nada a mostrar", () => {
    const a = computeBill([comanda("a", 1001, [batata])], DEFAULT_CLOSING_RULES, [], ON);
    const b = computeBill([comanda("a", 1001, [batata])], DEFAULT_CLOSING_RULES, [], ON);
    expect(billChange(a, b)).toBeNull();
  });

  it("serviço tirado: a diferença e o motivo", () => {
    const a = computeBill([comanda("a", 1001, [batata])], DEFAULT_CLOSING_RULES, [], ON);
    const b = computeBill([comanda("a", 1001, [batata])], DEFAULT_CLOSING_RULES, [], { ...ON, service: false });
    expect(billChange(a, b)).toEqual({ deltaCents: -300, reasons: ["serviço retirado"], rowKeys: [] });
    expect(billChange(b, a)?.reasons).toEqual(["serviço de volta"]);
  });

  it("combo que se formou: só o combo (os itens que entraram nele não viram motivo)", () => {
    const rulesOff = { ...PROMO, combos: [] };
    const a = computeBill([comanda("a", 1001, [chopp, pizza])], rulesOff, [], ON);
    const b = computeBill([comanda("a", 1001, [chopp, pizza])], PROMO, [], ON);
    const c = billChange(a, b)!;
    expect(c.deltaCents).toBe(b.totalCents - a.totalCents);
    expect(c.reasons).toEqual(["combo CarcaPromo"]);
    expect(c.rowKeys).toEqual([b.rows.find((r) => r.type === "combo")!.key]);
    expect(billChange(b, a)?.reasons).toEqual(["combo CarcaPromo desfeito"]);
  });

  it("cortesia e desconto numa linha", () => {
    const a = computeBill([comanda("a", 1001, [batata])], DEFAULT_CLOSING_RULES, [], ON);
    const cortesia = computeBill([comanda("a", 1001, [batata])], DEFAULT_CLOSING_RULES, [adj({ target: { kind: "linha", lineId: batata.id, qty: 1 }, mode: "cortesia", amount: 0, reason: "Aniversário" })], ON);
    expect(billChange(a, cortesia)?.reasons).toEqual(["cortesia em Batata"]);
    const desconto = computeBill([comanda("a", 1001, [batata])], DEFAULT_CLOSING_RULES, [adj({ target: { kind: "linha", lineId: batata.id, qty: 1 }, mode: "valor", amount: 500, reason: "Demorou" })], ON);
    expect(billChange(a, desconto)?.reasons).toEqual(["desconto em Batata"]);
    expect(billChange(desconto, a)?.reasons).toEqual(["desconto tirado de Batata"]);
  });

  it("cortesia em 1 de 3 (a linha se divide): só a cortesia, sem '+1x' nem '3 → 2'", () => {
    const tres = line(101, "Chopp", 1800, 3);
    const a = computeBill([comanda("a", 1001, [tres])], DEFAULT_CLOSING_RULES, [], ON);
    const b = computeBill([comanda("a", 1001, [tres])], DEFAULT_CLOSING_RULES, [adj({ target: { kind: "linha", lineId: tres.id, qty: 1 }, mode: "cortesia", amount: 0, reason: "Aniversário" })], ON);
    expect(billChange(a, b)?.reasons).toEqual(["cortesia em Chopp"]);
    expect(billChange(b, a)?.reasons).toEqual(["cortesia tirada de Chopp"]);
  });

  it("desconto na conta inteira", () => {
    const a = computeBill([comanda("a", 1001, [batata])], DEFAULT_CLOSING_RULES, [], ON);
    const b = computeBill([comanda("a", 1001, [batata])], DEFAULT_CLOSING_RULES, [adj({ target: { kind: "conta" }, mode: "percentual", amount: 1000, reason: "Amigo" })], ON);
    expect(billChange(a, b)?.reasons).toEqual(["desconto na conta"]);
  });

  it("pedido que chegou com a conta aberta", () => {
    const a = computeBill([comanda("a", 1001, [batata])], DEFAULT_CLOSING_RULES, [], ON);
    const novo = line(400, "Água", 600, 2);
    const b = computeBill([comanda("a", 1001, [batata, novo])], DEFAULT_CLOSING_RULES, [], ON);
    const c = billChange(a, b)!;
    expect(c.reasons).toEqual(["+2x Água"]);
    expect(c.rowKeys).toEqual([b.rows.find((r) => r.label === "Água")!.key]);
  });

  it("comanda que entrou ou saiu da conta: diz a comanda, não cada item", () => {
    const a = computeBill([comanda("a", 1001, [batata])], DEFAULT_CLOSING_RULES, [], ON);
    const b = computeBill([comanda("a", 1001, [batata]), comanda("b", 1002, [line(500, "Vinho", 9000)])], DEFAULT_CLOSING_RULES, [], ON);
    expect(billChange(a, b)?.reasons).toEqual(["comanda 1002 entrou"]);
    expect(billChange(b, a)?.reasons).toEqual(["comanda 1002 saiu"]);
  });
});

describe("Fechar conta: combo lançado que cobre a entrada", () => {
  it("diz que a entrada entrou no combo e que voltou a ser cobrada", () => {
    const carca: BillLine = { ...line(900, "CarcaPromo", 7200), kind: "combo", passports: 1 };
    const sem = computeBill([comanda("a", 1001, [])], DEFAULT_CLOSING_RULES, [], ON);
    const com = computeBill([comanda("a", 1001, [carca])], DEFAULT_CLOSING_RULES, [], ON);
    expect(billChange(sem, com)!.reasons).toContain("entrada incluída no combo");
    expect(billChange(com, sem)!.reasons).toContain("entrada fora do combo");
  });
});
