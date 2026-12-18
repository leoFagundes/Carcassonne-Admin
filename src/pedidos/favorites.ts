/**
 * Favoritos do Lançar: cada conta escolhe os seus itens (estrela no Lançar) e
 * eles viram a primeira categoria do cardápio. O gerente liga ou desliga para
 * todos em Pedidos → Regras → Lançar. Ficam no documento da própria conta
 * (admins/{uid}.launchFavorites), que a tela já lê: nenhuma leitura a mais.
 *
 * A chave é o item e o tamanho ("i:<item>:<opção>") ou o combo ("c:<combo>"),
 * não o código: trocar o código no cardápio de vendas não perde o favorito.
 */
import type { LaunchCombo, LaunchEntry, LaunchGroup, LaunchMenu } from "./orders";

export const MAX_FAVORITES = 40;
const MAX_KEY_LEN = 200;

export function favoriteKey(entry: LaunchEntry): string {
  return entry.kind === "combo" ? `c:${entry.refId}` : `i:${entry.refId}:${entry.optionId}`;
}

const looksLikeKey = (v: unknown): v is string => typeof v === "string" && v.length <= MAX_KEY_LEN && /^(i:[^:]+:.+|c:.+)$/.test(v);

/** O que veio do banco: só chaves válidas, sem repetir, até o limite. */
export function sanitizeFavorites(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const v of raw) {
    if (looksLikeKey(v) && !out.includes(v)) out.push(v);
    if (out.length === MAX_FAVORITES) break;
  }
  return out;
}

/** Põe no fim ou tira. Cheio: devolve a mesma lista (a tela avisa). */
export function toggleFavorite(list: string[], key: string): string[] {
  if (list.includes(key)) return list.filter((k) => k !== key);
  if (list.length >= MAX_FAVORITES) return list;
  return [...list, key];
}

/**
 * A categoria Favoritos, na ordem do cardápio: cada tamanho é uma linha com o
 * nome completo ("Chopp (500ml)"). O que saiu do cardápio simplesmente some.
 */
export function favoriteEntries(menu: LaunchMenu, keys: string[]): { groups: LaunchGroup[]; combos: LaunchCombo[] } {
  if (!keys.length) return { groups: [], combos: [] };
  const wanted = new Set(keys);
  const groups: LaunchGroup[] = [];
  for (const c of menu.categories)
    for (const g of c.groups)
      for (const o of g.options)
        if (wanted.has(favoriteKey(o))) groups.push({ itemId: `${g.itemId}:${o.optionId}`, name: o.name, subtype: "", options: [o] });
  const combos = menu.combos.filter((c) => wanted.has(favoriteKey(c)));
  return { groups, combos };
}
