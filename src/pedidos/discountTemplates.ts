/**
 * Modelos de desconto (Regras de fechamento): "Funcionário 20% em Bebidas".
 * No fechamento, um toque cria os ajustes em % nos itens que se encaixam
 * (categoria do cardápio ou código); sem categoria e sem código = conta toda.
 * Item que já tem ajuste fica como está.
 */
import type { Adjustment, BillComanda, BillResult } from "./bill";

export type DiscountTemplate = { id: string; name: string; bps: number; categories: string[]; codes: number[]; active: boolean };

export const MAX_DISCOUNT_TEMPLATES = 20;
const MAX_LIST = 40;

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");
const int = (v: unknown, min: number, max: number) => (typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null);

export function sanitizeDiscountTemplate(raw: unknown): DiscountTemplate | null {
  const r = (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const id = str(r.id, 24);
  const name = str(r.name, 40);
  const bps = int(r.bps, 1, 10_000);
  if (!/^[A-Za-z0-9_-]+$/.test(id) || !name || bps === null) return null;
  const categories = [...new Set((Array.isArray(r.categories) ? r.categories : []).map((c) => str(c, 60)).filter(Boolean))].slice(0, MAX_LIST);
  const codes = [...new Set((Array.isArray(r.codes) ? r.codes : []).flatMap((c) => (int(c, 1, 99_999) === null ? [] : [c as number])))].slice(0, MAX_LIST);
  return { id, name, bps, categories, codes, active: r.active !== false };
}

const prefix = (t: DiscountTemplate) => `${t.id.slice(0, 8)}~`;

/** O ajuste veio deste modelo (para tirar tudo de uma vez). */
export const isFromTemplate = (a: Adjustment, t: DiscountTemplate) => a.id.startsWith(prefix(t));

/** "Bebidas, Pizzas e 1 item" / "conta toda". */
export function templateScope(t: DiscountTemplate): string {
  const items = t.codes.length ? (t.codes.length === 1 ? "1 item" : `${t.codes.length} itens`) : "";
  const parts = [...t.categories, items].filter(Boolean);
  if (!parts.length) return "conta toda";
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} e ${parts[parts.length - 1]}`;
}

/** Unidades de cada linha que estão soltas na conta (fora de combo e sem ajuste). */
export function freeUnits(bill: BillResult): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of bill.rows) if (r.type === "item" && r.lineId && !r.adjustment) out[r.lineId] = (out[r.lineId] ?? 0) + r.qty;
  return out;
}

/**
 * Ajustes novos que o modelo cria nesta conta (`codeCategory`: código → categoria do cardápio).
 * Com `free` (de `freeUnits`), só pega as unidades fora de combo: o combo continua montado.
 */
export function applyTemplate(
  t: DiscountTemplate,
  comandas: BillComanda[],
  existing: Adjustment[],
  codeCategory: Record<number, string>,
  byName: string,
  newId: () => string,
  free?: Record<string, number>,
): Adjustment[] {
  const base = { mode: "percentual" as const, amount: t.bps, reason: t.name, byName };
  if (!t.categories.length && !t.codes.length) return [{ id: prefix(t) + newId(), target: { kind: "conta" }, ...base }];
  const taken = new Set(existing.flatMap((a) => (a.target.kind === "linha" ? [a.target.lineId] : [])));
  const cats = new Set(t.categories.map((c) => c.toLowerCase()));
  return comandas.flatMap((c) =>
    c.lines
      .filter((l) => !taken.has(l.id) && (t.codes.includes(l.code) || cats.has((codeCategory[l.code] ?? "").toLowerCase())))
      .map((l) => ({ l, qty: free ? Math.min(l.qty, free[l.id] ?? 0) : l.qty }))
      .filter((x) => x.qty > 0)
      .map(({ l, qty }): Adjustment => ({ id: prefix(t) + newId(), target: { kind: "linha", lineId: l.id, qty }, ...base })),
  );
}
