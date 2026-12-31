/**
 * Contas da mesa (Ao vivo): cada comanda da mesa ganha um número de conta;
 * as comandas com o mesmo número viram uma conta só (combo e desconto de
 * consumo valem só entre elas). Aqui: como a tela começa, como os grupos viram
 * contas no banco (qual conta pendente cada grupo herda, quais somem) e o que
 * cada conta leva quando muda. Sem banco e sem tela.
 * Desenho: docs/superpowers/specs/2026-12-15-mesas-juntas-contas-da-mesa-design.md
 */
import { addedLineId, type Adjustment, type BillOptions, type BillResult } from "./bill";
import type { Payment } from "./contas";
import { stuckIds, type PendingConta, type SplitState } from "./pendingConta";
import { hasShared } from "./sharedLines";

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

/**
 * As comandas que vêm junto com estas: as da mesma conta e as das outras contas
 * do mesmo grupo (mexer só numa parte deixaria a mesma comanda em duas contas).
 */
export function withContaMates(ids: string[], pendings: PendingConta[]): string[] {
  const touching = pendings.filter((p) => p.comandaIds.some((id) => ids.includes(id)));
  const grupos = new Set(touching.flatMap((p) => (p.grupo ? [p.grupo] : [])));
  const all = pendings.filter((p) => touching.includes(p) || (p.grupo && grupos.has(p.grupo)));
  return [...new Set([...ids, ...all.flatMap((p) => p.comandaIds)])];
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
 * Conta com comanda presa (pagamento, item dividido) fica sempre com o grupo
 * dela, mesmo que tenham entrado mais comandas de outra conta. `was` (desfazer):
 * como as contas eram; cada uma volta para o grupo com as mesmas comandas.
 */
export function planGroups(groups: string[][], pendings: PendingConta[], was: PendingConta[] = []): { plans: GroupPlan[]; drop: PendingConta[] } {
  const used = new Set<string>();
  const given = new Map<number, PendingConta>();
  const give = (i: number, p: PendingConta) => (given.set(i, p), used.add(p.id));
  for (const w of was) {
    const p = pendings.find((x) => x.id === w.id);
    const i = p ? groups.findIndex((g, n) => !given.has(n) && sameSet(w.comandaIds, g)) : -1;
    if (p && i >= 0) give(i, p);
  }
  for (const p of pendings) {
    const stuck = stuckIds(p);
    if (!stuck.length || used.has(p.id)) continue;
    const held = groups.map((g, n) => (given.has(n) ? 0 : stuck.filter((id) => g.includes(id)).length));
    const most = Math.max(0, ...held);
    if (most) give(held.indexOf(most), p);
  }
  const plans = groups.map((ids, n): GroupPlan => {
    let best: PendingConta | null = given.get(n) ?? null;
    let bestOverlap = 0;
    for (const p of best ? [] : pendings) {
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

/** Comandas que não saem da conta por aqui: as de conta com pagamento lançado e as que dividem item com outra conta. */
export function lockedIds(pendings: PendingConta[]): Set<string> {
  return new Set(pendings.flatMap(stuckIds));
}

const DEFAULT_OPTIONS: BillOptions = { service: true, autoCombos: true, consumo: true, skipCombos: [] };
const FRESH_SPLIT: SplitState = { mode: "livre", people: 2, owners: {}, moves: {} };

/**
 * O que a conta leva para as comandas `keepIds`: sem conta antiga, o padrão do
 * fechamento; com ela, o que era só das comandas que saíram (ajustes da entrada
 * e das linhas `dropLineIds`, itens postos na conta, combos montados com elas)
 * some. "Quem paga o quê": só entrou comanda, fica; saiu comanda, volta para
 * "livre" (com item dividido com outra conta, a divisão por comanda continua,
 * sem as linhas que envolviam quem saiu).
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
  return { options, adjustments, split: splitAfter(p, keep, dropLineIds), payments: p.payments };
}

function splitAfter(p: PendingConta, keep: Set<string>, dropLineIds: Set<string>): SplitState {
  if (p.comandaIds.every((id) => keep.has(id))) return p.split;
  if (!hasShared(p.options) || p.split.mode !== "comanda") return { ...FRESH_SPLIT, owners: {}, moves: {} };
  const moves = Object.fromEntries(Object.entries(p.split.moves).filter(([key, by]) => !dropLineIds.has(key) && Object.keys(by).every((id) => keep.has(id))));
  return { ...p.split, owners: {}, moves };
}

type ContaState = ReturnType<typeof trimState>;

/**
 * Comanda que veio de outra conta traz o que era só dela: ajustes da entrada e
 * dos itens (cortesia, desconto), itens postos nela no fechamento e combos
 * montados só com ela. `lineIds`: as linhas lançadas das comandas `ids`.
 * Ajuste na conta toda fica na conta de origem.
 */
export function carryIn(state: ContaState, ids: string[], lineIds: Set<string>, from: PendingConta[], own: PendingConta | null): ContaState {
  const keep = new Set(ids);
  const others = from.filter((p) => p.id !== own?.id);
  if (!others.length) return state;
  const addedOwner = new Map(others.flatMap((p) => (p.options.addedLines ?? []).map((l) => [l.id, l.comandaId] as const)));
  const mine = (lineId: string | null) => {
    if (!lineId) return false;
    const added = addedLineId(lineId);
    return added ? keep.has(addedOwner.get(added) ?? "") : lineIds.has(lineId);
  };
  const adjustments = [...state.adjustments];
  const addedLines = [...(state.options.addedLines ?? [])];
  const manualCombos = [...(state.options.manualCombos ?? [])];
  for (const p of others) {
    for (const a of p.adjustments) {
      const ok = a.target.kind === "entrada" ? keep.has(a.target.comandaId) : a.target.kind === "linha" ? mine(a.target.lineId) : false;
      if (ok && !adjustments.some((x) => x.id === a.id)) adjustments.push(a);
    }
    for (const l of p.options.addedLines ?? []) if (keep.has(l.comandaId) && !addedLines.some((x) => x.id === l.id)) addedLines.push(l);
    for (const m of p.options.manualCombos ?? [])
      if (m.picks.every((k) => (k.comandaId === null || keep.has(k.comandaId)) && (k.lineId === null || mine(k.lineId))) && !manualCombos.some((x) => x.id === m.id)) manualCombos.push(m);
  }
  if (adjustments.length === state.adjustments.length && addedLines.length === (state.options.addedLines ?? []).length && manualCombos.length === (state.options.manualCombos ?? []).length) return state;
  return {
    ...state,
    adjustments,
    options: { ...state.options, ...(addedLines.length ? { addedLines } : {}), ...(manualCombos.length ? { manualCombos } : {}) },
  };
}

/**
 * Cortesias escolhidas nas Contas da mesa (por comanda): trocam as cortesias
 * dos itens daquela comanda (as outras mudanças ficam). `lineIdsOf`: as linhas
 * lançadas de cada comanda.
 */
export function withCortesias(adjustments: Adjustment[], picks: Record<string, Adjustment[]>, lineIdsOf: (comandaId: string) => Set<string>): Adjustment[] {
  const ids = Object.keys(picks);
  if (!ids.length) return adjustments;
  const lines = new Map(ids.map((id) => [id, lineIdsOf(id)]));
  const owner = (a: Adjustment) => (a.target.kind === "linha" ? (ids.find((id) => lines.get(id)!.has((a.target as { lineId: string }).lineId)) ?? null) : null);
  const kept = adjustments.filter((a) => !(a.mode === "cortesia" && owner(a) !== null));
  return [...kept, ...ids.flatMap((id) => picks[id])];
}

/** A conta tem algo de quem fecha (não pode sumir só porque ficou com uma comanda). */
export function hasExtras(state: ContaState): boolean {
  const o = state.options;
  return (
    state.adjustments.length > 0 ||
    state.payments.length > 0 ||
    (o.addedLines?.length ?? 0) > 0 ||
    (o.manualCombos?.length ?? 0) > 0 ||
    (o.skipCombos?.length ?? 0) > 0 ||
    hasShared(o) ||
    !o.service ||
    !o.autoCombos ||
    o.consumo === false
  );
}

/** O que a regra pôs na conta sozinha: os combos automáticos e o desconto de consumo. */
export function ruleNotes(bill: BillResult): string[] {
  const combos = [...new Set(bill.rows.filter((r) => r.type === "combo" && !r.manual).map((r) => r.label))];
  const aniv = bill.rows.filter((r) => r.auto === "aniversariante").length;
  const cortesias = bill.rows.filter((r) => r.adjustment?.mode === "cortesia").reduce((n, r) => n + r.qty, 0);
  return [
    ...combos,
    ...(bill.consumo.applied > 0 ? ["desconto de consumo"] : []),
    ...(aniv ? [aniv === 1 ? "aniversariante" : `${aniv} aniversariantes`] : []),
    ...(cortesias ? [cortesias === 1 ? "1 cortesia" : `${cortesias} cortesias`] : []),
  ];
}
