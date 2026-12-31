/**
 * Divisão da mesa (coleção divisoesMesa): o garçom divide e recebe na mesa
 * (Lançar → Dividir conta) e o resultado vai para quem fecha. No fechamento
 * daquelas comandas aparece "Divisão da mesa… Usar", que preenche a divisão, os
 * 10% e os pagamentos; quem fecha confere e fecha. Nada fecha sozinho.
 */
import type { CashKind, CashMethod } from "@/caixa/types";
import { isEmptyId, realId } from "./calculator";
import { sanitizeCalcMode, sanitizeContributions, sanitizeTablePayments, type CalcMode } from "./calcStore";
import { movesFromList, movesToList, type ComandaMoves } from "./comandaSplit";
import { MAX_COMANDAS_PER_CONTA, type Payment, type SplitMode } from "./contas";
import { MAX_SPLIT_PEOPLE, ownersFrom, ownersToList } from "./pendingConta";
import { kindMethod, kindOfMethodId } from "./payKinds";
import { STAFF_METHOD_ID } from "./staffPay";
import { importedId, TABLE_PAYMENT_PREFIX, WHOLE_PART, type Contribution, type TablePayment } from "./tablePay";

export const DIVISOES_MESA = "divisoesMesa";

/** Como vai ao banco (o repositório põe `sentAt` com a hora do servidor). */
export type TableSplitDoc = {
  comandaIds: string[];
  /** Comandas "só entrada" (não abertas ainda): só o número. */
  emptyNumbers: number[];
  numbers: number[];
  mode: CalcMode;
  people: number;
  owners: { key: string; who: number[] }[];
  moves: { key: string; by: { id: string; w: number }[] }[];
  /** Os 10%, só se o garçom mexeu neles (sem o campo: como está no computador). */
  service?: boolean;
  /** Valores fixos da Calculadora antiga (hoje vai sempre vazio). */
  contributions: Contribution[];
  payments: TablePayment[];
  totalCents: number;
  byUid: string;
  byName: string;
};

export type TableSplit = Omit<TableSplitDoc, "owners" | "moves"> & { id: string; owners: Record<string, number[]>; moves: ComandaMoves; sentAt: number | null };

/** Um por conjunto de comandas: mandar de novo substitui o anterior. */
export function tableSplitId(realIds: string[], emptyNumbers: number[]): string {
  return [...[...realIds].sort(), ...[...emptyNumbers].sort((a, b) => a - b).map((n) => `v${n}`)].join("_");
}

export function tableSplitDocFrom(input: {
  comandas: { id: string; number: number }[];
  mode: CalcMode;
  people: number;
  owners: Record<string, number[]>;
  moves: ComandaMoves;
  service?: boolean | null;
  payments: TablePayment[];
  totalCents: number;
  byUid: string;
  byName: string;
}): TableSplitDoc {
  return {
    comandaIds: input.comandas.filter((c) => !isEmptyId(c.id)).map((c) => c.id),
    emptyNumbers: input.comandas.filter((c) => isEmptyId(c.id)).map((c) => c.number),
    numbers: input.comandas.map((c) => c.number),
    mode: input.mode,
    people: input.people,
    owners: ownersToList(input.owners),
    moves: movesToList(input.moves),
    ...(typeof input.service === "boolean" ? { service: input.service } : {}),
    contributions: [],
    payments: input.payments,
    totalCents: input.totalCents,
    byUid: input.byUid,
    byName: input.byName.slice(0, 60),
  };
}

const obj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const list = (v: unknown) => (Array.isArray(v) ? v : []);
const int = (v: unknown) => (typeof v === "number" && Number.isInteger(v) ? v : 0);
const ms = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (v && typeof v === "object" && typeof (v as { toMillis?: unknown }).toMillis === "function") return (v as { toMillis: () => number }).toMillis();
  return null;
};

export function sanitizeTableSplit(id: string, raw: unknown): TableSplit {
  const r = obj(raw);
  const people = Math.min(MAX_SPLIT_PEOPLE, Math.max(1, int(r.people) || 2));
  return {
    id,
    comandaIds: list(r.comandaIds)
      .filter((x): x is string => typeof x === "string" && !!x)
      .slice(0, MAX_COMANDAS_PER_CONTA)
      .map((x) => x.slice(0, 64)),
    emptyNumbers: list(r.emptyNumbers).map(int).filter((n) => n > 0).slice(0, MAX_COMANDAS_PER_CONTA),
    numbers: list(r.numbers).map(int).filter((n) => n > 0).slice(0, MAX_COMANDAS_PER_CONTA),
    mode: sanitizeCalcMode(r.mode),
    people,
    owners: ownersFrom(r.owners, people),
    moves: movesFromList(r.moves),
    ...(typeof r.service === "boolean" ? { service: r.service } : {}),
    contributions: sanitizeContributions(r.contributions),
    payments: sanitizeTablePayments(r.payments),
    totalCents: Math.max(0, int(r.totalCents)),
    byUid: typeof r.byUid === "string" ? r.byUid.slice(0, 128) : "",
    byName: typeof r.byName === "string" ? r.byName.slice(0, 60) : "",
    sentAt: ms(r.sentAt),
  };
}

/**
 * A divisão em texto, para saber se mudou (sem os pagamentos e sem o total).
 * Só o que vale no modo: pessoas em Igual e Itens, donos em Itens, trocas em Comandas.
 */
export function splitConfig(s: Pick<TableSplit, "comandaIds" | "emptyNumbers" | "mode" | "people" | "owners" | "moves" | "service">): string {
  const sorted = <T,>(o: Record<string, T>) => Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1));
  return JSON.stringify([
    tableSplitId(s.comandaIds, s.emptyNumbers),
    s.mode,
    s.mode === "igual" || s.mode === "itens" ? s.people : 0,
    s.mode === "itens" ? sorted(s.owners).filter(([, who]) => who.length) : [],
    s.mode === "comanda" ? sorted(s.moves).map(([k, by]) => [k, sorted(by)]) : [],
    s.service ?? null,
  ]);
}

export type TableSplitMatch = {
  /** Alguma comanda da divisão está nesta conta. */
  related: boolean;
  /** As comandas são exatamente as mesmas. */
  exact: boolean;
  /** Números da divisão que faltam juntar na conta. */
  missing: number[];
  /** Números na conta que não estavam na divisão. */
  extra: number[];
};

/** A divisão da mesa serve para esta conta? (comanda "só entrada" vale pelo número). */
export function matchTableSplit(split: Pick<TableSplit, "comandaIds" | "emptyNumbers" | "numbers">, closing: { id: string; number: number }[]): TableSplitMatch {
  const inSplit = (c: { id: string; number: number }) => split.comandaIds.includes(c.id) || split.emptyNumbers.includes(c.number);
  const related = closing.some(inSplit);
  // Números das comandas reais na mesma ordem dos ids
  const realNumbers = split.numbers.filter((n) => !split.emptyNumbers.includes(n));
  const missing = [
    ...split.comandaIds.filter((id) => !closing.some((c) => c.id === id)).map((id) => realNumbers[split.comandaIds.indexOf(id)] ?? 0),
    ...split.emptyNumbers.filter((n) => !closing.some((c) => c.number === n)),
  ].sort((a, b) => a - b);
  const extra = closing.filter((c) => !inSplit(c)).map((c) => c.number);
  return { related, exact: related && !missing.length && !extra.length, missing, extra };
}

export type ImportedTableSplit = {
  mode: SplitMode;
  people: number;
  owners: Record<string, number[]>;
  moves: ComandaMoves;
  /** Os 10%, se o garçom mexeu neles. */
  service?: boolean;
  payments: Payment[];
  /** Pagamentos de um tipo sem forma ativa no Caixa (lançar na mão). */
  unmatched: { kind: CashKind; amountCents: number; person: string }[];
};

/**
 * O que o fechamento preenche: a divisão, os 10% e os pagamentos. Divisão antiga
 * com valor fixo entra como Inteira (as partes não batem com nenhum modo).
 */
export function importTableSplit(split: TableSplit, methods: CashMethod[], closing: { id: string; number: number }[]): ImportedTableSplit {
  // Descontar do repique não é forma de pagamento da mesa
  const active = methods.filter((m) => m.active && m.id !== STAFF_METHOD_ID).sort((a, b) => a.order - b.order);
  const payments: Payment[] = [];
  const unmatched: ImportedTableSplit["unmatched"] = [];
  for (const p of split.payments) {
    // A mesa só sabe o tipo: com uma forma ativa desse tipo, é ela; com mais de
    // uma (Visa, Amex...), fica só o tipo e o Caixa separa por forma
    const ofKind = active.filter((x) => x.kind === p.kind);
    const m = ofKind.length > 1 && !ofKind.some((x) => kindOfMethodId(x.id)) ? kindMethod(p.kind) : ofKind[0];
    if (!m) {
      unmatched.push({ kind: p.kind, amountCents: p.amountCents, person: p.person });
      continue;
    }
    payments.push({ id: importedId(p.id), methodId: m.id, methodName: m.name, kind: m.kind, amountCents: p.amountCents, receivedCents: p.kind === "dinheiro" ? p.receivedCents : null, person: p.person === WHOLE_PART ? "" : p.person });
  }
  const service = typeof split.service === "boolean" ? { service: split.service } : {};
  if (split.contributions.length) return { mode: "livre", people: split.people, owners: {}, moves: {}, ...service, payments, unmatched };
  const real = realId(new Map(closing.filter((c) => split.emptyNumbers.includes(c.number)).map((c) => [c.number, c.id])));
  const owners = Object.fromEntries(Object.entries(split.owners).map(([k, v]) => [real(k), v]));
  const moves: ComandaMoves = Object.fromEntries(Object.entries(split.moves).map(([k, by]) => [real(k), Object.fromEntries(Object.entries(by).map(([id, w]) => [real(id), w]))]));
  return { mode: split.mode, people: split.mode === "igual" ? Math.max(2, split.people) : split.people, owners, moves, ...service, payments, unmatched };
}

/** A forma escolhida no fechamento (Crédito → Crédito Visa) continua, se o tipo ainda é o mesmo. */
const keepForm = (p: Payment, before: Payment | undefined): Payment =>
  before && before.kind === p.kind && kindOfMethodId(p.methodId) && !kindOfMethodId(before.methodId) ? { ...p, methodId: before.methodId, methodName: before.methodName } : p;

/**
 * Formas para trocar um pagamento que entrou só com o tipo (veio da mesa) pela
 * forma do Caixa: Crédito → Visa, Master, Elo. Já escolhida, dá para corrigir.
 * Vazio: não há o que escolher (uma forma só, ou o fechamento usa só o tipo).
 */
export function formsFor(p: Payment, methods: CashMethod[]): CashMethod[] {
  if (!p.id.startsWith(TABLE_PAYMENT_PREFIX) || p.methodId === STAFF_METHOD_ID) return [];
  const list = methods.filter((m) => m.active && m.kind === p.kind && m.id !== STAFF_METHOD_ID && !kindOfMethodId(m.id));
  return list.length > 1 ? list : [];
}

/**
 * Pagamentos da conta depois de usar a divisão: os lançados no computador ficam,
 * os da mesa entram uma vez só (usar de novo atualiza, não repete) e o que foi
 * apagado na mesa sai. `others`: o que veio de outra divisão da mesma conta fica.
 */
export function mergeImported(current: Payment[], imported: Payment[], others: TablePayment[] = []): Payment[] {
  const now = new Set(imported.map((p) => p.id));
  const before = new Map(current.map((p) => [p.id, p]));
  const elsewhere = new Set(others.map((p) => importedId(p.id)));
  return [...current.filter((p) => !now.has(p.id) && (!p.id.startsWith(TABLE_PAYMENT_PREFIX) || elsewhere.has(p.id))), ...imported.map((p) => keepForm(p, before.get(p.id)))];
}

/** O fechamento já está com tudo desta divisão (pagamentos e 10%)? */
export function alreadyImported(split: TableSplit, payments: Payment[]): boolean {
  const has = new Set(payments.map((p) => p.id));
  return split.payments.length > 0 && split.payments.every((p) => has.has(importedId(p.id)));
}

const DAY_MS = 24 * 3_600_000;

/** Ao vivo: a divisão mais nova que cita alguma destas comandas (as de ontem não contam). */
export function splitFor(splits: TableSplit[], comandaIds: string[], now: number): TableSplit | null {
  return splits.filter((s) => (s.sentAt === null || now - s.sentAt < DAY_MS) && s.comandaIds.some((id) => comandaIds.includes(id))).sort((a, b) => (b.sentAt ?? Infinity) - (a.sentAt ?? Infinity))[0] ?? null;
}
