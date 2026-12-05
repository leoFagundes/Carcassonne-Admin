import type { BlockedDate } from "@/types";

/**
 * Dias fechados do pub (Configurações → Geral, abaixo do horário de
 * funcionamento). Cada data fecha "tudo" (reservas de mesa, aluguel e o selo
 * "Aberto agora") ou "só reservas de mesa" (evento fechado, casa cheia: o
 * balcão do aluguel funciona). Sem `scope` (datas antigas) = tudo.
 */

export type ClosedScope = NonNullable<BlockedDate["scope"]>;

export const CLOSED_SCOPE_LABEL: Record<ClosedScope, string> = {
  all: "Fecha tudo",
  reserves: "Só reservas de mesa",
};

const isDate = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);

/** Lista salva, limpa e em ordem de data (sem repetidas). */
export function cleanBlockedDates(raw: unknown): BlockedDate[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: BlockedDate[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const { date, reason, scope } = item as Record<string, unknown>;
    if (!isDate(date) || seen.has(date)) continue;
    seen.add(date);
    out.push({
      date,
      ...(typeof reason === "string" && reason.trim() ? { reason: reason.trim() } : {}),
      ...(scope === "reserves" ? { scope: "reserves" as const } : {}),
    });
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** Fecha o pub inteiro (aluguel e selo "Aberto agora"), não só as reservas de mesa. */
export const closesAll = (entry: Pick<BlockedDate, "scope">) => entry.scope !== "reserves";

/** Dias em que o aluguel não funciona (sem retirada; devolução passa para o próximo dia aberto). */
export function rentalClosedDays(raw: unknown): { date: string; reason?: string }[] {
  return cleanBlockedDates(raw)
    .filter(closesAll)
    .map(({ date, reason }) => (reason ? { date, reason } : { date }));
}

/** Próximos dias fechados a partir de hoje (para os avisos no admin). */
export function upcomingBlocked(raw: unknown, today: string, max = 4): BlockedDate[] {
  return cleanBlockedDates(raw)
    .filter((entry) => entry.date >= today)
    .slice(0, max);
}

/**
 * Aluguel já marcado que caiu num dia fechado (fechado depois do pedido): a
 * retirada ainda não aconteceu, ou a devolução ainda não chegou. Para a equipe
 * combinar com o cliente; nada muda sozinho.
 */
export function closedDayConflict(
  rental: { status: string; startDate: string; dueDate: string },
  closed: { date: string; reason?: string }[] | undefined,
  today: string,
): { kind: "pickup" | "return"; date: string; reason?: string } | null {
  if (!closed?.length) return null;
  const find = (date: string) => closed.find((day) => day.date === date);
  if ((rental.status === "reserved" || rental.status === "awaiting_payment") && rental.startDate >= today) {
    const day = find(rental.startDate);
    if (day) return { kind: "pickup", ...day };
  }
  if (["reserved", "awaiting_payment", "picked_up"].includes(rental.status) && rental.dueDate >= today) {
    const day = find(rental.dueDate);
    if (day) return { kind: "return", ...day };
  }
  return null;
}
