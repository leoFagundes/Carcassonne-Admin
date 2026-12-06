import type { RentalExtraTime } from "@/types";

/**
 * Tempo combinado no balcão: o admin decide na hora quantos dias a mais o
 * cliente fica com um jogo e quanto cobra por isso (por dia ou um valor
 * fechado). Vale mesmo com "Mais tempo de aluguel" desligado; o site não usa.
 */

export type CustomTime = {
  /** Dias além do prazo do jogo (1 a MAX_EXTRA_DAYS). */
  extraDays: number;
  /** "per_day": `amount` por dia a mais; "total": `amount` pelos dias todos. */
  charge: "per_day" | "total";
  /** Centavos. */
  amount: number;
};

export const MAX_EXTRA_DAYS = 60;
/** Teto do valor a mais por jogo (R$ 2.000,00): erro de digitação não vira cobrança enorme. */
export const MAX_EXTRA_CHARGE = 200_000;

/** Quanto os dias a mais somam (centavos). */
export const extraCharge = (time: CustomTime): number => (time.charge === "per_day" ? time.extraDays * time.amount : time.amount);

/** Sugestão de valor por dia: o preço do jogo dividido pelos dias do prazo. */
export const suggestedPerDay = (game: { price: number; rentalDays: number }): number =>
  game.rentalDays > 0 ? Math.round(game.price / game.rentalDays) : 0;

/** O que fica gravado no aluguel. */
export const extraTimeRecord = (time: CustomTime): RentalExtraTime => ({
  days: time.extraDays,
  charge: time.charge,
  amount: time.amount,
  total: extraCharge(time),
});

const daysText = (n: number) => `+${n} ${n === 1 ? "dia" : "dias"}`;

/** "+5 dias × R$ 5,00" ou "+5 dias por R$ 20,00". */
export function customTimeLabel(time: CustomTime, format: (cents: number) => string): string {
  return time.charge === "per_day" ? `${daysText(time.extraDays)} × ${format(time.amount)}` : `${daysText(time.extraDays)} por ${format(time.amount)}`;
}

/** Mesmo texto, a partir do que ficou gravado no aluguel. */
export const extraTimeLabel = (extra: RentalExtraTime, format: (cents: number) => string): string =>
  customTimeLabel({ extraDays: extra.days, charge: extra.charge, amount: extra.amount }, format);

/** Um tempo combinado válido, ou null. */
export function sanitizeCustomTime(raw: unknown): CustomTime | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const { extraDays, charge, amount } = r;
  if (typeof extraDays !== "number" || !Number.isInteger(extraDays) || extraDays < 1 || extraDays > MAX_EXTRA_DAYS) return null;
  if (charge !== "per_day" && charge !== "total") return null;
  if (typeof amount !== "number" || !Number.isInteger(amount) || amount < 0) return null;
  const time: CustomTime = { extraDays, charge, amount };
  return extraCharge(time) > MAX_EXTRA_CHARGE ? null : time;
}

/** Tempo combinado por jogo vindo do pedido (ausente → undefined; inválido → null). */
export function parseCustomTimes(raw: unknown, gameIds: string[]): Record<string, CustomTime> | undefined | null {
  if (raw === undefined) return undefined;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: Record<string, CustomTime> = {};
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!gameIds.includes(id)) return null;
    const time = sanitizeCustomTime(value);
    if (!time) return null;
    out[id] = time;
  }
  return out;
}
