/** Pôr na conta (fechamento): busca no cardápio e a lista do que vai entrar. Sem tela. */
import type { AddedLine } from "./bill";
import { fold, MAX_QTY } from "./orders";

export type CartLine = Omit<AddedLine, "id"> & { key: string };

/** "3x chopp" ou "3*104": quantidade e busca. Sem quantidade, 1. */
export function parseAddTerm(text: string): { qty: number; term: string } {
  const m = /^\s*(\d{1,2})\s*[x*]\s*(.*)$/i.exec(text);
  const qty = m ? Number(m[1]) : 0;
  return m && qty > 0 ? { qty, term: m[2].trim() } : { qty: 1, term: text.trim() };
}

/** Cada palavra em qualquer ordem, no nome; número também vale como começo do código. Código exato primeiro. */
export function searchMenu<T extends { code: number; name: string }>(menu: T[], term: string): T[] {
  const words = fold(term).split(/\s+/).filter(Boolean);
  if (!words.length) return menu;
  const hits = menu.filter((m) => {
    const name = fold(m.name);
    return words.every((w) => name.includes(w) || (/^\d+$/.test(w) && String(m.code).startsWith(w)));
  });
  const rank = (m: T) => (String(m.code) === words[0] ? 0 : /^\d+$/.test(words[0]) && String(m.code).startsWith(words[0]) ? 1 : fold(m.name).startsWith(words[0]) ? 2 : 3);
  return hits.sort((a, b) => rank(a) - rank(b) || a.code - b.code);
}

/** Categorias com item, na ordem do primeiro código de cada uma. */
export function menuCategories(menu: { code: number }[], codeCategory: Record<number, string>): string[] {
  const out: string[] = [];
  for (const m of [...menu].sort((a, b) => a.code - b.code)) {
    const c = codeCategory[m.code];
    if (c && !out.includes(c)) out.push(c);
  }
  return out;
}

/** O mesmo item na mesma comanda soma na linha (linha com detalhe fica à parte). */
export function addToCart(cart: CartLine[], line: Omit<CartLine, "key">, newKey: () => string): CartLine[] {
  const i = cart.findIndex((l) => !l.detail && !line.detail && l.code === line.code && l.name === line.name && l.unitCents === line.unitCents && l.comandaId === line.comandaId);
  if (i < 0) return [...cart, { ...line, qty: Math.min(MAX_QTY, line.qty), key: newKey() }];
  return cart.map((l, k) => (k === i ? { ...l, qty: Math.min(MAX_QTY, l.qty + line.qty) } : l));
}

/** Muda a quantidade; zero tira a linha. */
export const setCartQty = (cart: CartLine[], key: string, qty: number): CartLine[] => cart.flatMap((l) => (l.key !== key ? [l] : qty > 0 ? [{ ...l, qty: Math.min(MAX_QTY, qty) }] : []));

export const cartTotal = (cart: Pick<CartLine, "qty" | "unitCents">[]) => cart.reduce((t, l) => t + l.qty * l.unitCents, 0);
