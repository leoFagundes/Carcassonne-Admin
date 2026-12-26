import type { GeneralConfigsType } from "@/types";
import { weekdayOf } from "@/rental/dates";
import { cleanBlockedDates, openDateFor } from "@/utils/closedDays";
import { daysArray } from "@/utils/patternValues";
import { phoneDigits, reserveDateKey } from "./publicReserve";

// Avisos do formulário de reserva do admin. O admin pode passar por cima de
// todas as regras do site: nada aqui impede de salvar, só avisa.

export type AdminReserveWarning = {
  id: "past" | "closed" | "weekday" | "advance" | "too_late" | "time" | "per_reserve" | "capacity" | "duplicate";
  text: string;
};

type DayReserve = {
  id?: string;
  name?: string;
  phone?: string;
  time?: string;
  status?: string;
  adults?: number;
  childs?: number;
  bookingDate?: unknown;
};

export type AdminReserveInput = {
  /** "YYYY-MM-DD". */
  date: string;
  time: string;
  people: number;
  phone: string;
  /** Reserva sendo editada: fica fora da lotação e da repetida. */
  editingId?: string;
  configs: Partial<GeneralConfigsType> | null;
  /** Reservas do mesmo dia. */
  dayReserves: DayReserve[];
  /** "YYYY-MM-DD" de hoje e a hora cheia agora, em Brasília. */
  today: string;
  hour: number;
};

const people = (r: DayReserve) => (Number(r.adults) || 0) + (Number(r.childs) || 0);
const pessoas = (n: number) => `${n} ${n === 1 ? "pessoa" : "pessoas"}`;
const brDate = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;

/** Pessoas confirmadas no dia, sem a reserva que está sendo editada. */
export function dayPeople(dayReserves: DayReserve[], editingId?: string): number {
  return dayReserves
    .filter((r) => r.status === "confirmed" && (!editingId || r.id !== editingId))
    .reduce((total, r) => total + people(r), 0);
}

/** Último dia que o calendário do site aceita ("YYYY-MM-DD"). */
function lastBookableDay(today: string, months: number): string {
  const [y, m, d] = today.split("-").map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastOfMonth = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastOfMonth));
  return target.toISOString().slice(0, 10);
}

export function adminReserveWarnings(input: AdminReserveInput): AdminReserveWarning[] {
  const { date, configs, today } = input;
  const out: AdminReserveWarning[] = [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return out;

  if (date < today) out.push({ id: "past", text: `A data (${brDate(date)}) já passou.` });

  const closed = cleanBlockedDates(configs?.blockedDates).find((entry) => entry.date === date);
  if (closed) {
    out.push({ id: "closed", text: `Dia fechado${closed.reason ? `: ${closed.reason}` : ""}. O site não aceita reserva nesta data.` });
  } else {
    const weekday = weekdayOf(date);
    if ((configs?.disabledDays ?? []).includes(weekday) && !openDateFor(configs?.openDates, date)) {
      out.push({ id: "weekday", text: `${daysArray[weekday]} não tem reserva pelo site.` });
    }
  }

  const months = configs?.maxMonthsInAdvance ?? 0;
  if (months > 0 && date > lastBookableDay(today, months)) {
    out.push({
      id: "advance",
      text: `Mais longe que o prazo do site (${months} ${months === 1 ? "mês" : "meses"} de antecedência).`,
    });
  }

  const limit = configs?.hoursToCloseReserve ?? 0;
  if (limit > 0 && date === today && input.hour >= limit) {
    out.push({ id: "too_late", text: `Depois das ${limit}h o site não aceita mais reserva para hoje.` });
  }

  const times = configs?.enabledTimes ?? [];
  if (input.time && times.length > 0 && !times.includes(input.time)) {
    out.push({ id: "time", text: `${input.time} não está entre os horários do site.` });
  }

  const perReserve = configs?.maxCapacityInReserve ?? 0;
  if (perReserve > 0 && input.people > perReserve) {
    out.push({ id: "per_reserve", text: `Mais que o máximo por reserva no site (${pessoas(perReserve)}).` });
  }

  const sameDay = input.dayReserves.filter((r) => reserveDateKey(r.bookingDate) === date);
  const perDay = configs?.maxCapacityInDay ?? 0;
  const taken = dayPeople(sameDay, input.editingId);
  if (perDay > 0 && input.people > 0 && taken + input.people > perDay) {
    out.push({
      id: "capacity",
      text: `O dia passa da lotação: ${taken} já reservadas + ${input.people} = ${taken + input.people} de ${perDay}.`,
    });
  }

  const phone = phoneDigits(input.phone);
  if (phone.length >= 8) {
    const same = sameDay.find(
      (r) =>
        r.status === "confirmed" &&
        (!input.editingId || r.id !== input.editingId) &&
        phoneDigits(r.phone).slice(-8) === phone.slice(-8),
    );
    if (same) {
      out.push({
        id: "duplicate",
        text: `Já existe uma reserva com este telefone neste dia: ${same.name?.trim() || "sem nome"}, ${same.time ?? ""}, ${pessoas(people(same))}.`,
      });
    }
  }

  return out;
}
