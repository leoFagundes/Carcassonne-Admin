import type { BlockedDate, OpenDate, OpeningHours } from "@/types";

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

// ---------- Dias abertos extras ----------

/**
 * O contrário dos dias fechados: abrem uma data que o dia da semana deixaria
 * fechada (ex.: uma segunda de feriado prolongado). "Abre tudo" vale para
 * reservas de mesa, aluguel e selo "Aberto agora"; "Só reservas de mesa", só
 * para as reservas. Um dia fechado na mesma data vale mais.
 */

export const OPEN_SCOPE_LABEL: Record<ClosedScope, string> = {
  all: "Abre tudo",
  reserves: "Só reservas de mesa",
};

const HM = /^([01]\d|2[0-3]):[0-5]\d$/;

const cleanHoursOf = (raw: unknown): OpeningHours | undefined => {
  if (!raw || typeof raw !== "object") return undefined;
  const { open, close } = raw as Record<string, unknown>;
  return typeof open === "string" && typeof close === "string" && HM.test(open) && HM.test(close) ? { open, close } : undefined;
};

/** Lista salva, limpa e em ordem de data (sem repetidas). */
export function cleanOpenDates(raw: unknown): OpenDate[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: OpenDate[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const { date, reason, scope, hours, highlight } = item as Record<string, unknown>;
    if (!isDate(date) || seen.has(date)) continue;
    seen.add(date);
    const h = cleanHoursOf(hours);
    out.push({
      date,
      ...(typeof reason === "string" && reason.trim() ? { reason: reason.trim() } : {}),
      ...(scope === "reserves" ? { scope: "reserves" as const } : {}),
      ...(h ? { hours: h } : {}),
      ...(highlight === true ? { highlight: true } : {}),
    });
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** Abre o pub inteiro (aluguel e selo "Aberto agora"), não só as reservas de mesa. */
export const opensAll = (entry: Pick<OpenDate, "scope">) => entry.scope !== "reserves";

/** Data aberta à parte para as reservas de mesa (as duas opções valem). */
export function openDateFor(raw: unknown, date: string): OpenDate | undefined {
  return cleanOpenDates(raw).find((entry) => entry.date === date);
}

/** Dias em que o aluguel tem retirada mesmo fora dos dias da semana marcados. */
export function rentalOpenDays(raw: unknown): { date: string; reason?: string }[] {
  return cleanOpenDates(raw)
    .filter(opensAll)
    .map(({ date, reason }) => (reason ? { date, reason } : { date }));
}

/** Dias abertos extras para o selo "Aberto agora" (com o horário do dia, quando tem). */
export function badgeOpenDays(raw: unknown): { date: string; hours?: OpeningHours }[] {
  return cleanOpenDates(raw)
    .filter(opensAll)
    .map(({ date, hours }) => (hours ? { date, hours } : { date }));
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
