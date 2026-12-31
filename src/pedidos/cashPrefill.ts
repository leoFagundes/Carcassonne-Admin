/**
 * Levar para o Caixa (Fechamento da noite → Caixa → Fechar dia): os valores do
 * dia vindos das contas, para preencher o formulário do Caixa sem salvar.
 * Cada forma pelo id do Caixa (as formas do fechamento são as do Caixa); se o id
 * não bate (lista padrão), pelo nome; o que não achar fica separado.
 * Repique = serviço das contas, menos o que veio em Descontar do repique (o
 * serviço que a equipe paga no próprio consumo não é dinheiro que entrou);
 * clientes = comandas (uma por pessoa).
 * Pagamento só pelo tipo (payKinds.ts): tipo com uma forma ativa vai direto
 * para ela; com mais de uma, fica em `toSplit` para separar no Caixa.
 */
import { CASH_KINDS, type CashKind, type StaffChargeOrigin } from "@/caixa/types";
import { MAX_ORIGIN_ITEMS, MAX_ORIGINS, sanitizeStaffOrigins } from "@/caixa/staffCharges";
import type { Conta } from "./contas";
import { listingContas } from "./dayListing";
import { kindOfMethodId } from "./payKinds";
import { isStaffPayment, STAFF_METHOD_ID } from "./staffPay";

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
  /** Descontar do repique: consumo de cada pessoa da equipe (vai para o consumo da equipe do dia). */
  staffCharges: { staffId: string; name: string; cents: number; from?: StaffChargeOrigin[] }[];
};

/** De qual conta veio o consumo (para o Caixa mostrar o que foi consumido). */
function originOf(c: Conta, person: string, cents: number): StaffChargeOrigin {
  const split = (c.split?.shares?.length ?? 0) > 1;
  return {
    contaId: c.id,
    numbers: [...(c.numbers ?? [])],
    tables: [...(c.tables ?? [])],
    ...(c.workday ? { workday: c.workday } : {}),
    ...(typeof c.closedAt === "number" ? { closedAt: c.closedAt } : {}),
    ...(c.closedByName ? { closedByName: c.closedByName } : {}),
    ...(split && person ? { part: person } : {}),
    cents,
    totalCents: c.totalCents,
    items: (c.rows ?? [])
      .filter((r) => r.qty > 0)
      .slice(0, MAX_ORIGIN_ITEMS)
      .map((r) => ({ label: r.label, ...(r.detail || r.share ? { detail: [r.detail, r.share?.note].filter(Boolean).join(" · ") } : {}), qty: r.qty, cents: r.netCents })),
  };
}

/** Parte do serviço da conta paga com Descontar do repique (proporcional ao que a equipe pagou). */
export function staffServiceCents(c: Pick<Conta, "serviceCents" | "totalCents" | "payments">): number {
  if (c.serviceCents <= 0 || c.totalCents <= 0) return 0;
  const staffPaid = c.payments.reduce((s, p) => s + (p.methodId === STAFF_METHOD_ID && p.amountCents > 0 ? p.amountCents : 0), 0);
  return Math.min(c.serviceCents, Math.round((c.serviceCents * staffPaid) / c.totalCents));
}

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

export function cashPrefill(date: string, all: Conta[], methods: { id: string; name: string; kind?: CashKind }[], openComandas: number): CashPrefill {
  const contas = listingContas(all);
  const byId = new Map(methods.map((m) => [m.id, m.id]));
  const byName = new Map(methods.map((m) => [norm(m.name), m.id]));
  const amounts: Record<string, number> = {};
  const unmatched = new Map<string, number>();
  const toSplit = new Map<CashKind, number>();
  const staff = new Map<string, { staffId: string; name: string; cents: number; from: StaffChargeOrigin[] }>();
  const ofKind = (k: CashKind) => methods.filter((m) => m.kind === k);
  for (const c of contas)
    for (const p of c.payments) {
      if (p.amountCents <= 0) continue;
      if (isStaffPayment(p)) {
        const cur = staff.get(p.staffId!) ?? { staffId: p.staffId!, name: p.staffName || p.person || "Sem nome", cents: 0, from: [] };
        const same = cur.from.find((o) => o.contaId === c.id);
        const from = same
          ? cur.from.map((o) => (o === same ? { ...o, cents: o.cents + p.amountCents } : o))
          : cur.from.length < MAX_ORIGINS
            ? [...cur.from, originOf(c, p.person, p.amountCents)]
            : cur.from;
        staff.set(p.staffId!, { ...cur, cents: cur.cents + p.amountCents, from });
        continue;
      }
      // Descontar do repique sem a pessoa (não deveria acontecer): fica para lançar à mão
      if (p.methodId === STAFF_METHOD_ID) {
        unmatched.set("Descontar do repique (sem a pessoa)", (unmatched.get("Descontar do repique (sem a pessoa)") ?? 0) + p.amountCents);
        continue;
      }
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
    repique: contas.reduce((s, c) => s + c.serviceCents - staffServiceCents(c), 0),
    customers: contas.reduce((s, c) => s + c.numbers.length, 0),
    contas: contas.length,
    totalCents: contas.reduce((s, c) => s + c.totalCents, 0),
    unmatched: [...unmatched].map(([name, cents]) => ({ name, cents })),
    toSplit: [...toSplit].map(([kind, cents]) => ({ kind, cents })),
    openComandas,
    staffCharges: [...staff.values()],
  };
}

export type LateConta = { id: string; numbers: number[]; totalCents: number; what: "fechada" | "reaberta" | "teste" | "nao-teste"; at: number };

/**
 * O que mudou em Pedidos depois de o dia ser salvo no Caixa (`savedAt`): conta
 * fechada, reaberta, marcada ou desmarcada como teste. Mais antiga primeiro.
 */
export function listingLate(all: Conta[], savedAt: number): LateConta[] {
  const out: LateConta[] = [];
  for (const c of all) {
    const base = { id: c.id, numbers: [...c.numbers], totalCents: c.totalCents };
    if (c.closedAt !== null && c.closedAt > savedAt && !c.teste) out.push({ ...base, what: "fechada", at: c.closedAt });
    if (c.reopenedAt !== null && c.reopenedAt > savedAt && !c.teste) out.push({ ...base, what: "reaberta", at: c.reopenedAt });
    if (c.testeAt !== null && c.testeAt > savedAt && (c.closedAt ?? 0) <= savedAt) out.push({ ...base, what: c.teste ? "teste" : "nao-teste", at: c.testeAt });
  }
  return out.sort((a, b) => a.at - b.at);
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
    // Guardado antes do consumo da equipe: sem staffCharges
    const staffCharges = x.staffCharges ?? [];
    if (!Array.isArray(staffCharges) || !staffCharges.every((c) => c && typeof c.staffId === "string" && c.staffId && typeof c.name === "string" && int(c.cents) && c.cents > 0)) return null;
    // Origem (de qual conta veio): limpa; guardado antes, sem
    const withFrom = staffCharges.map(({ from, ...c }) => {
      const clean = sanitizeStaffOrigins(from);
      return clean.length ? { ...c, from: clean } : c;
    });
    return { ...x, toSplit, staffCharges: withFrom };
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
