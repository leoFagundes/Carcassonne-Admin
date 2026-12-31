/**
 * Reservas vistas pelo cliente, sem login: só o necessário para ele reconhecer
 * a própria reserva (primeiro nome, dia, horário, pessoas e situação). E-mail,
 * telefone, observação e mesa nunca saem do servidor.
 */

export interface PublicReserve {
  id: string;
  code: string;
  /** "AAAA-MM-DD". */
  date: string;
  time: string;
  firstName: string;
  adults: number;
  childs: number;
  status: "confirmed" | "canceled";
  /** O cliente já chegou (marcado pela equipe). */
  arrived: boolean;
}

/**
 * Reserva achada pela consulta de e-mail + telefone: só para ver. Sem o id e
 * sem o código: o código é o que altera e cancela (vem no e-mail), e com o id dava para
 * pedir o código pela lista "Neste aparelho".
 */
export type ContactReserve = Omit<PublicReserve, "id" | "code">;

/** Tira o id e o código (o que permitiria alterar ou cancelar). */
export function toContactReserve(r: PublicReserve): ContactReserve {
  return { date: r.date, time: r.time, firstName: r.firstName, adults: r.adults, childs: r.childs, status: r.status, arrived: r.arrived };
}

type Raw = Record<string, unknown>;

const isObj = (v: unknown): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v);
const count = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

/** "AAAA-MM-DD" do bookingDate ({ day, month, year } em texto), ou null se estiver estranho. */
export function reserveDateKey(bookingDate: unknown): string | null {
  if (!isObj(bookingDate)) return null;
  const y = Number(bookingDate.year);
  const m = Number(bookingDate.month);
  const d = Number(bookingDate.day);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d) || y < 2000 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function firstName(name: unknown): string {
  return typeof name === "string" ? name.trim().split(/\s+/)[0]?.slice(0, 40) ?? "" : "";
}

/** A reserva no formato do cliente (null se faltar o essencial). */
export function toPublicReserve(id: string, raw: unknown): PublicReserve | null {
  if (!isObj(raw)) return null;
  const date = reserveDateKey(raw.bookingDate);
  if (!date) return null;
  return {
    id,
    code: typeof raw.code === "string" ? raw.code.replace(/^#/, "").toLowerCase() : "",
    date,
    time: typeof raw.time === "string" ? raw.time.slice(0, 10) : "",
    firstName: firstName(raw.name),
    adults: count(raw.adults),
    childs: count(raw.childs),
    status: raw.status === "canceled" ? "canceled" : "confirmed",
    arrived: raw.isArrived === true,
  };
}

/** Pessoas com reserva confirmada em cada dia, de `fromDate` em diante (é tudo o que o calendário precisa). */
export function occupancyByDay(reserves: unknown[], fromDate: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of reserves) {
    if (!isObj(r) || r.status !== "confirmed") continue;
    const date = reserveDateKey(r.bookingDate);
    if (!date || date < fromDate) continue;
    out[date] = (out[date] ?? 0) + count(r.adults) + count(r.childs);
  }
  return out;
}

export const normalizeEmail = (v: unknown) => (typeof v === "string" ? v.trim().toLowerCase() : "");

/** Só os números do telefone, sem o 55 do Brasil na frente. */
export function phoneDigits(v: unknown): string {
  const digits = typeof v === "string" ? v.replace(/\D/g, "") : "";
  return digits.length > 11 && digits.startsWith("55") ? digits.slice(2) : digits;
}

/**
 * O e-mail e o telefone digitados batem com os da reserva? O telefone vale
 * pelos últimos 8 dígitos (com ou sem DDD, com ou sem o 9 na frente).
 */
export function contactMatches(raw: unknown, email: string, phone: string): boolean {
  if (!isObj(raw)) return false;
  const e = normalizeEmail(email);
  const p = phoneDigits(phone);
  if (!e || p.length < 8) return false;
  return normalizeEmail(raw.email) === e && phoneDigits(raw.phone).slice(-8) === p.slice(-8);
}

/** Reservas de hoje em diante primeiro as mais próximas. */
export function sortUpcoming<T extends PublicReserve>(list: T[], today: string): T[] {
  return list.filter((r) => r.date >= today).sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
}

// ───────────── reservas guardadas neste aparelho ─────────────

export const DEVICE_RESERVES_KEY = "carcassonne-minhas-reservas";
export const MAX_DEVICE_RESERVES = 10;

export interface DeviceReserve {
  id: string;
  /** Dia da reserva ("AAAA-MM-DD"): depois dele, sai da lista sem precisar perguntar ao servidor. */
  date: string;
}

const ID_RE = /^[A-Za-z0-9]{1,40}$/;

/** Lê a lista guardada (tolerante a lixo e a versões antigas). */
export function parseDeviceReserves(raw: string | null): DeviceReserve[] {
  if (!raw) return [];
  try {
    const list: unknown = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    const seen = new Set<string>();
    const out: DeviceReserve[] = [];
    for (const item of list) {
      if (!isObj(item) || typeof item.id !== "string" || !ID_RE.test(item.id) || seen.has(item.id)) continue;
      if (typeof item.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(item.date)) continue;
      seen.add(item.id);
      out.push({ id: item.id, date: item.date });
    }
    return out.slice(-MAX_DEVICE_RESERVES);
  } catch {
    return [];
  }
}

/** Põe (ou atualiza) uma reserva e tira as que já passaram. */
export function addDeviceReserve(list: DeviceReserve[], item: DeviceReserve, today: string): DeviceReserve[] {
  return [...list.filter((r) => r.id !== item.id && r.date >= today), item].slice(-MAX_DEVICE_RESERVES);
}

/** Só as de hoje em diante. */
export function currentDeviceReserves(list: DeviceReserve[], today: string): DeviceReserve[] {
  return list.filter((r) => r.date >= today);
}
