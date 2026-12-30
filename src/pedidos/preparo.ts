/**
 * Tela de preparo (Ao vivo → Preparo): os envios do Lançar como cartões, do
 * jeito que saem no papel de cada setor, para um tablet no bar ou na cozinha.
 * "Pronto", prioridade e itens riscados valem em todos os aparelhos (não
 * fecham nem mudam nada da comanda).
 */
import { splitBySector, type ComandaOrder, type OrderLine } from "./orders";

/** `movedTo`: unidades transferidas para outra comanda ("comanda 1005 · mesa 8"): ainda é para fazer, mas vai para lá. */
export type PrepItem = { qty: number; name: string; notes?: string; obs?: boolean; canceled?: boolean; movedTo?: string };
export type PrepSector = { sector: string; doneKey: string; items: PrepItem[] };
export type PrepCard = {
  orderId: string;
  comandaId: string;
  number: number;
  table: number;
  /** A comanda mudou de mesa depois do envio: a mesa de agora (null = a mesma). */
  nowTable: number | null;
  waiterName: string;
  createdAt: number;
  sectors: PrepSector[];
  /** Tudo do envio foi cancelado depois (a cozinha para de fazer). */
  allCanceled: boolean;
  /** Hora do último cancelamento do que está no cartão (null = não mudou). */
  changedAt: number | null;
  /** A comanda inteira foi cancelada (Ao vivo → Cancelar comanda): não fazer. */
  comandaCanceled: CanceledComanda | null;
};
/** Comanda cancelada: quando e por quê. */
export type CanceledComanda = { at: number; reason: string };
/** Pronto de cada envio + setor, com a hora em que marcou. */
export type DoneMap = Record<string, number>;
export type PrepOrder = "antigos" | "novos";
export type PrepLevel = "ok" | "atencao" | "atrasado";

/** Prontos guardados no aparelho somem depois disso. */
export const PREP_KEEP_MS = 24 * 3_600_000;

export const doneKey = (orderId: string, sector: string) => `${orderId}|${sector.toLowerCase()}`;

const canceledQty = (o: ComandaOrder, key: string) => (o.canceled[key] ?? []).reduce((s, e) => s + e.qty, 0);

/** `onlyTo` (comanda já fechada): fica só o que passou para uma comanda ainda aberta. */
function sectorsOf(o: ComandaOrder, sectorOrder: string[], tableOf: (orderId: string) => number | undefined, onlyTo: ((orderId: string) => boolean) | null): PrepSector[] {
  const active: OrderLine[] = [];
  const gone: OrderLine[] = [];
  const away: { line: OrderLine; to: string }[] = [];
  for (const l of o.items) {
    const out = l.tag === "obs" ? 0 : Math.min(l.qty, canceledQty(o, l.key));
    // Transferido: sai da conta desta comanda, mas a cozinha ainda faz (e entrega lá)
    let left = l.qty - out;
    for (const e of l.tag === "obs" ? [] : (o.moved[l.key] ?? [])) {
      const q = Math.min(left, e.qty);
      if (q <= 0) break;
      left -= q;
      if (onlyTo && !(e.toOrderId && onlyTo(e.toOrderId))) continue;
      const table = e.toOrderId ? tableOf(e.toOrderId) : undefined;
      away.push({ line: { ...l, qty: q }, to: `comanda ${e.toNumber ?? "?"}${table !== undefined ? ` · mesa ${table}` : ""}` });
    }
    if (onlyTo) continue;
    if (left > 0) active.push(left === l.qty ? l : { ...l, qty: left });
    if (out > 0) gone.push({ ...l, qty: out });
  }
  const bySector = new Map<string, PrepItem[]>();
  const add = (sector: string, items: PrepItem[]) => bySector.set(sector, [...(bySector.get(sector) ?? []), ...items]);
  for (const s of splitBySector(active, sectorOrder)) add(s.sector, s.items);
  for (const a of away) for (const s of splitBySector([a.line], sectorOrder)) add(s.sector, s.items.map((i) => ({ ...i, movedTo: a.to })));
  for (const s of splitBySector(gone, sectorOrder)) add(s.sector, s.items.map((i) => ({ ...i, canceled: true })));
  // Na ordem dos setores (a mesma do papel)
  const rank = (name: string) => {
    const i = sectorOrder.findIndex((x) => x.toLowerCase() === name.toLowerCase());
    return i < 0 ? sectorOrder.length : i;
  };
  return [...bySector.entries()]
    .sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0]))
    .map(([sector, items]) => ({ sector, doneKey: doneKey(o.id, sector), items }));
}

/** Os cartões a fazer: `sector` null = todos os setores. */
export function prepCards(
  orders: ComandaOrder[],
  opts: {
    sectorOrder: string[];
    sector: string | null;
    done: DoneMap;
    canceledComandas?: Record<string, CanceledComanda>;
    /** Mesa de agora de cada comanda aberta (pelo id). */
    currentTables?: Record<string, number>;
    /** Conta fechada sai da fila (com `currentTables`: o que não está lá já fechou). */
    hideClosed?: boolean;
  },
): PrepCard[] {
  const want = opts.sector?.toLowerCase() ?? null;
  const tables = new Map(orders.map((o) => [o.id, opts.currentTables?.[o.comandaId] ?? o.table]));
  const tableOf = (id: string) => tables.get(id);
  const isOpen = (comandaId: string) => !!opts.currentTables && comandaId in opts.currentTables;
  const comandaOf = new Map(orders.map((o) => [o.id, o.comandaId]));
  const openOrder = (id: string) => {
    const c = comandaOf.get(id);
    return !!c && isOpen(c);
  };
  const cards: PrepCard[] = [];
  for (const o of orders) {
    // Transferência: o item já foi pedido (e feito) pela comanda de origem
    if (o.treino || o.transfer || o.createdAt === null) continue;
    // Cancelada continua na tela (a cozinha precisa ver o aviso); fechada, sai
    const closed = !!opts.hideClosed && !isOpen(o.comandaId) && !opts.canceledComandas?.[o.comandaId];
    const all = sectorsOf(o, opts.sectorOrder, tableOf, closed ? openOrder : null);
    const sectors = all.filter((s) => (want === null || s.sector.toLowerCase() === want) && !(s.doneKey in opts.done));
    if (!sectors.length) continue;
    const real = all.flatMap((s) => s.items).filter((i) => !i.obs);
    const touched = sectors.some((s) => s.items.some((i) => i.canceled));
    const events = Object.values(o.canceled).flat();
    cards.push({
      orderId: o.id,
      comandaId: o.comandaId,
      number: o.number,
      table: o.table,
      nowTable: opts.currentTables?.[o.comandaId] !== undefined && opts.currentTables[o.comandaId] !== o.table ? opts.currentTables[o.comandaId] : null,
      waiterName: o.waiterName,
      createdAt: o.createdAt,
      sectors,
      allCanceled: real.length > 0 && real.every((i) => i.canceled),
      changedAt: touched && events.length ? Math.max(...events.map((e) => e.at)) : null,
      comandaCanceled: opts.canceledComandas?.[o.comandaId] ?? null,
    });
  }
  return cards;
}

export function prepLevel(createdAt: number, now: number, rule: { warnMinutes: number; lateMinutes: number }): PrepLevel {
  const min = (now - createdAt) / 60_000;
  if (min >= rule.lateMinutes) return "atrasado";
  if (min >= rule.warnMinutes) return "atencao";
  return "ok";
}

/** Envios priorizados neste aparelho (pelo id do envio), com a hora em que priorizou. */
export type PriorityMap = Record<string, number>;

/** Priorizados primeiro; entre eles e entre os outros, a ordem escolhida (empate: pela comanda). */
export function sortCards(cards: PrepCard[], order: PrepOrder, priority: PriorityMap = {}): PrepCard[] {
  const dir = order === "antigos" ? 1 : -1;
  const first = (c: PrepCard) => (c.orderId in priority ? 0 : 1);
  return [...cards].sort((a, b) => first(a) - first(b) || dir * (a.createdAt - b.createdAt) || a.number - b.number);
}

/** Itens riscados (já feitos) neste aparelho, pela chave do item. */
export type CheckedMap = Record<string, number>;

/**
 * Chave do item do cartão, para riscar: envio + setor + nome/observação + qual
 * repetição é. Não muda quando outra unidade é cancelada depois (o cancelado
 * vai para o fim e conta à parte).
 */
export function itemKey(orderId: string, sector: PrepSector, index: number): string {
  const it = sector.items[index];
  const base = `${it.canceled ? "x:" : ""}${it.name}|${it.notes ?? ""}`;
  let nth = 0;
  for (let i = 0; i < index; i++) {
    const o = sector.items[i];
    if (`${o.canceled ? "x:" : ""}${o.name}|${o.notes ?? ""}` === base) nth++;
  }
  return `${orderId}|${sector.sector.toLowerCase()}|${base}|${nth}`;
}

/** Quantos itens do cartão já foram riscados (sem contar observação nem cancelado). */
export function cardProgress(card: PrepCard, checked: CheckedMap): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (const s of card.sectors)
    s.items.forEach((it, i) => {
      if (it.obs || it.canceled) return;
      total++;
      if (itemKey(card.orderId, s, i) in checked) done++;
    });
  return { done, total };
}

export function pruneDone(done: DoneMap, now: number): DoneMap {
  return Object.fromEntries(Object.entries(done).filter(([, at]) => now - at < PREP_KEEP_MS));
}

/** Envios da mesma mesa na fila: a posição de cada um (só mesas com 2 ou mais). */
export function tableQueue(cards: PrepCard[]): Record<string, { pos: number; total: number }> {
  const byTable = new Map<number, PrepCard[]>();
  for (const c of cards) {
    const t = c.nowTable ?? c.table;
    byTable.set(t, [...(byTable.get(t) ?? []), c]);
  }
  const out: Record<string, { pos: number; total: number }> = {};
  for (const list of byTable.values()) {
    if (list.length < 2) continue;
    [...list].sort((a, b) => a.createdAt - b.createdAt || a.number - b.number).forEach((c, i) => (out[c.orderId] = { pos: i + 1, total: list.length }));
  }
  return out;
}

/** O que falta fazer, somado pelo nome (sem observação, cancelado nem riscado): o maior primeiro. */
export function prepTotals(cards: PrepCard[], checked: CheckedMap): { name: string; qty: number }[] {
  const sum = new Map<string, number>();
  for (const c of cards)
    for (const s of c.comandaCanceled ? [] : c.sectors)
      s.items.forEach((it, i) => {
        if (it.obs || it.canceled || itemKey(c.orderId, s, i) in checked) return;
        sum.set(it.name, (sum.get(it.name) ?? 0) + it.qty);
      });
  return [...sum.entries()].map(([name, qty]) => ({ name, qty })).sort((a, b) => b.qty - a.qty || a.name.localeCompare(b.name));
}

/** Média, em minutos inteiros, do envio ao pronto (null = nenhum pronto). */
export function avgPrepMinutes(list: { createdAt: number; at: number }[]): number | null {
  if (!list.length) return null;
  return Math.round(list.reduce((s, x) => s + Math.max(0, x.at - x.createdAt), 0) / list.length / 60_000);
}

/** Estado da tela de preparo, o mesmo em todos os aparelhos (um documento por dia de trabalho). */
export type PrepState = {
  done: DoneMap;
  priority: PriorityMap;
  checked: CheckedMap;
  /** Comandas canceladas no dia (pelo id da comanda): grava o Cancelar comanda; o Reabrir apaga. */
  canceled: Record<string, CanceledComanda>;
};
export const PREP_STATE_COLLECTION = "preparo";

const numberMap = (raw: unknown): Record<string, number> =>
  raw && typeof raw === "object" && !Array.isArray(raw)
    ? Object.fromEntries(Object.entries(raw as Record<string, unknown>).filter((e): e is [string, number] => typeof e[1] === "number" && Number.isFinite(e[1])))
    : {};

export function sanitizePrepState(raw: unknown): PrepState {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const canceled: Record<string, CanceledComanda> = {};
  if (r.canceled && typeof r.canceled === "object" && !Array.isArray(r.canceled))
    for (const [id, v] of Object.entries(r.canceled as Record<string, unknown>)) {
      const c = v && typeof v === "object" ? (v as Record<string, unknown>) : null;
      if (c && typeof c.at === "number" && Number.isFinite(c.at)) canceled[id] = { at: c.at, reason: typeof c.reason === "string" ? c.reason.slice(0, 80) : "" };
    }
  return { done: numberMap(r.done), priority: numberMap(r.priority), checked: numberMap(r.checked), canceled };
}
