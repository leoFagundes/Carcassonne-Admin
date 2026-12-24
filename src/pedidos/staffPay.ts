/**
 * Descontar do repique (regra "staffCharge" de Pedidos → Regras): forma de
 * pagamento do consumo da equipe. No fechamento, escolhe-se quem consumiu
 * (a equipe do Caixa); o pagamento guarda `staffId` e o nome em `person`.
 * No Levar para o Caixa, vira o consumo da equipe do dia (cashPrefill.ts),
 * que sai do repique da pessoa no fim do mês.
 */
import type { CashMethod } from "@/caixa/types";
import type { Payment } from "./contas";

export const STAFF_METHOD_ID = "repique:equipe";

export const staffMethod = (): CashMethod => ({ id: STAFF_METHOD_ID, name: "Descontar do repique", kind: "outro", feeBps: 0, active: true, order: 9999 });

/** As formas do fechamento com "Descontar do repique" no fim (regra ligada e alguém da equipe ativo). */
export function withStaffMethod(methods: CashMethod[], ruleOn: boolean, activeStaff: number): CashMethod[] {
  return ruleOn && activeStaff > 0 ? [...methods, staffMethod()] : methods;
}

export const isStaffPayment = (p: Pick<Payment, "methodId" | "staffId">) => p.methodId === STAFF_METHOD_ID && !!p.staffId;

// ── Consumo do mês de cada pessoa (aviso ao escolher quem consumiu) ──

/** Chave de busca "AAAA-MM:staffId" (gravada na conta, para achar as contas de alguém no mês). */
export const staffMonthKey = (ym: string, staffId: string) => `${ym}:${staffId}`;

/** Chaves da conta: uma por pessoa que teve consumo descontado do repique. */
export function staffKeysOf(payments: Pick<Payment, "methodId" | "staffId" | "amountCents">[], workday: string): string[] {
  const ym = workday.slice(0, 7);
  return [...new Set(payments.filter((p) => isStaffPayment(p) && p.amountCents > 0).map((p) => staffMonthKey(ym, p.staffId!)))];
}

/** Quanto a pessoa já tem descontado do repique nas contas (sem as de teste e as reabertas). */
export function staffMonthSummary(
  contas: { payments: Pick<Payment, "methodId" | "staffId" | "amountCents">[]; teste?: boolean; reopenedAt: number | null }[],
  staffId: string,
): { cents: number; contas: number } {
  let cents = 0;
  let count = 0;
  for (const c of contas) {
    if (c.teste || c.reopenedAt !== null) continue;
    const mine = c.payments.filter((p) => isStaffPayment(p) && p.staffId === staffId).reduce((s, p) => s + p.amountCents, 0);
    if (mine > 0) {
      cents += mine;
      count += 1;
    }
  }
  return { cents, contas: count };
}
