/**
 * Mapa do Ao vivo (Regras → Ao vivo → Mapa das mesas): a planta do pub com a
 * situação de cada mesa. A mesa da planta é achada pelo nome ("12" ou
 * "Mesa 12" = mesa 12 da comanda); comanda numa mesa que não está na planta
 * aparece à parte, em "fora do mapa".
 */
import { normalizeTableName } from "@/floorplan/day";
import { liveQty, MAX_TABLE, type ComandaOrder } from "./orders";

/** Livre = sem comanda (a mesa fica com a cor normal). */
export type MapTableState = "aberta" | "impressa" | "esquecida";

/** Cores da mesa no mapa (as mesmas ideias da Lista: âmbar = conta impressa, laranja = esquecida). */
export const MAP_STATE_META: Record<MapTableState, { label: string; fill: string; ink: string }> = {
  aberta: { label: "Com comanda", fill: "#7dd3fc", ink: "#06212e" },
  impressa: { label: "Conta impressa", fill: "#fcd34d", ink: "#2b1d02" },
  esquecida: { label: "Sem pedido há muito tempo", fill: "#fb923c", ink: "#2e1205" },
};

type MapComanda = { id: string; table: number; totalCents: number };

export type MapTableInfo<T> = {
  table: number;
  comandas: T[];
  totalCents: number;
  state: MapTableState;
  /** Alguma comanda da mesa acabou de receber pedido. */
  fresh: boolean;
};

/** Número da mesa pelo nome na planta ("Mesa 12" → 12); nome que não é número → null. */
export function tableNumberOf(label: string | undefined): number | null {
  const name = normalizeTableName(label ?? "");
  if (!/^\d+$/.test(name)) return null;
  const n = Number(name);
  return n >= 1 && n <= MAX_TABLE ? n : null;
}

export function liveMapView<T extends MapComanda>(
  tables: { id: string; label?: string; level: string }[],
  comandas: T[],
  opts: { printed: (c: T) => boolean; idle: (c: T) => boolean; fresh: (c: T) => boolean },
): {
  /** Mesa da planta (id do elemento) → o que está nela; mesa livre não entra. */
  byElement: Map<string, MapTableInfo<T>>;
  /** Mesa de comanda (número) → o que está nela (inclusive fora do mapa). */
  byTable: Map<number, MapTableInfo<T>>;
  /** Mesa da comanda → os elementos da planta com esse número. */
  elementsOf: Map<number, string[]>;
  /** Mesas com comanda que não estão na planta, em ordem de número. */
  offMap: MapTableInfo<T>[];
  /** Andar → quantas mesas com comanda. */
  levelBusy: Map<string, number>;
} {
  const grouped = new Map<number, T[]>();
  for (const c of comandas) grouped.set(c.table, [...(grouped.get(c.table) ?? []), c]);

  const byTable = new Map<number, MapTableInfo<T>>();
  for (const [table, list] of grouped) {
    const state: MapTableState = list.every(opts.printed) ? "impressa" : list.some((c) => !opts.printed(c) && opts.idle(c)) ? "esquecida" : "aberta";
    byTable.set(table, { table, comandas: list, totalCents: list.reduce((s, c) => s + c.totalCents, 0), state, fresh: list.some(opts.fresh) });
  }

  const byElement = new Map<string, MapTableInfo<T>>();
  const elementsOf = new Map<number, string[]>();
  const levelBusy = new Map<string, number>();
  for (const el of tables) {
    const n = tableNumberOf(el.label);
    if (n === null) continue;
    elementsOf.set(n, [...(elementsOf.get(n) ?? []), el.id]);
    const info = byTable.get(n);
    if (!info) continue;
    byElement.set(el.id, info);
    levelBusy.set(el.level, (levelBusy.get(el.level) ?? 0) + 1);
  }

  const offMap = [...byTable.values()].filter((i) => !elementsOf.has(i.table)).sort((a, b) => a.table - b.table);
  return { byElement, byTable, elementsOf, offMap, levelBusy };
}

/** O que a comanda tem agora, somado pelo nome (sem observações, cancelados e transferidos). */
export function itemSummary(orders: (Pick<ComandaOrder, "items"> & Partial<Pick<ComandaOrder, "canceled" | "moved">>)[]): { name: string; qty: number }[] {
  const qty = new Map<string, number>();
  for (const o of orders) {
    for (const l of o.items) {
      if (l.tag === "obs") continue;
      const n = liveQty(o, l);
      if (!n) continue;
      const name = l.side ? `${l.name} · ${l.side}` : l.name;
      qty.set(name, (qty.get(name) ?? 0) + n);
    }
  }
  return [...qty.entries()].map(([name, n]) => ({ name, qty: n }));
}

/** "R$ 1.254": reais arredondados, para caber em cima da mesa. */
export const shortBRL = (cents: number) => `R$ ${Math.round(cents / 100).toLocaleString("pt-BR")}`;
