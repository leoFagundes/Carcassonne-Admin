/**
 * Extras cobrados à parte na linha do pedido: quantos de cada um e, nos que têm
 * uma lista de opções ("Molho extra": Barbecue, Alho…), quais foram escolhidas.
 * Cada opção escolhida é um extra com o mesmo preço. A quantidade vale para
 * cada unidade da linha (2 pastéis com 1 molho = 2 molhos na conta).
 */
import type { AddonList } from "./config";

/** `qty` só existe quando passa de 1; `choice`, quando saiu de uma lista. */
export type Addon = { id: string; label: string; priceCents: number; qty?: number; choice?: string };
/** O extra como o Lançar oferece: com as opções da lista e as que estão em falta. */
export type LaunchAddon = { id: string; label: string; priceCents: number; choices?: string[]; choicesOut?: string[] };

export const MAX_ADDON_QTY = 9;
/** Extras diferentes numa linha (opções diferentes contam separado). */
export const MAX_LINE_ADDONS = 20;

export const addonQty = (a: Pick<Addon, "qty">) => a.qty ?? 1;
/** O que os extras somam no preço de uma unidade. */
export const addonsCents = (list: Addon[]) => list.reduce((s, a) => s + a.priceCents * addonQty(a), 0);

const is = (a: Addon, id: string, choice?: string) => a.id === id && (a.choice ?? "") === (choice ?? "");

/** Quantos deste extra (e desta opção) estão marcados. */
export const pickedQty = (list: Addon[], id: string, choice?: string) => {
  const a = list.find((x) => is(x, id, choice));
  return a ? addonQty(a) : 0;
};

/** Muda a quantidade de um extra (0 tira). O que já estava fica no lugar. */
export function setAddonQty(list: Addon[], addon: LaunchAddon, qty: number, choice?: string): Addon[] {
  const n = Math.min(MAX_ADDON_QTY, Math.max(0, Math.round(qty)));
  const at = list.findIndex((x) => is(x, addon.id, choice));
  if (n === 0) return at < 0 ? list : list.filter((_, i) => i !== at);
  if (at < 0 && list.length >= MAX_LINE_ADDONS) return list;
  const next: Addon = { id: addon.id, label: addon.label, priceCents: addon.priceCents, ...(n > 1 ? { qty: n } : {}), ...(choice ? { choice } : {}) };
  return at < 0 ? [...list, next] : list.map((x, i) => (i === at ? next : x));
}

const times = (n: number, text: string) => (n > 1 ? `${n}x ${text}` : text);

/**
 * Extras como saem no papel e na conta: "+ 2x Bacon", "+ Molho extra: Barbecue,
 * 2x Alho". Com um só, o detalhe escrito vem junto ("+ Molho extra (barbecue)");
 * com mais de um, vem à parte ("extras: …"), sem parecer que é só do último.
 */
export function addonLabels(l: { addons: Addon[]; addonNote?: string }): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const a of l.addons) {
    if (!a.choice) {
      out.push(`+ ${times(addonQty(a), a.label)}`);
      continue;
    }
    if (seen.has(a.id)) continue;
    seen.add(a.id);
    const picks = l.addons.filter((x) => x.id === a.id && x.choice).map((x) => times(addonQty(x), x.choice as string));
    out.push(`+ ${a.label}: ${picks.join(", ")}`);
  }
  const note = l.addonNote?.trim();
  if (!note || !out.length) return out;
  if (out.length === 1) return [`${out[0]} (${note})`];
  return [...out, `extras: ${note}`];
}

/** As opções da lista ligada ao extra (sem lista, ou lista que não existe mais: nenhuma). */
export const listOptions = (lists: AddonList[] | undefined, listId: string | undefined) => (listId ? (lists?.find((l) => l.id === listId)?.options ?? []) : []);

/** Marcado antes e em falta agora: o primeiro nome (null = tudo certo). */
export function addonOut(picked: Addon[], offered: LaunchAddon[]): string | null {
  for (const a of picked) if (a.choice && offered.find((x) => x.id === a.id)?.choicesOut?.includes(a.choice)) return a.choice;
  return null;
}

/** "Pedir de novo": só os extras (e opções) que ainda existem e não estão em falta, com o preço de agora. */
export function refreshAddons(old: Addon[], offered: LaunchAddon[]): Addon[] {
  let out: Addon[] = [];
  for (const a of old) {
    const now = offered.find((x) => x.id === a.id);
    if (!now) continue;
    if (a.choice && (!now.choices?.includes(a.choice) || now.choicesOut?.includes(a.choice))) continue;
    out = setAddonQty(out, now, addonQty(a), a.choice);
  }
  return out;
}

// ── Ligar a lista aos itens (Cardápio de vendas) ──

type WithAddons = { id: string; sale: { addons: { label: string; listId?: string }[] } | null };

/** Os extras do cardápio pelo nome: em quantos itens estão e em quantos já usam esta lista. */
export function addonNames(items: WithAddons[], listId: string): { label: string; items: number; linked: number }[] {
  const map = new Map<string, { label: string; items: number; linked: number }>();
  for (const it of items)
    for (const a of it.sale?.addons ?? []) {
      const key = a.label.trim().toLowerCase();
      if (!key) continue;
      const cur = map.get(key) ?? { label: a.label.trim(), items: 0, linked: 0 };
      cur.items++;
      if (a.listId === listId) cur.linked++;
      map.set(key, cur);
    }
  return [...map.values()].sort((a, b) => b.items - a.items || a.label.localeCompare(b.label, "pt-BR"));
}

/** Liga (ou desliga) a lista em todos os extras com esse nome: devolve só os itens que mudam. */
export function linkAddonList<S extends { addons: { label: string; listId?: string }[] }>(items: { id: string; sale: S | null }[], label: string, listId: string, on: boolean): Record<string, S> {
  const key = label.trim().toLowerCase();
  const out: Record<string, S> = {};
  for (const { id, sale } of items) {
    if (!sale) continue;
    let changed = false;
    const addons = sale.addons.map((a) => {
      if (a.label.trim().toLowerCase() !== key || (a.listId === listId) === on) return a;
      changed = true;
      if (on) return { ...a, listId };
      const { listId: _drop, ...rest } = a;
      void _drop;
      return rest;
    });
    if (changed) out[id] = { ...sale, addons };
  }
  return out;
}
