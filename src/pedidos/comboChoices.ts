/**
 * Como mostrar os itens de uma parte do combo (Cardápio de vendas → Combos):
 * por categoria e por item, sem repetir o que é igual. "Pizzas (Broto) · 16" em
 * vez de 16 vezes "(Broto)", e "Refrigerante Lata · todas as 6 opções" em vez
 * de uma etiqueta para cada sabor. Só cálculo.
 */
import type { ComboSlot } from "./catalog";

/** Uma opção que dá para escolher num combo (item configurado + variação). */
export type PickableOption = {
  itemId: string;
  optionId: string;
  /** Nome na comanda: "Refrigerante Lata (Soda)". */
  name: string;
  /** Só o item: "Refrigerante Lata". */
  item: string;
  /** Só a opção: "Soda" (vazio = preço único). */
  label: string;
  category: string;
  code: number | null;
};

export type ChoiceItem = {
  itemId: string;
  name: string;
  /** Ao lado do nome: "Broto", "todas as 6 opções", "2 de 6 opções" ou nada. */
  detail: string;
  /** Opções marcadas deste item (para o título da etiqueta). */
  labels: string[];
};
export type ChoiceGroup = {
  category: string;
  /** Opção igual em todos os itens da categoria (vai no título e sai das etiquetas). */
  common: string;
  items: ChoiceItem[];
};

type Choice = ComboSlot["choices"][number];
const key = (c: { itemId: string; optionId: string }) => `${c.itemId}:${c.optionId}`;

/** Itens marcados por categoria, na ordem do cardápio; `missing`: marcados que não existem mais. */
export function groupChoices(choices: Choice[], options: PickableOption[]): { groups: ChoiceGroup[]; missing: Choice[] } {
  const chosen = new Set(choices.map(key));
  const known = new Set(options.map(key));
  const byCategory = new Map<string, Map<string, PickableOption[]>>();
  const totals = new Map<string, number>();
  for (const o of options) {
    totals.set(o.itemId, (totals.get(o.itemId) ?? 0) + 1);
    if (!chosen.has(key(o))) continue;
    const items = byCategory.get(o.category) ?? new Map<string, PickableOption[]>();
    items.set(o.itemId, [...(items.get(o.itemId) ?? []), o]);
    byCategory.set(o.category, items);
  }
  const groups = [...byCategory].map(([category, items]) => {
    const list = [...items.values()];
    const first = list[0][0].label;
    const common = list.length > 1 && first && list.every((os) => os.length === 1 && os[0].label === first) ? first : "";
    return {
      category,
      common,
      items: list.map((os) => {
        const total = totals.get(os[0].itemId) ?? os.length;
        const detail = os.length === 1 ? (common ? "" : os[0].label) : os.length === total ? `todas as ${total} opções` : `${os.length} de ${total} opções`;
        return { itemId: os[0].itemId, name: os[0].item, detail, labels: os.map((o) => o.label).filter(Boolean) };
      }),
    };
  });
  return { groups, missing: choices.filter((c) => !known.has(key(c))) };
}

/** Marca ou desmarca várias de uma vez, sem repetir e até `max`. */
export function setChoices(choices: Choice[], list: { itemId: string; optionId: string }[], on: boolean, max: number): Choice[] {
  const target = new Set(list.map(key));
  if (!on) return choices.filter((c) => !target.has(key(c)));
  const have = new Set(choices.map(key));
  return [...choices, ...list.filter((o) => !have.has(key(o))).map(({ itemId, optionId }) => ({ itemId, optionId }))].slice(0, max);
}
