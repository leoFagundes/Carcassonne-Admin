/**
 * Levar para o Caixa (Fechamento da noite → Caixa → Fechar dia): os valores do
 * dia vindos das contas, para preencher o formulário do Caixa sem salvar.
 * Cada forma pelo id do Caixa (as formas do fechamento são as do Caixa); se o id
 * não bate (lista padrão), pelo nome; o que não achar fica separado.
 * Repique = serviço das contas; clientes = comandas (uma por pessoa).
 * Pagamento só pelo tipo (payKinds.ts): tipo com uma forma ativa vai direto
 * para ela; com mais de uma, fica em `toSplit` para separar no Caixa.
 */
import { CASH_KINDS, type CashKind } from "@/caixa/types";
import type { Conta } from "./contas";
import { listingContas } from "./dayListing";
import { kindOfMethodId } from "./payKinds";

export type CashPrefill = {
  date: string;
  /** Id da forma do Caixa → centavos. */
  amounts: Record<string, number>;
  repique: number;
  customers: number;
  contas: number;
  totalCents: number;
  /** Pagamentos em formas que o Caixa não tem (ativas). */
  unmatched: { name: string; cents: number }[];
  /** Pago só pelo tipo, com mais de uma forma ativa: separar no Caixa. */
  toSplit: { kind: CashKind; cents: number }[];
  /** Comandas ainda abertas quando os valores foram trazidos. */
  openComandas: number;
};

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

export function cashPrefill(date: string, all: Conta[], methods: { id: string; name: string; kind?: CashKind }[], openComandas: number): CashPrefill {
  const contas = listingContas(all);
  const byId = new Map(methods.map((m) => [m.id, m.id]));
  const byName = new Map(methods.map((m) => [norm(m.name), m.id]));
  const amounts: Record<string, number> = {};
  const unmatched = new Map<string, number>();
  const toSplit = new Map<CashKind, number>();
  const ofKind = (k: CashKind) => methods.filter((m) => m.kind === k);
  for (const c of contas)
    for (const p of c.payments) {
      if (p.amountCents <= 0) continue;
      const kind = kindOfMethodId(p.methodId);
      if (kind && ofKind(kind).length > 1) {
        toSplit.set(kind, (toSplit.get(kind) ?? 0) + p.amountCents);
        continue;
      }
      const id = kind ? ofKind(kind)[0]?.id : (byId.get(p.methodId) ?? byName.get(norm(p.methodName)));
      if (id) amounts[id] = (amounts[id] ?? 0) + p.amountCents;
      else unmatched.set(p.methodName || "Sem nome", (unmatched.get(p.methodName || "Sem nome") ?? 0) + p.amountCents);
    }
  return {
    date,
    amounts,
    repique: contas.reduce((s, c) => s + c.serviceCents, 0),
    customers: contas.reduce((s, c) => s + c.numbers.length, 0),
    contas: contas.length,
    totalCents: contas.reduce((s, c) => s + c.totalCents, 0),
    unmatched: [...unmatched].map(([name, cents]) => ({ name, cents })),
    toSplit: [...toSplit].map(([kind, cents]) => ({ kind, cents })),
    openComandas,
  };
}

/** Separar por forma: quanto do tipo já está nas formas dele (`left` < 0: passou). */
export function splitProgress(toSplit: CashPrefill["toSplit"], rows: { kind: CashKind; cents: number | null }[]) {
  return toSplit.map((t) => {
    const placed = rows.filter((r) => r.kind === t.kind).reduce((sum, r) => sum + (r.cents ?? 0), 0);
    return { kind: t.kind, label: CASH_KINDS.find((k) => k.id === t.kind)?.label ?? t.kind, cents: t.cents, placed, left: t.cents - placed };
  });
}

const KEY = "caixa-de-pedidos";
const KINDS = CASH_KINDS.map((k) => k.id);
const int = (v: unknown) => typeof v === "number" && Number.isInteger(v) && v >= 0;

/** Lê o que veio de Pedidos (null = nada, outro dia ou formato errado). */
export function parsePrefill(raw: string | null, date: string): CashPrefill | null {
  if (!raw) return null;
  try {
    const x = JSON.parse(raw) as CashPrefill;
    if (!x || x.date !== date || !x.amounts || typeof x.amounts !== "object") return null;
    if (!Object.values(x.amounts).every(int)) return null;
    if (![x.repique, x.customers, x.contas, x.totalCents, x.openComandas].every(int)) return null;
    if (!Array.isArray(x.unmatched) || !x.unmatched.every((u) => u && typeof u.name === "string" && int(u.cents))) return null;
    // Guardado antes do pagamento só pelo tipo: sem toSplit
    const toSplit = x.toSplit ?? [];
    if (!Array.isArray(toSplit) || !toSplit.every((t) => t && KINDS.includes(t.kind) && int(t.cents))) return null;
    return { ...x, toSplit };
  } catch {
    return null;
  }
}

/** Guarda para o Caixa ler (nesta aba do navegador). */
export function storePrefill(p: CashPrefill) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // Navegador bloqueado: o Caixa abre sem preencher
  }
}

export function readPrefill(date: string): CashPrefill | null {
  try {
    return parsePrefill(sessionStorage.getItem(KEY), date);
  } catch {
    return null;
  }
}

export function clearPrefill() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // nada a fazer
  }
}
