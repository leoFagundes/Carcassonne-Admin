/**
 * Quem lançou o quê numa comanda (consulta do Lançar e Ao vivo): um grupo por
 * garçom, com quantos itens e quanto deu. O nome do cliente é outra coisa: fica
 * na comanda e serve para achar de quem ela é.
 */
import { liveLines, liveQty, orderTotalCents, type ComandaOrder } from "./orders";

export type WaiterGroup = { key: string; name: string; items: number; totalCents: number; orders: number };

/** Itens que vieram de outra comanda: quem está no envio é quem transferiu, não quem lançou. */
const MOVED = "transferidos";
export const waiterKey = (o: ComandaOrder) => (o.transfer ? MOVED : `${o.createdBy}|${o.waiterName.toLowerCase()}`);

/** Um por garçom, na ordem em que lançaram (os transferidos por último). */
export function waiterGroups(orders: ComandaOrder[]): WaiterGroup[] {
  const by = new Map<string, WaiterGroup>();
  for (const o of orders) {
    const key = waiterKey(o);
    const g = by.get(key) ?? { key, name: o.transfer ? "De outra comanda" : o.waiterName || "Garçom", items: 0, totalCents: 0, orders: 0 };
    g.orders++;
    g.items += o.items.reduce((n, l) => n + (l.tag === "obs" ? 0 : liveQty(o, l)), 0);
    g.totalCents += orderTotalCents(liveLines(o));
    by.set(key, g);
  }
  const list = [...by.values()];
  return [...list.filter((g) => g.key !== MOVED), ...list.filter((g) => g.key === MOVED)];
}

/** Só os envios deste garçom; sem filtro (ou garçom que não está mais na lista), todos. */
export function ordersOf(orders: ComandaOrder[], key: string | null): ComandaOrder[] {
  if (!key || !orders.some((o) => waiterKey(o) === key)) return orders;
  return orders.filter((o) => waiterKey(o) === key);
}
