/**
 * Conta impressa, aguardando pagamento (coleção contasPendentes).
 *
 * Quem está no computador monta a conta (junta comandas, combos, descontos) e
 * imprime; o garçom leva à mesa e volta com as vias; aí os pagamentos são
 * lançados e a conta fecha. Entre imprimir e fechar, tudo fica salvo aqui:
 * reabrir o fechamento retoma a conta como estava, e o garçom (Lançar) vê os
 * valores para dividir. As comandas continuam abertas; pedido novo depois da
 * impressão aparece como "mudou desde a impressão".
 */
import type { Adjustment, BillOptions, BillResult } from "./bill";
import { hasShared } from "./sharedLines";
import { movesFromList, movesToList, type ComandaMoves } from "./comandaSplit";
import { MAX_COMANDAS_PER_CONTA, sanitizeAdjustments, sanitizeBillOptions, sanitizePayments, sanitizeSplitMode, type Conta, type Payment, type SplitMode } from "./contas";

export const CONTAS_PENDENTES = "contasPendentes";
export const MAX_SPLIT_PEOPLE = 30;
const MAX_ROWS = 200;

/** Linha da conta como a divisão por item precisa. */
export type SplitRow = { key: string; label: string; qty: number; netCents: number; serviceBaseCents: number };
/** Foto da conta para dividir (Lançar, sem os pedidos nem as regras). */
export type SplitSource = { totalCents: number; serviceCents: number; contaDiscountCents: number; rows: SplitRow[] };
/** `moves`: exceções da divisão por comanda (comandaSplit.ts). */
export type SplitState = { mode: SplitMode; people: number; owners: Record<string, number[]>; moves: ComandaMoves };

export type PendingDoc = {
  treino: boolean;
  comandaIds: string[];
  numbers: number[];
  tables: number[];
  options: BillOptions;
  adjustments: Adjustment[];
  /** Quem consumiu o quê vai como lista (chaves de linha não servem de campo no banco). */
  split: { mode: SplitMode; people: number; owners: { key: string; who: number[] }[]; moves: { key: string; by: { id: string; w: number }[] }[] };
  payments: Payment[];
  /** Na hora da impressão: total, linhas, quem imprimiu e quantos pedidos cada comanda tinha. */
  printed: SplitSource & { byName: string; orderCounts: Record<string, number> };
  /** Mesa separada em contas: as contas do mesmo grupo abrem juntas no fechamento. */
  grupo?: string;
  /** Número da conta dentro do grupo (1 a 9). */
  grupoN?: number;
};

export type PendingConta = Omit<PendingDoc, "split"> & { id: string; split: SplitState; printedAt: number | null };

export function splitSourceFrom(bill: Pick<BillResult, "rows" | "serviceCents" | "contaDiscountCents" | "totalCents">): SplitSource {
  return {
    totalCents: bill.totalCents,
    serviceCents: bill.serviceCents,
    contaDiscountCents: bill.contaDiscountCents,
    rows: bill.rows
      .filter((r) => r.netCents > 0)
      .slice(0, MAX_ROWS)
      .map((r) => ({ key: r.key, label: r.label, qty: r.qty, netCents: r.netCents, serviceBaseCents: r.serviceBaseCents })),
  };
}

export function pendingDocFrom(input: {
  treino: boolean;
  comandas: { id: string; number: number; table: number; orderCount: number }[];
  options: BillOptions;
  adjustments: Adjustment[];
  split: SplitState;
  payments: Payment[];
  bill: BillResult;
  byName: string;
  grupo?: string | null;
  grupoN?: number;
}): PendingDoc {
  return {
    ...(input.grupo ? { grupo: input.grupo, grupoN: input.grupoN ?? 1 } : {}),
    treino: input.treino,
    comandaIds: input.comandas.map((c) => c.id),
    numbers: input.comandas.map((c) => c.number),
    tables: [...new Set(input.comandas.map((c) => c.table))],
    options: input.options,
    adjustments: input.adjustments,
    split: { mode: input.split.mode, people: input.split.people, owners: ownersToList(input.split.owners), moves: movesToList(input.split.moves) },
    payments: input.payments,
    printed: { ...splitSourceFrom(input.bill), byName: input.byName, orderCounts: Object.fromEntries(input.comandas.map((c) => [c.id, c.orderCount])) },
  };
}

/**
 * Conta reaberta que tinha item dividido com outra conta: volta "em montagem",
 * com os ajustes e a divisão de antes (os pagamentos são lançados de novo).
 */
export function reopenedDraft(conta: Conta, comandas: { id: string; number: number; table: number; orderCount: number }[]): PendingDoc {
  return {
    treino: false,
    comandaIds: comandas.map((c) => c.id),
    numbers: comandas.map((c) => c.number),
    tables: [...new Set(comandas.map((c) => c.table))],
    options: conta.options,
    adjustments: conta.adjustments,
    split: { mode: "livre", people: 2, owners: [], moves: [] },
    payments: [],
    printed: {
      totalCents: conta.totalCents,
      serviceCents: conta.serviceCents,
      contaDiscountCents: conta.contaDiscountCents,
      rows: conta.rows.filter((r) => r.netCents > 0).slice(0, MAX_ROWS).map((r) => ({ key: r.key, label: r.label, qty: r.qty, netCents: r.netCents, serviceBaseCents: r.type === "entrada" ? 0 : r.netCents })),
      byName: conta.closedByName,
      orderCounts: Object.fromEntries(comandas.map((c) => [c.id, c.orderCount])),
    },
  };
}

const obj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const list = (v: unknown) => (Array.isArray(v) ? v : []);
const str = (v: unknown, max = 120) => (typeof v === "string" ? v.slice(0, max) : "");
const int = (v: unknown) => (typeof v === "number" && Number.isInteger(v) ? v : 0);
const ms = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (v && typeof v === "object" && typeof (v as { toMillis?: unknown }).toMillis === "function") return (v as { toMillis: () => number }).toMillis();
  return null;
};

/** Quem consumiu o quê: no banco vai como lista ({ key, who }), aqui como mapa. */
export const ownersToList = (owners: Record<string, number[]>) => Object.entries(owners).map(([key, who]) => ({ key, who }));

export function ownersFrom(raw: unknown, people: number): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const e of list(raw).slice(0, MAX_ROWS)) {
    const x = obj(e);
    const key = str(x.key, 200);
    const who = list(x.who).filter((i): i is number => Number.isInteger(i) && i >= 0 && i < people);
    if (key && who.length) out[key] = [...new Set(who)].sort((a, b) => a - b);
  }
  return out;
}

export function sanitizePendingConta(id: string, raw: unknown): PendingConta {
  const r = obj(raw);
  const split = obj(r.split);
  const printed = obj(r.printed);
  const people = Math.min(MAX_SPLIT_PEOPLE, Math.max(2, int(split.people) || 2));
  const counts: Record<string, number> = {};
  for (const [k, v] of Object.entries(obj(printed.orderCounts))) if (Number.isInteger(v)) counts[k.slice(0, 64)] = v as number;
  return {
    id,
    treino: r.treino === true,
    comandaIds: list(r.comandaIds)
      .filter((x): x is string => typeof x === "string" && !!x)
      .slice(0, MAX_COMANDAS_PER_CONTA)
      .map((x) => x.slice(0, 64)),
    numbers: list(r.numbers).map(int),
    tables: list(r.tables).map(int),
    options: sanitizeBillOptions(r.options),
    adjustments: sanitizeAdjustments(r.adjustments),
    split: { mode: sanitizeSplitMode(split.mode), people, owners: ownersFrom(split.owners, people), moves: movesFromList(split.moves) },
    payments: sanitizePayments(r.payments),
    printed: {
      totalCents: int(printed.totalCents),
      serviceCents: int(printed.serviceCents),
      contaDiscountCents: int(printed.contaDiscountCents),
      rows: list(printed.rows)
        .slice(0, MAX_ROWS)
        .map((row) => {
          const x = obj(row);
          return { key: str(x.key, 200), label: str(x.label), qty: int(x.qty) || 1, netCents: int(x.netCents), serviceBaseCents: int(x.serviceBaseCents) };
        }),
      byName: str(printed.byName, 60),
      orderCounts: counts,
    },
    printedAt: ms(r.printedAt),
    ...grupoFrom(r),
  };
}

function grupoFrom(r: Record<string, unknown>): { grupo?: string; grupoN?: number } {
  if (typeof r.grupo !== "string" || !r.grupo) return {};
  const n = r.grupoN;
  return { grupo: r.grupo.slice(0, 40), ...(Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 9 ? { grupoN: n as number } : {}) };
}

/** Comandas (números) com pedido novo depois da impressão. */
export function pendingChanges(p: PendingConta, comandas: { id: string; number: number; orderCount: number }[]): number[] {
  // Em montagem (juntou no fechamento, ainda não imprimiu): nada saiu no papel para comparar
  if (p.printedAt === null) return [];
  return comandas.filter((c) => p.comandaIds.includes(c.id) && c.id in p.printed.orderCounts && c.orderCount !== p.printed.orderCounts[c.id]).map((c) => c.number);
}

/**
 * Comandas que não saem desta conta fora do fechamento: com pagamento lançado,
 * todas (não dá para saber de quem era o dinheiro); com item dividido com outra
 * conta, só as que participam da divisão. Entrar, qualquer outra pode.
 */
export function stuckIds(p: Pick<PendingConta, "payments" | "options" | "comandaIds">): string[] {
  if (p.payments.length) return p.comandaIds;
  const shared = new Set((p.options.shared ?? []).map((x) => x.comandaId));
  return shared.size ? p.comandaIds.filter((id) => shared.has(id)) : [];
}

/** Por que esta comanda não sai da conta dela (null = pode sair). */
export function leaveLock(p: Pick<PendingConta, "payments" | "options" | "comandaIds"> | null | undefined, comandaId: string): string | null {
  if (!p || !stuckIds(p).includes(comandaId)) return null;
  return p.payments.length ? "Conta com pagamento lançado: mudar no fechamento" : "Comanda com item dividido com outra conta: mudar no fechamento";
}

/** O que prende a conta inteira no lugar (null = nada): ela não some nem muda de grupo fora do Fechar conta. */
export function lockText(p: Pick<PendingConta, "payments" | "options"> | null | undefined): string | null {
  if (!p) return null;
  if (p.payments.length) return "Conta com pagamento lançado: mudar no fechamento";
  return hasShared(p.options) ? "Conta com item dividido com outra conta: mudar no fechamento" : null;
}

export const pendingFor = (list: PendingConta[], comandaId: string): PendingConta | null => list.find((p) => p.comandaIds.includes(comandaId)) ?? null;

export type ContaGroup<T> = { pending: PendingConta; comandas: T[] };

/**
 * Ao vivo: as comandas de uma mesma conta (2 ou mais na lista) ficam juntas, no
 * lugar da primeira que aparece; as outras seguem sozinhas, na mesma ordem.
 */
export function groupByConta<T extends { id: string }>(list: T[], pendings: PendingConta[]): (T | ContaGroup<T>)[] {
  const out: (T | ContaGroup<T>)[] = [];
  const done = new Set<string>();
  for (const c of list) {
    if (done.has(c.id)) continue;
    const p = pendingFor(pendings, c.id);
    const together = p ? list.filter((x) => p.comandaIds.includes(x.id)) : [];
    if (!p || together.length < 2) {
      out.push(c);
      continue;
    }
    together.forEach((x) => done.add(x.id));
    out.push({ pending: p, comandas: together });
  }
  return out;
}

export type MesaGroup<T> = { grupo: string; contas: { n: number; pending: PendingConta; comandas: T[] }[] };

/**
 * Ao vivo com mesa separada: as contas do mesmo grupo (2 ou mais com comanda na
 * lista) ficam juntas, cada uma com o número dela (na ordem do grupo, como no
 * Fechar conta), no lugar da primeira comanda que aparece. O resto é como em groupByConta.
 */
export function groupByMesa<T extends { id: string }>(list: T[], pendings: PendingConta[]): (T | ContaGroup<T> | MesaGroup<T>)[] {
  const out: (T | ContaGroup<T> | MesaGroup<T>)[] = [];
  const done = new Set<string>();
  for (const c of list) {
    if (done.has(c.id)) continue;
    const p = pendingFor(pendings, c.id);
    if (p?.grupo) {
      const contas = pendings
        .filter((x) => x.grupo === p.grupo)
        .map((x, i) => ({ x, i, comandas: list.filter((y) => x.comandaIds.includes(y.id)) }))
        .filter((k) => k.comandas.length)
        .sort((a, b) => (a.x.grupoN ?? 99) - (b.x.grupoN ?? 99) || a.i - b.i);
      if (contas.length > 1) {
        contas.forEach((k) => k.comandas.forEach((y) => done.add(y.id)));
        out.push({ grupo: p.grupo, contas: contas.map((k, i) => ({ n: i + 1, pending: k.x, comandas: k.comandas })) });
        continue;
      }
    }
    const together = p ? list.filter((x) => p.comandaIds.includes(x.id)) : [];
    if (!p || together.length < 2) {
      out.push(c);
      continue;
    }
    together.forEach((x) => done.add(x.id));
    out.push({ pending: p, comandas: together });
  }
  return out;
}
