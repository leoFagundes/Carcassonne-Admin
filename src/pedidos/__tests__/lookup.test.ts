import { describe, expect, it } from "vitest";
import { DEFAULT_CLOSING_RULES } from "../closingRules";
import { comandaPreview, lastClosedToday } from "../lookup";
import { sanitizeComanda, type Comanda, type ComandaOrder, type OrderLine } from "../orders";

const H = 3_600_000;
// Quinta 2026-12-10 23:00 em Brasília (02:00Z do dia 11)
const NOW = Date.parse("2026-12-11T02:00:00Z");

const comanda = (over: Partial<Comanda> = {}): Comanda => ({
  ...sanitizeComanda("c1", { key: "T1001", number: 1001, treino: true, status: "aberta", table: 5, openedAt: NOW - 2 * H }),
  openedAt: NOW - 2 * H,
  ...over,
});

const line = (over: Partial<OrderLine>): OrderLine => ({
  key: "k1",
  kind: "item",
  refId: "r",
  optionId: "o",
  code: 101,
  name: "Chopp",
  qty: 1,
  unitCents: 1800,
  addons: [],
  side: null,
  notes: "",
  sector: "Bar",
  parts: [],
  ...over,
});
const order = (id: string, items: OrderLine[]): ComandaOrder =>
  ({ id, comandaId: "c1", number: 1001, table: 5, createdAt: NOW - H, waiterName: "Ana", totalCents: 0, items, printJobIds: [] }) as unknown as ComandaOrder;

describe("consulta de comanda", () => {
  it("lê quando e quem fechou", () => {
    const c = sanitizeComanda("x", { status: "fechada", closedAt: { toMillis: () => 123 }, closedByName: " Leo ", contaId: "k9" });
    expect(c).toMatchObject({ status: "fechada", closedAt: 123, closedByName: "Leo", contaId: "k9" });
    expect(sanitizeComanda("y", {})).toMatchObject({ closedAt: null, closedByName: "", contaId: null });
  });

  it("fechada hoje: a mais recente do dia de trabalho; de outro dia não conta", () => {
    const cedo = comanda({ id: "a", status: "fechada", closedAt: NOW - 3 * H, closedByName: "Ana" });
    const tarde = comanda({ id: "b", status: "fechada", closedAt: NOW - H, closedByName: "Leo" });
    const ontem = comanda({ id: "c", status: "fechada", closedAt: NOW - 26 * H });
    const aberta = comanda({ id: "d" });
    expect(lastClosedToday([cedo, ontem, tarde, aberta], NOW)?.id).toBe("b");
    expect(lastClosedToday([ontem, aberta], NOW)).toBeNull();
  });

  it("prévia da conta: itens, entrada do dia e serviço, como no fechamento", () => {
    const bill = comandaPreview(comanda(), [order("o1", [line({ qty: 2 })]), order("o2", [line({ key: "k2", name: "Batata", code: 201, unitCents: 3000, sector: "Cozinha" })])], DEFAULT_CLOSING_RULES);
    // 2x Chopp 36 + Batata 30 + Entrada (quinta) 25 = 91; serviço 10% sem a entrada = 6,60
    expect(bill.subtotalCents).toBe(9100);
    expect(bill.serviceCents).toBe(660);
    expect(bill.totalCents).toBe(9760);
    expect(bill.rows.map((r) => r.label)).toEqual(["Chopp", "Batata", "Entrada"]);
  });

  it("item que não imprime entra na conta normalmente", () => {
    const bill = comandaPreview(comanda(), [order("o1", [line({ name: "Coca", unitCents: 700, sector: "-" })])], DEFAULT_CLOSING_RULES);
    expect(bill.rows[0]).toMatchObject({ label: "Coca", netCents: 700 });
  });
});
