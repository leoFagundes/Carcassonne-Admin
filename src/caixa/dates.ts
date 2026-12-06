import { RENTAL_TZ, addDays, todaySP, weekdayOf } from "@/rental/dates";

export const WEEKDAY_SHORT = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
export const WEEKDAY_LONG = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

/** Hora (0–23) agora em Brasília. */
function hourSP(now: Date): number {
  const hour = new Intl.DateTimeFormat("en-GB", { timeZone: RENTAL_TZ, hour: "2-digit", hourCycle: "h23" }).format(now);
  return Number(hour);
}

/**
 * O dia de trabalho que está sendo fechado: antes da virada (ex.: 06:00), o
 * fechamento da madrugada conta para o dia anterior.
 */
export function businessDate(now: Date, turnHour: number): string {
  const today = todaySP(now);
  return hourSP(now) < turnHour ? addDays(today, -1) : today;
}

/** "AAAA-MM" da data. */
export const monthOf = (date: string) => date.slice(0, 7);

/** Todas as datas do mês ("AAAA-MM"). */
export function monthDates(ym: string): string[] {
  const out: string[] = [];
  for (let d = `${ym}-01`; monthOf(d) === ym; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Mês anterior/seguinte. */
export function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split("-").map(Number);
  const total = y * 12 + (m - 1) + delta;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

/** Semanas do mês, cortadas no mês, começando no dia escolhido. */
export function weeksOfMonth(ym: string, weekStartsOn: number): { start: string; end: string }[] {
  const weeks: { start: string; end: string }[] = [];
  for (const d of monthDates(ym)) {
    const last = weeks[weeks.length - 1];
    if (!last || weekdayOf(d) === weekStartsOn) weeks.push({ start: d, end: d });
    else last.end = d;
  }
  return weeks;
}

const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** "2026-11" → "novembro de 2026". */
export function monthLabel(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return `${MONTHS[m - 1]} de ${y}`;
}
