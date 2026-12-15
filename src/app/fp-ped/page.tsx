"use client";
// TEMP fp: harness de captura (apagar depois)
import { useEffect, useState } from "react";
import { FpPermissionsContext } from "@/permissions/PermissionsProvider";
import LancarScreen, { type LancarServices } from "../(admin)/lancar/lancarScreen";
import ClosingRulesTab from "../(admin)/pedidos/closingRulesTab";
import SoldOutPanel, { type SoldOutServices } from "../(admin)/pedidos/soldOutPanel";
import PedidosPage from "../(admin)/pedidos/page";
import { DEFAULT_CLOSING_RULES } from "@/pedidos/closingRules";
import { DEFAULT_PEDIDOS_CONFIG } from "@/pedidos/config";
import LiveComandas, { type LiveServices, type LiveBilling } from "../(admin)/pedidos/liveComandas";
import { sanitizeComandaOrder } from "@/pedidos/orders";
import type { PendingConta } from "@/pedidos/pendingConta";

const opt = (id: string, code: number, priceCents: number, label = "") => ({ id, label, code, priceCents });
const sale = (options: ReturnType<typeof opt>[], addons: { id: string; label: string; priceCents: number }[] = []) => ({ active: true, sector: null, options, addons });
const items = [
  { id: "chopp", name: "Chopp Pilsen", type: "Bebidas", isVisible: true, sideDish: null, sale: sale([opt("p", 101, 1200, "300 ml"), opt("g", 102, 1600, "500 ml")]) },
  { id: "coca", name: "Coca-Cola", type: "Bebidas", isVisible: true, sideDish: null, sale: sale([opt("o", 103, 700)]) },
  { id: "caipi", name: "Caipirinha", type: "Bebidas", isVisible: true, sideDish: null, sale: sale([opt("o", 110, 2200)], [{ id: "v", label: "Vodka", priceCents: 500 }]) },
  { id: "batata", name: "Batata frita", type: "Porções", isVisible: true, sideDish: null, sale: sale([opt("o", 201, 3200)]) },
  { id: "calab", name: "Pizza Calabresa", type: "Pizzas", isVisible: true, sideDish: null, sale: sale([opt("o", 301, 5900)]) },
];
const catalog = { items, combos: [], categories: [{ name: "Bebidas", order: 1, subtypes: [] }, { name: "Porções", order: 2, subtypes: [] }, { name: "Pizzas", order: 3, subtypes: [] }] } as never;
const config = { ...DEFAULT_PEDIDOS_CONFIG, categorySectors: { Bebidas: "Bar", "Porções": "Cozinha", Pizzas: "Cozinha" } };
const now = Date.now();
const comanda = (number: number, table: number, totalCents: number) => ({ id: `c${number}`, key: String(number), number, treino: false, status: "aberta", table, firstTable: table, openedAt: now - 3600_000, openedByName: "Ana", lastOrderAt: now - 600_000, lastWaiterName: "Ana", totalCents, itemCount: 3, orderCount: 2, closedAt: null, closedByName: "", contaId: null });
const open = [comanda(1001, 42, 8400), comanda(1002, 42, 3600), comanda(1003, 42, 0), comanda(1010, 12, 5000), comanda(1021, 1, 4200), comanda(1022, 2, 2600)];
const noop = () => () => {};
const rulesFor = () => ({ ...DEFAULT_CLOSING_RULES, quickNotes: [{ text: "sem gelo", categories: ["Bebidas"] }, { text: "sem cebola", categories: ["Pizzas", "Porções"] }, { text: "para viagem", categories: [] }] });

const LANCAR: LancarServices = {
  loadSaleCatalog: async () => catalog,
  subscribePedidosConfig: ((on: (c: typeof config) => void) => (on(config), () => {})) as never,
  subscribeExtras: ((on: (x: unknown[]) => void) => (on([]), () => {})) as never,
  subscribeSideDishes: ((on: (x: unknown[]) => void) => (on([]), () => {})) as never,
  subscribeOpenComanda: ((_k: string, on: (c: unknown) => void) => (on(null), () => {})) as never,
  subscribeOpenComandas: ((on: (c: unknown[]) => void) => (on(open), () => {})) as never,
  subscribeClosingRules: ((on: (r: unknown) => void) => (on(rulesFor()), () => {})) as never,
  subscribeSoldOutItems: ((on: (r: unknown) => void) => (on({ day: "", items: [] }), () => {})) as never,
  subscribeAgents: ((on: (a: unknown[]) => void) => (on([]), () => {})) as never,
  subscribeComandaOrders: noop as never,
  subscribePendingForComanda: noop as never,
  findClosedSince: (async () => []) as never,
  launchOrder: (async (input: { orderId: string; table: number }) => ({ comandaId: "c", orderId: input.orderId, printJobIds: [], table: input.table })) as never,
  newOrderId: () => Math.random().toString(36).slice(2),
  newPrintJobId: () => Math.random().toString(36).slice(2),
  createRoundJobs: (async () => []) as never,
};

// ── Ao vivo com contas em memória ──
const line = (code: number, name: string, qty: number, unitCents: number, sector = "Bar") => ({ key: `${code}-${Math.random().toString(36).slice(2, 6)}`, kind: "item", refId: name, optionId: "o", code, name, qty, unitCents, addons: [], side: null, notes: "", sector, parts: [] });
const ordersFor = (id: string) => {
  const n = Number(id.slice(1));
  const items = n === 1001 ? [line(102, "Chopp Pilsen (500 ml)", 3, 1600), line(201, "Batata frita", 1, 3200, "Cozinha")] : n === 1002 ? [line(110, "Caipirinha", 1, 2200), line(103, "Coca-Cola", 2, 700)] : [line(301, "Pizza Calabresa", 1, 5900, "Cozinha")];
  return [sanitizeComandaOrder(`o${n}`, { comandaId: id, number: n, table: 42, createdAt: now - 1800_000, waiterName: "Ana", totalCents: 0, items })];
};
let pend: PendingConta[] = [];
const pendSubs = new Set<(l: PendingConta[]) => void>();
const emit = () => pendSubs.forEach((f) => f([...pend]));
const basePend = (id: string, ids: string[], printedAt: number | null): PendingConta => ({ id, treino: false, comandaIds: ids, numbers: ids.map((x) => Number(x.slice(1))), tables: [42], options: { service: true, autoCombos: true, consumo: true, skipCombos: [] }, adjustments: [], split: { mode: "livre", people: 2, owners: {}, moves: {} }, payments: [], printed: { totalCents: 0, serviceCents: 0, contaDiscountCents: 0, rows: [], byName: "", orderCounts: {} }, printedAt });
pend = [basePend("p1", ["c1001", "c1002"], null)];
const save = (id: string, d: { comandaIds: string[] }, printedAt: number | null) => {
  pend = [...pend.filter((p) => p.id !== id), { ...basePend(id, d.comandaIds, printedAt), ...(d as object), printedAt } as PendingConta];
  (window as unknown as { fpLog: string[] }).fpLog.push(`${printedAt ? "impressa" : "montagem"} ${id} ${d.comandaIds.join("+")}`);
  setTimeout(emit, 50);
};
const LIVE: LiveServices = {
  subscribeOpenComandas: ((on: (c: unknown[]) => void) => (on(open.filter((c) => c.table === 42)), () => {})) as never,
  subscribeComandaOrders: ((id: string, on: (o: unknown[]) => void) => (setTimeout(() => on(ordersFor(id)), 30), () => {})) as never,
  subscribeJobs: ((_a: unknown, on: (j: unknown[]) => void) => (on([]), () => {})) as never,
  resendJob: (async () => "") as never,
  cancelJob: (async () => {}) as never,
  cancelOrderLine: (async () => {}) as never,
  moveOrderLine: (async () => {}) as never,
  subscribeClosingRules: ((on: (r: unknown) => void) => (on(rulesFor()), () => {})) as never,
};
const BILLING: LiveBilling = {
  canDiscount: true,
  sectors: ["Bar", "Cozinha"],
  myName: "Ana",
  combos: [],
  menu: [],
  codeCategory: {},
  services: {
    subscribeComandaOrders: LIVE.subscribeComandaOrders,
    subscribeClosingRules: LIVE.subscribeClosingRules,
    subscribePaymentMethods: ((on: (m: unknown[]) => void) => (on([]), () => {})) as never,
    closeConta: (async () => "") as never,
    printConta: (async (x: { numbers: number[] }) => ((window as unknown as { fpLog: string[] }).fpLog.push(`papel ${x.numbers.join("+")}`), "j")) as never,
    subscribePendingContas: ((on: (l: PendingConta[]) => void) => (pendSubs.add(on), on([...pend]), () => void pendSubs.delete(on))) as never,
    savePrintedConta: (async (id: string | null, d: { comandaIds: string[] }) => { const k = id ?? `n${Math.random().toString(36).slice(2, 6)}`; save(k, d, Date.now()); return k; }) as never,
    saveDraftConta: (async (d: { comandaIds: string[] }) => { const k = `n${Math.random().toString(36).slice(2, 6)}`; save(k, d, null); return k; }) as never,
    saveDraftContaAt: (async (id: string, d: { comandaIds: string[] }) => save(id, d, null)) as never,
    updatePendingConta: (async () => {}) as never,
    deletePendingConta: (async (id: string) => { pend = pend.filter((p) => p.id !== id); (window as unknown as { fpLog: string[] }).fpLog.push(`apaga ${id}`); setTimeout(emit, 50); }) as never,
    openEmptyComanda: (async () => {}) as never,
    subscribeTableSplits: ((_id: string, on: (l: unknown[]) => void) => (on([]), () => {})) as never,
    deleteTableSplit: (async () => {}) as never,
  },
};

const SOLD: SoldOutServices = {
  subscribeSideDishes: ((on: (x: unknown[]) => void) => (on([{ id: "s1", name: "Molho barbecue", available: false }, { id: "s2", name: "Cheddar", available: true }]), () => {})) as never,
  setSideDishAvailable: (async () => {}) as never,
  subscribeSoldOutItems: ((on: (r: unknown) => void) => (on({ day: "", items: [] }), () => {})) as never,
  saveSoldOutItems: (async () => {}) as never,
};

const perms = { ready: true, uid: "u1", me: { name: "Ana", email: "ana@x", photoUrl: null, photoSource: null, sessionsRevokedAt: null, achievements: [] }, access: { kind: "full" }, can: () => true, canAny: () => true } as never;

export default function Fp() {
  const [v, setV] = useState<string | null>(null);
  useEffect(() => {
    (window as unknown as { fpLog: string[] }).fpLog = [];
    setV(new URLSearchParams(location.search).get("v") ?? "lancar");
  }, []);
  if (!v) return null;
  return (
    <FpPermissionsContext.Provider value={perms}>
      <div id="fp-ready" />
      {v === "lancar" && <div className="h-dvh"><LancarScreen services={LANCAR} /></div>}
      {v === "regras" && (
        <div className="mx-auto max-w-3xl p-3">
          <ClosingRulesTab rules={rulesFor()} failed={false} canEdit sectors={["Bar", "Cozinha"]} catalog={catalog} onSave={async () => {}} agents={[{ computer: "CAIXA-PC", version: "0.5.2" }]} />
        </div>
      )}
      {v === "emfalta" && (
        <div className="mx-auto max-w-3xl p-3">
          <SoldOutPanel services={SOLD} active items={items.map((i) => ({ refId: i.id, name: i.name, codes: i.sale.options.map((o) => o.code) }))} />
        </div>
      )}
      {v === "pagina" && <div className="h-dvh"><PedidosPage /></div>}
      {v === "aovivo" && (
        <div className="mx-auto max-w-5xl p-3"><LiveComandas services={LIVE} billing={BILLING} /></div>
      )}
    </FpPermissionsContext.Provider>
  );
}