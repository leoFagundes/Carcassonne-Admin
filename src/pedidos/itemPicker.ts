/**
 * Escolher itens do cardápio de vendas numa lista (modelos de desconto, combos
 * antigos): busca por nome ou código e filtro por categoria.
 */
import { saleItemName, type MenuSale } from "./catalog";
import { isCodeTerm, matchesCode, matchesSearch } from "./orders";

export type PickItem = { code: number; name: string; category: string };

/** Cada variação com código (ativa ou não), em ordem de código. */
export function pickItemsFrom(items: { name: string; type: string; sale: MenuSale | null }[]): PickItem[] {
  return items
    .flatMap((it) => (it.sale?.options ?? []).flatMap((o) => (o.code === null ? [] : [{ code: o.code, name: saleItemName(it.name, o), category: it.type }])))
    .sort((a, b) => a.code - b.code);
}

/** Busca (nome sem acento ou começo do código; número: o código exato, os que começam com ele e o nome) e categoria ("" = todas). */
export function filterPickItems(list: PickItem[], term: string, category: string, max = 60): PickItem[] {
  const t = term.trim();
  const found = list.filter((i) => (!category || i.category === category) && matchesSearch(i.name, i.code, t));
  const rank = (i: PickItem) => (i.code === Number(t) ? 0 : matchesCode(i.code, t) ? 1 : 2);
  if (isCodeTerm(t)) found.sort((a, b) => rank(a) - rank(b));
  return found.slice(0, max);
}
