/**
 * Dia de trabalho das comandas (vira na hora do Caixa, padrão 6h). A comanda pertence
 * ao dia em que abriu: se o gerente só fecha no dia seguinte, ela continua
 * sendo do dia anterior, e o mesmo número não recebe pedido novo até fechar.
 */
import { businessDate, WEEKDAY_LONG } from "@/caixa/dates";
import { formatDateBR, weekdayOf } from "@/rental/dates";
import { workdayTurnHour } from "./turnHour";

type Dated = { number: number; openedAt: number | null };

/** "AAAA-MM-DD" do dia de trabalho dessa hora. */
export const workdayDate = (ms: number) => businessDate(new Date(ms), workdayTurnHour());

/** A comanda abriu num dia de trabalho anterior ao de agora. */
export const isFromPreviousDay = (c: Dated, now: number) => c.openedAt !== null && workdayDate(c.openedAt) < workdayDate(now);

/** "sábado (12/12)". */
export const dayLabel = (date: string) => `${WEEKDAY_LONG[weekdayOf(date)]} (${formatDateBR(date)})`;

export function staleComandaMessage(c: Dated): string {
  const day = c.openedAt === null ? "um dia anterior" : dayLabel(workdayDate(c.openedAt));
  return `A comanda ${c.number} de ${day} ainda está aberta. Peça ao caixa para fechar antes de lançar.`;
}

/** Dia de trabalho da conta: o da comanda que abriu primeiro. */
export function contaWorkday(comandas: Dated[], now: number): string {
  const first = comandas.reduce((m, c) => (c.openedAt !== null ? Math.min(m, c.openedAt) : m), Infinity);
  return workdayDate(Number.isFinite(first) ? first : now);
}

/**
 * Conta de comanda de um dia anterior fechando agora: o pagamento pode ter
 * entrado naquele dia (só não fecharam no sistema) ou hoje (o cliente voltou
 * para pagar). Quem fecha escolhe. Null: é do dia de hoje, não pergunta.
 */
export function payDayChoice(comandas: Dated[], now: number): { comandaDay: string; today: string } | null {
  const comandaDay = contaWorkday(comandas, now);
  const today = workdayDate(now);
  return comandaDay < today ? { comandaDay, today } : null;
}

/** Todas do mesmo dia de trabalho (as sem hora ainda contam como juntas). */
export function sameWorkday(comandas: Dated[]): boolean {
  return new Set(comandas.filter((c) => c.openedAt !== null).map((c) => workdayDate(c.openedAt as number))).size <= 1;
}

/** As de hoje e, à parte, as de dias anteriores agrupadas por dia (mais antigo primeiro). */
export function splitByWorkday<T extends Dated>(comandas: T[], now: number): { today: T[]; older: { date: string; comandas: T[] }[] } {
  const today: T[] = [];
  const older = new Map<string, T[]>();
  for (const c of comandas) {
    if (!isFromPreviousDay(c, now)) today.push(c);
    else {
      const d = workdayDate(c.openedAt as number);
      older.set(d, [...(older.get(d) ?? []), c]);
    }
  }
  return { today, older: [...older.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([date, list]) => ({ date, comandas: list })) };
}

/** "AAAA-MM-DD" deslocado em dias inteiros (calendário, sem fuso). */
export function shiftDay(date: string, delta: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

/** Mês do dia `today` (offset 0: do dia 1 até hoje) ou um mês antes (offset -1: o mês inteiro). */
export function monthRange(today: string, offset: 0 | -1): { from: string; to: string } {
  const [y, m] = today.split("-").map(Number);
  if (offset === 0) return { from: `${today.slice(0, 7)}-01`, to: today };
  const first = new Date(Date.UTC(y, m - 2, 1));
  const last = new Date(Date.UTC(y, m - 1, 0));
  return { from: first.toISOString().slice(0, 10), to: last.toISOString().slice(0, 10) };
}
