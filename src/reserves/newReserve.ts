import { todaySP, RENTAL_TZ } from "@/rental/dates";
import { normalizeReserveCode } from "@/utils/utilFunctions";
import { normalizeEmail, phoneDigits, reserveDateKey } from "./publicReserve";

/**
 * Reserva nova feita pelo site: o servidor grava (o navegador do cliente não
 * fala mais com o banco). Aqui só a parte de regra: limpar o que chegou do
 * formulário e o horário limite de hoje.
 */

export interface NewReserve {
  code: string;
  name: string;
  email: string;
  phone: string;
  bookingDate: { day: string; month: string; year: string };
  time: string;
  adults: number;
  childs: 0;
  observation: string;
  status: "confirmed";
  table: "";
}

export type NewReserveResult = { ok: true; reserve: NewReserve } | { ok: false; message: string };

const MAX_NAME = 120;
const MAX_OBSERVATION = 1000;
const MAX_PEOPLE = 500;

const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const pad2 = (n: number) => String(n).padStart(2, "0");

/** Dia que existe no calendário (31/02 não passa). */
function validDate(raw: unknown): NewReserve["bookingDate"] | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const [day, month, year] = [Number(r.day), Number(r.month), Number(r.year)];
  if (![day, month, year].every(Number.isInteger) || year < 2000 || year > 2100) return null;
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  return { day: pad2(day), month: pad2(month), year: String(year) };
}

export function sanitizeNewReserve(raw: unknown): NewReserveResult {
  if (!raw || typeof raw !== "object") return { ok: false, message: "Dados da reserva inválidos." };
  const r = raw as Record<string, unknown>;

  const name = text(r.name).slice(0, MAX_NAME);
  if (!name) return { ok: false, message: "Por favor, preencha o nome." };
  const email = text(r.email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) {
    return { ok: false, message: "Por favor, insira um e-mail válido." };
  }
  const phone = text(r.phone).slice(0, 40);
  const digits = phoneDigits(phone).length;
  if (digits < 8 || digits > 15) return { ok: false, message: "Por favor, insira um telefone válido." };

  const bookingDate = validDate(r.bookingDate);
  if (!bookingDate) return { ok: false, message: "Escolha uma data válida." };
  const time = text(r.time).slice(0, 10);
  if (!time) return { ok: false, message: "Escolha um horário." };
  const adults = r.adults;
  if (typeof adults !== "number" || !Number.isInteger(adults) || adults < 1 || adults > MAX_PEOPLE) {
    return { ok: false, message: "Número de pessoas inválido." };
  }

  const normalized = typeof r.code === "string" ? normalizeReserveCode(r.code) : "";
  const code = normalized.length >= 6 && normalized.length <= 12 ? normalized : "";

  return {
    ok: true,
    reserve: {
      code,
      name,
      email,
      phone,
      bookingDate,
      time,
      adults,
      childs: 0,
      observation: text(r.observation).slice(0, MAX_OBSERVATION),
      status: "confirmed",
      table: "",
    },
  };
}

/** Hora cheia agora em Brasília (o servidor roda em outro fuso). */
export function hourSP(now: Date = new Date()): number {
  const h = new Intl.DateTimeFormat("en-GB", { timeZone: RENTAL_TZ, hour: "2-digit", hourCycle: "h23" }).format(now);
  return Number(h);
}

/**
 * Reserva para hoje depois do horário limite (Configurações de reserva). Sem
 * limite configurado (0 ou ausente), não bloqueia.
 */
export function pastTodayLimit(bookingDate: NewReserve["bookingDate"], hoursToClose: number | undefined, now: Date = new Date()): boolean {
  if (!hoursToClose || hoursToClose <= 0) return false;
  return reserveDateKey(bookingDate) === todaySP(now) && hourSP(now) >= hoursToClose;
}

/** O mesmo pedido mandado de novo (ex.: a internet caiu na volta da resposta). */
export function sameReserveRequest(existing: Record<string, unknown>, incoming: NewReserve): boolean {
  return (
    normalizeEmail(existing.email) === normalizeEmail(incoming.email) &&
    reserveDateKey(existing.bookingDate) === reserveDateKey(incoming.bookingDate) &&
    existing.time === incoming.time
  );
}
