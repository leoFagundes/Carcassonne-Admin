/**
 * Calendário expandido das reservas (admin → Reservas): os números de cada
 * dia, as semanas do mês, o resumo do mês e os próximos dias.
 */

export type DayStats = {
  /** Pessoas das reservas ativas (adultos + crianças). */
  people: number;
  /** Reservas ativas. */
  active: number;
  canceled: number;
  canceledPeople: number;
  /** Freelas marcados (confirmados + sobreaviso). */
  freelas: number;
  freelasStandby: number;
};

/** As reservas gravam a data como texto ("2026", "12", "9"); vale número também. */
type Dated = { bookingDate: { year: number | string; month: number | string; day: number | string } };
type ReserveLike = Dated & { status: "confirmed" | "canceled"; adults?: number; childs?: number };
type FreelaLike = Dated & { status: "confirmed" | "standby" };

export const EMPTY_DAY: DayStats = { people: 0, active: 0, canceled: 0, canceledPeople: 0, freelas: 0, freelasStandby: 0 };

const pad = (n: number) => String(n).padStart(2, "0");
export const dayKey = (year: number, month: number, day: number) => `${year}-${pad(month)}-${pad(day)}`;
const keyOf = (d: Dated) => dayKey(Number(d.bookingDate.year), Number(d.bookingDate.month), Number(d.bookingDate.day));

export function summarizeByDay(reserves: ReserveLike[], freelas: FreelaLike[]): Record<string, DayStats> {
  const out: Record<string, DayStats> = {};
  const at = (key: string) => (out[key] ??= { ...EMPTY_DAY });
  for (const r of reserves) {
    const s = at(keyOf(r));
    const people = (r.adults ?? 0) + (r.childs ?? 0);
    if (r.status === "canceled") {
      s.canceled += 1;
      s.canceledPeople += people;
    } else {
      s.active += 1;
      s.people += people;
    }
  }
  for (const f of freelas) {
    const s = at(keyOf(f));
    s.freelas += 1;
    if (f.status === "standby") s.freelasStandby += 1;
  }
  return out;
}

export type GridDay = { key: string; year: number; month: number; day: number; weekday: number; inMonth: boolean };

/** Semanas do mês, de domingo a sábado (5 ou 6, só as necessárias). */
export function monthGrid(year: number, month: number): GridDay[][] {
  const first = new Date(year, month - 1, 1);
  const start = new Date(year, month - 1, 1 - first.getDay());
  const daysInMonth = new Date(year, month, 0).getDate();
  const weeks = Math.ceil((first.getDay() + daysInMonth) / 7);
  const grid: GridDay[][] = [];
  for (let w = 0; w < weeks; w++) {
    const row: GridDay[] = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + w * 7 + i);
      const y = d.getFullYear();
      const m = d.getMonth() + 1;
      row.push({ key: dayKey(y, m, d.getDate()), year: y, month: m, day: d.getDate(), weekday: d.getDay(), inMonth: m === month && y === year });
    }
    grid.push(row);
  }
  return grid;
}

export type MonthSummary = {
  people: number;
  active: number;
  canceled: number;
  freelas: number;
  daysWithReserves: number;
  busiest: { key: string; people: number } | null;
};

export function monthSummary(stats: Record<string, DayStats>, year: number, month: number): MonthSummary {
  const prefix = `${year}-${pad(month)}-`;
  const out: MonthSummary = { people: 0, active: 0, canceled: 0, freelas: 0, daysWithReserves: 0, busiest: null };
  for (const [key, s] of Object.entries(stats).sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (!key.startsWith(prefix)) continue;
    out.people += s.people;
    out.active += s.active;
    out.canceled += s.canceled;
    out.freelas += s.freelas;
    if (s.active > 0) out.daysWithReserves += 1;
    if (s.people > 0 && (!out.busiest || s.people > out.busiest.people)) out.busiest = { key, people: s.people };
  }
  return out;
}

/** Hoje e os próximos dias (dia sem nada também aparece, zerado). */
export function upcomingDays(stats: Record<string, DayStats>, todayKey: string, count = 7): { key: string; weekday: number; stats: DayStats }[] {
  const [y, m, d] = todayKey.split("-").map(Number);
  return Array.from({ length: count }, (_, i) => {
    const date = new Date(y, m - 1, d + i);
    const key = dayKey(date.getFullYear(), date.getMonth() + 1, date.getDate());
    return { key, weekday: date.getDay(), stats: stats[key] ?? EMPTY_DAY };
  });
}

/** Próximo dia (depois de afterKey) com reserva ativa; null se não houver. */
export function nextBusyDay(
  stats: Record<string, DayStats>,
  afterKey: string,
): { key: string; year: number; month: number; day: number; weekday: number; active: number; people: number } | null {
  const key = Object.keys(stats)
    .filter((k) => k > afterKey && stats[k].active > 0)
    .sort()[0];
  if (!key) return null;
  const [year, month, day] = key.split("-").map(Number);
  return { key, year, month, day, weekday: new Date(year, month - 1, day).getDay(), active: stats[key].active, people: stats[key].people };
}

type DayConfigs = {
  disabledDays?: number[];
  blockedDates?: { date: string; reason?: string; scope?: "all" | "reserves" }[];
  openDates?: { date: string; reason?: string }[];
  specialDates?: { date: string; description?: string }[];
} | null;

export type DayInfo = {
  /** Dia fechado (Configurações → Geral): `all` fecha tudo; senão, só as reservas de mesa. */
  closed: { reason: string; all: boolean } | null;
  /** Dia da semana sem reservas pelo site (e a data não foi aberta à parte). */
  noReserves: boolean;
  /** Dia aberto extra (Configurações → Geral): motivo ou "Aberto à parte". Só quando não está fechado. */
  opened: string | null;
  /** Data especial (descrição). */
  special: string | null;
};

export function dayInfo(key: string, weekday: number, cfg: DayConfigs): DayInfo {
  if (!cfg) return { closed: null, noReserves: false, opened: null, special: null };
  const blocked = cfg.blockedDates?.find((b) => b.date === key);
  const open = blocked ? undefined : cfg.openDates?.find((o) => o.date === key);
  const special = cfg.specialDates?.find((s) => s.date === key);
  return {
    closed: blocked ? { reason: blocked.reason?.trim() ?? "", all: blocked.scope !== "reserves" } : null,
    noReserves: !open && !!cfg.disabledDays?.includes(weekday),
    opened: open ? open.reason?.trim() || "Aberto à parte" : null,
    special: special ? special.description?.trim() || "Data especial" : null,
  };
}

/**
 * Quão cheio está o dia (0 a 4) pela lotação máxima do dia; sem lotação
 * configurada, em relação ao dia mais cheio do mês (aí nunca chega a 4, "lotado").
 */
export function occupancyLevel(people: number, maxCapacity: number, monthMax: number): 0 | 1 | 2 | 3 | 4 {
  if (people <= 0) return 0;
  if (maxCapacity > 0) {
    const r = people / maxCapacity;
    return r >= 1 ? 4 : r >= 0.8 ? 3 : r >= 0.5 ? 2 : 1;
  }
  const r = monthMax > 0 ? people / monthMax : 0;
  return r >= 0.8 ? 3 : r >= 0.5 ? 2 : 1;
}
