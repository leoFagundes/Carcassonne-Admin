/**
 * "Acabou hoje": itens do cardápio de vendas em falta só no dia de trabalho em
 * que foram marcados (Pedidos → Ao vivo → Em falta). Na virada do dia (hora do
 * Caixa, padrão 6h) a lista deixa de valer sozinha. Fica em pedidosConfig/emFalta.
 * Só o Lançar usa: o cardápio do cliente e o fechamento não mudam.
 */
import { workdayDate } from "./workday";

export const SOLD_OUT_DOC = "emFalta";
export const MAX_SOLD_OUT = 200;

/** `day`: dia de trabalho ("AAAA-MM-DD") em que a lista vale; `items`: ids dos itens. */
export type SoldOutDoc = { day: string; items: string[] };

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function sanitizeSoldOut(raw: unknown): SoldOutDoc {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const day = typeof r.day === "string" && DAY.test(r.day) ? r.day : "";
  const list = Array.isArray(r.items) ? r.items : [];
  const items = [...new Set(list.filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= 128))].slice(0, MAX_SOLD_OUT);
  return { day, items };
}

/** Os itens que estão em falta agora (vazio se a lista é de outro dia). */
export function activeSoldOut(doc: SoldOutDoc, now: number): Set<string> {
  return doc.day === workdayDate(now) ? new Set(doc.items) : new Set();
}

/** Marca ou desmarca o item no dia de hoje (a lista de um dia anterior é esquecida). */
export function toggleSoldOut(doc: SoldOutDoc, refId: string, now: number): SoldOutDoc {
  const day = workdayDate(now);
  const items = doc.day === day ? doc.items : [];
  return { day, items: items.includes(refId) ? items.filter((x) => x !== refId) : [...items, refId].slice(0, MAX_SOLD_OUT) };
}
