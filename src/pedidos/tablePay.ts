/**
 * Dividir a conta na mesa (Lançar → Dividir conta): quanto cada parte paga, o
 * que já entrou e o que falta. Só contas, sem banco e sem tela.
 *
 * O que já foi pago nunca se perde: pagamento de uma parte que não existe mais
 * (a divisão mudou) ou sem nome (lançado no computador) abate do total antes de
 * dividir. Assim a soma do que falta em cada parte é sempre o que falta na conta.
 */
import type { CashKind } from "@/caixa/types";
import { splitEqual } from "./bill";
import { adjustSharesForPayments, overpayNote, type Payment, type SplitMode, type SplitShare } from "./contas";

/** Valor fixo da Calculadora antiga: só para ler o que já estava gravado. */
export type Contribution = { id: string; label: string; cents: number; from: string | null };

/** Um pagamento na mesa, de uma parte (`person` = rótulo da parte). */
export type TablePayment = { id: string; kind: CashKind; amountCents: number; receivedCents: number | null; person: string };

/** O mesmo, com a origem: na mesa ou lançado no computador (só para ler). */
export type PartPayment = TablePayment & { computer?: string };

export const MAX_CONTRIBUTIONS = 20;
export const MAX_TABLE_PAYMENTS = 30;

/** Conta sem dividir: uma parte só. */
export const WHOLE_PART = "Conta inteira";

export type TablePart = SplitShare & { paidCents: number; leftCents: number; changeCents: number; payments: PartPayment[] };

export type TableView = {
  parts: TablePart[];
  /** Pagamentos sem parte (a divisão mudou, ou o computador lançou sem nome): já abatidos. */
  loose: PartPayment[];
  paidCents: number;
  leftCents: number;
  /** Recebido além do total (algo saiu da conta depois de pago). */
  overCents: number;
  /** "Pessoa 1 pagou R$ 5,00 a mais; …" */
  note: string;
};

const sum = (list: { amountCents: number }[]) => list.reduce((t, p) => t + p.amountCents, 0);
const change = (p: TablePayment) => (p.receivedCents !== null && p.receivedCents > p.amountCents ? p.receivedCents - p.amountCents : 0);

/** Tira `amount` na proporção de `room` (centavos pelo maior resto), sem passar do espaço de cada um. */
function takeFrom(room: number[], amount: number): number[] {
  const total = room.reduce((a, b) => a + b, 0);
  const take = Math.min(Math.max(0, amount), total);
  if (!take) return room.map(() => 0);
  const exact = room.map((r) => (take * r) / total);
  const cut = exact.map(Math.floor);
  let left = take - cut.reduce((a, b) => a + b, 0);
  const order = exact.map((e, i) => ({ i, frac: e - Math.floor(e) })).sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    if (cut[i] < room[i]) {
      cut[i] += 1;
      left -= 1;
    }
  }
  return cut;
}

/** As partes com o que cada uma pagou e o que falta. `base`: a divisão pura (soma = total). */
export function tableView(total: number, base: SplitShare[], payments: PartPayment[], mode: SplitMode): TableView {
  const labels = new Set(base.map((s) => s.label));
  const named = payments.filter((p) => labels.has(p.person));
  const loose = payments.filter((p) => !labels.has(p.person));
  const paid = sum(payments);
  const paidBy = base.map((s) => sum(named.filter((p) => p.person === s.label)));
  let shares: SplitShare[];
  let note = "";
  if (paid >= total) {
    // Tudo pago (ou a mais): cada parte é o que ela pagou
    shares = base.map((s, i) => ({ ...s, cents: paidBy[i] }));
  } else {
    const looseCents = sum(loose);
    const equal = mode === "igual" ? splitEqual(total - looseCents, base.length) : null;
    const cut = equal
      ? []
      : takeFrom(
          base.map((s, i) => Math.max(0, s.cents - paidBy[i])),
          looseCents,
        );
    const reduced = base.map((s, i) => ({ ...s, cents: equal ? equal[i] : s.cents - cut[i] }));
    const r = adjustSharesForPayments(
      reduced,
      named.map((p): Payment => ({ ...p, methodId: "", methodName: "" })),
      mode,
    );
    shares = r.shares;
    note = overpayNote(r.over, r.absorbedBy, mode, shares.filter((s, i) => s.cents > paidBy[i]).length);
  }
  return {
    parts: shares.map((s, i) => {
      const mine = named.filter((p) => p.person === s.label);
      return { ...s, paidCents: paidBy[i], leftCents: Math.max(0, s.cents - paidBy[i]), changeCents: mine.reduce((t, p) => t + change(p), 0), payments: mine };
    }),
    loose,
    paidCents: paid,
    leftCents: Math.max(0, total - paid),
    overCents: Math.max(0, paid - total),
    note,
  };
}

/**
 * Receber de uma ou mais partes de uma vez (o casal paga junto): um pagamento
 * por parte, na ordem. `amount` maior que a soma fica com a primeira (a sobra
 * sai das outras partes da conta). O troco do dinheiro fica no último.
 */
export function paymentsFor(parts: Pick<TablePart, "label" | "leftCents">[], amount: number, kind: CashKind, received: number | null, newId: () => string): TablePayment[] {
  const out: TablePayment[] = [];
  let left = amount;
  const total = parts.reduce((t, p) => t + p.leftCents, 0);
  parts.forEach((p, i) => {
    const cents = Math.min(left, i === 0 ? p.leftCents + Math.max(0, amount - total) : p.leftCents);
    if (cents <= 0) return;
    left -= cents;
    out.push({ id: newId(), kind, amountCents: cents, receivedCents: null, person: p.label });
  });
  const last = out[out.length - 1];
  if (last && kind === "dinheiro" && received !== null && received > amount) last.receivedCents = last.amountCents + received - amount;
  return out;
}

/** Prefixo do pagamento da mesa depois que o fechamento usou a divisão. */
export const TABLE_PAYMENT_PREFIX = "m:";
export const importedId = (id: string) => `${TABLE_PAYMENT_PREFIX}${id}`.slice(0, 24);

/**
 * O que o computador já lançou nesta conta e a mesa não sabe. Os que vieram da
 * própria mesa (o fechamento usou a divisão) não entram de novo.
 */
export function computerPayments(pending: Payment[], mine: TablePayment[]): PartPayment[] {
  const known = new Set(mine.map((p) => importedId(p.id)));
  return pending
    .filter((p) => p.amountCents > 0 && !known.has(p.id))
    .map((p) => ({ id: `pc:${p.id}`, kind: p.kind, amountCents: p.amountCents, receivedCents: p.receivedCents, person: p.person, computer: p.methodName || "computador" }));
}

/**
 * Dois aparelhos na mesma conta: junta os pagamentos dos dois. `base` = os que
 * os dois já conheciam: o que sumiu de um lado depois disso foi apagado lá.
 */
export function mergePayments(mine: TablePayment[], remote: TablePayment[], base: string[]): TablePayment[] {
  const known = new Set(base);
  const there = new Set(remote.map((p) => p.id));
  const here = new Set(mine.map((p) => p.id));
  return [...mine.filter((p) => there.has(p.id) || !known.has(p.id)), ...remote.filter((p) => !here.has(p.id) && !known.has(p.id))].slice(0, MAX_TABLE_PAYMENTS);
}

/** Notas que o cliente costuma entregar: o valor exato e as próximas redondas. */
export function cashSuggestions(cents: number): number[] {
  if (cents <= 0) return [];
  const out = new Set<number>([cents]);
  for (const step of [1000, 2000, 5000, 10000]) {
    const up = Math.ceil(cents / step) * step;
    if (up > cents) out.add(up);
    if (out.size >= 4) break;
  }
  return [...out].sort((a, b) => a - b).slice(0, 4);
}
