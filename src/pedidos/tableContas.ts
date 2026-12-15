/**
 * Contas da mesa (Ao vivo): cada comanda da mesa ganha um número de conta;
 * as comandas com o mesmo número viram uma conta só (combo e desconto de
 * consumo valem só entre elas). Aqui: como a tela começa, como os grupos viram
 * contas no banco (qual conta pendente cada grupo herda, quais somem) e o que
 * cada conta leva quando muda. Sem banco e sem tela.
 * Desenho: docs/superpowers/specs/2026-12-15-mesas-juntas-contas-da-mesa-design.md
 */
import type { Adjustment, BillOptions, BillResult } from "./bill";
import type { Payment } from "./contas";
import type { PendingConta, SplitState } from "./pendingConta";

/** Conta de cada comanda (índice), na ordem dos ids: contas juntas existentes ficam juntas; as soltas, juntas na primeira delas. */
export function initialAssign(ids: string[], pendings: PendingConta[]): number[] {
  const keyOf = (id: string) => pendings.find((p) => p.comandaIds.includes(id))?.id ?? "";
  const keys: string[] = [];
  return ids.map((id) => {
    const k = keyOf(id);
    if (!keys.includes(k)) keys.push(k);
    return keys.indexOf(k);
  });
}

/** Renumera as contas na ordem em que aparecem (0, 1, 2…), sem buracos. */
export function normalizeAssign(assign: number[]): number[] {
  const seen: number[] = [];
  return assign.map((n) => {
    if (!seen.includes(n)) seen.push(n);
    return seen.indexOf(n);
  });
}

/** Os ids de cada conta, na ordem das contas. */
export function groupIds(ids: string[], assign: number[]): string[][] {
  const norm = normalizeAssign(assign);
  const out: string[][] = [];
  ids.forEach((id, i) => (out[norm[i]] ??= []).push(id));
  return out;
}

export type GroupPlan = { ids: string[]; pending: PendingConta | null; status: "igual" | "muda" | "nova" };

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

/**
 * Cada grupo herda a conta pendente com mais comandas em comum (uma conta serve
 * um grupo só; no empate, a que vem antes). Conta que nenhum grupo herdou e que
 * tem comanda nos grupos vai em `drop` (as comandas dela foram para outras contas).
 */
export function planGroups(groups: string[][], pendings: PendingConta[]): { plans: GroupPlan[]; drop: PendingConta[] } {
  const used = new Set<string>();
  const plans = groups.map((ids): GroupPlan => {
    let best: PendingConta | null = null;
    let bestOverlap = 0;
    for (const p of pendings) {
      if (used.has(p.id)) continue;
      const overlap = p.comandaIds.filter((id) => ids.includes(id)).length;
      if (overlap > bestOverlap) {
        best = p;
        bestOverlap = overlap;
      }
    }
    if (best) used.add(best.id);
    return { ids, pending: best, status: !best ? "nova" : sameSet(best.comandaIds, ids) ? "igual" : "muda" };
  });
  const all = groups.flat();
  const drop = pendings.filter((p) => !used.has(p.id) && p.comandaIds.some((id) => all.includes(id)));
  return { plans, drop };
}

/** Comandas de conta com pagamento já lançado: não mudam de conta por aqui. */
export function lockedIds(pendings: PendingConta[]): Set<string> {
  return new Set(pendings.filter((p) => p.payments.length > 0).flatMap((p) => p.comandaIds));
}

const DEFAULT_OPTIONS: BillOptions = { service: true, autoCombos: true, consumo: true, skipCombos: [] };
const FRESH_SPLIT: SplitState = { mode: "livre", people: 2, owners: {}, moves: {} };

/**
 * O que a conta leva para as comandas `keepIds`: sem conta antiga, o padrão do
 * fechamento; com ela, o que era só das comandas que saíram (ajustes da entrada
 * e das linhas `dropLineIds`, itens postos na conta, combos montados com elas)
 * some, e a divisão volta para "livre" quando as comandas mudaram.
 */
export function trimState(
  p: PendingConta | null,
  keepIds: string[],
  dropLineIds: Set<string>,
): { options: BillOptions; adjustments: Adjustment[]; split: SplitState; payments: Payment[] } {
  if (!p) return { options: { ...DEFAULT_OPTIONS, skipCombos: [] }, adjustments: [], split: { ...FRESH_SPLIT, owners: {}, moves: {} }, payments: [] };
  const changed = !sameSet(p.comandaIds, keepIds);
  if (!changed) return { options: p.options, adjustments: p.adjustments, split: p.split, payments: p.payments };
  const keep = new Set(keepIds);
  const adjustments = p.adjustments.filter((a) =>
    a.target.kind === "entrada" ? keep.has(a.target.comandaId) : a.target.kind === "linha" ? !dropLineIds.has(a.target.lineId) : true,
  );
  const options: BillOptions = { ...p.options };
  if (p.options.addedLines) options.addedLines = p.options.addedLines.filter((l) => keep.has(l.comandaId));
  if (p.options.manualCombos)
    options.manualCombos = p.options.manualCombos.filter((m) => m.picks.every((k) => (k.comandaId === null || keep.has(k.comandaId)) && (k.lineId === null || !dropLineIds.has(k.lineId))));
  return { options, adjustments, split: { ...FRESH_SPLIT, owners: {}, moves: {} }, payments: p.payments };
}

/** O que a regra pôs na conta sozinha: os combos automáticos e o desconto de consumo. */
export function ruleNotes(bill: BillResult): string[] {
  const combos = [...new Set(bill.rows.filter((r) => r.type === "combo" && !r.manual).map((r) => r.label))];
  return bill.consumo.applied > 0 ? [...combos, "desconto de consumo"] : combos;
}
