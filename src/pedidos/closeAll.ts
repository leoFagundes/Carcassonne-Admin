/** Fechar todas as contas de um grupo de uma vez: o pagamento que falta em cada uma, numa forma só. */
import type { CashMethod } from "@/caixa/types";
import { MAX_PAYMENTS, partStatus, type Payment, type SplitShare } from "./contas";

/**
 * Os pagamentos que quitam a conta nesta forma. Conta dividida: um por parte que
 * ainda deve (cada um com o nome da parte); o que não é de ninguém, num só. Se
 * passar do limite de pagamentos, vai tudo num só.
 */
export function fillPayments(remaining: number, shares: SplitShare[], payments: Payment[], method: Pick<CashMethod, "id" | "name" | "kind">, newId: () => string): Payment[] {
  if (remaining <= 0) return [];
  const make = (amountCents: number, person: string): Payment => ({ id: newId(), methodId: method.id, methodName: method.name, kind: method.kind, amountCents, receivedCents: null, person: person.slice(0, 40) });
  const out: Payment[] = [];
  let left = remaining;
  for (const p of partStatus(shares, payments)) {
    const cents = Math.min(p.leftCents, left);
    if (cents <= 0) continue;
    out.push(make(cents, p.label));
    left -= cents;
  }
  if (left > 0) out.push(make(left, ""));
  return payments.length + out.length > MAX_PAYMENTS ? [make(remaining, "")] : out;
}

/** Quanto entra em cada forma, na ordem das formas (o resumo antes de confirmar). */
export function totalsByMethod(rows: { remainingCents: number; methodId: string | null }[], methods: Pick<CashMethod, "id" | "name">[]): { id: string; name: string; cents: number }[] {
  return methods
    .map((m) => ({ id: m.id, name: m.name, cents: rows.reduce((t, r) => t + (r.methodId === m.id ? r.remainingCents : 0), 0) }))
    .filter((m) => m.cents > 0);
}
