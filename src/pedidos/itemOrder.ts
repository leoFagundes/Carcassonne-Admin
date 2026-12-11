/**
 * Posição dos itens dentro da categoria (Pedidos → Cardápio de vendas, setas
 * para cima e para baixo). Guardada em pedidosConfig/geral como
 * `itemOrder[categoria] = [ids na ordem]`. Item fora da lista (novo) fica
 * depois dos posicionados, na ordem de sempre (subcategoria e nome).
 */

export type ItemOrder = Record<string, string[]>;

export const MAX_ORDER_CATEGORIES = 80;
export const MAX_ORDER_ITEMS = 400;

/** Lista limpa: só textos, sem repetidos, com limites. */
export function sanitizeItemOrder(raw: unknown): ItemOrder {
  const out: ItemOrder = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [category, ids] of Object.entries(raw as Record<string, unknown>).slice(0, MAX_ORDER_CATEGORIES)) {
    const name = category.trim().slice(0, 60);
    if (!name || !Array.isArray(ids)) continue;
    const list = [...new Set(ids.filter((x): x is string => typeof x === "string" && !!x.trim()))].slice(0, MAX_ORDER_ITEMS);
    if (list.length) out[name] = list;
  }
  return out;
}

/** Comparador: primeiro os que têm posição (na ordem salva), depois o `fallback`. */
export function byItemOrder<T>(order: string[] | undefined, idOf: (x: T) => string, fallback: (a: T, b: T) => number): (a: T, b: T) => number {
  const pos = new Map((order ?? []).map((id, i) => [id, i]));
  return (a, b) => {
    const pa = pos.get(idOf(a));
    const pb = pos.get(idOf(b));
    if (pa !== undefined && pb !== undefined) return pa - pb;
    if (pa !== undefined) return -1;
    if (pb !== undefined) return 1;
    return fallback(a, b);
  };
}

/** Sobe (-1) ou desce (+1) o item na lista já ordenada. null = já está na ponta (ou não está na lista). */
export function moveInOrder(ids: string[], id: string, dir: -1 | 1): string[] | null {
  const i = ids.indexOf(id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= ids.length) return null;
  const next = [...ids];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}
