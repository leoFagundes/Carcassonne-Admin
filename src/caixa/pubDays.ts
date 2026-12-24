import { weekdayOf } from "@/rental/dates";
import { cleanBlockedDates, cleanOpenDates, closesAll } from "@/utils/closedDays";

/**
 * Dias fechados e dias abertos extras (Configurações → Geral) vistos pelo
 * caixa. Só "Fecha tudo" fecha o pub: com "Só reservas de mesa" o bar
 * funciona. Dia aberto extra vale nas duas opções. Dia fechado na mesma data
 * vale mais.
 */
export interface PubCalendar {
  closed: ReadonlyMap<string, string | undefined>;
  extra: ReadonlyMap<string, string | undefined>;
}

export type PubDayStatus = { kind: "closed" | "extra"; reason?: string };

export function pubCalendar(blockedDates: unknown, openDates: unknown): PubCalendar {
  const closed = new Map<string, string | undefined>();
  for (const entry of cleanBlockedDates(blockedDates)) if (closesAll(entry)) closed.set(entry.date, entry.reason);
  const extra = new Map<string, string | undefined>();
  for (const entry of cleanOpenDates(openDates)) if (!closed.has(entry.date)) extra.set(entry.date, entry.reason);
  return { closed, extra };
}

export function pubDayStatus(cal: PubCalendar, date: string): PubDayStatus | null {
  for (const kind of ["closed", "extra"] as const) {
    const map = cal[kind];
    if (!map.has(date)) continue;
    const reason = map.get(date);
    return reason ? { kind, reason } : { kind };
  }
  return null;
}

/** Dias que já passaram, com o pub aberto (escala ou dia aberto extra) e sem fechamento do caixa. */
export function missingCloseDays(o: {
  dates: string[];
  today: string;
  done: ReadonlySet<string>;
  workWeekdays: ReadonlySet<number>;
  cal: PubCalendar;
}): string[] {
  return o.dates.filter(
    (d) => d < o.today && !o.done.has(d) && !o.cal.closed.has(d) && (o.cal.extra.has(d) || o.workWeekdays.has(weekdayOf(d))),
  );
}
