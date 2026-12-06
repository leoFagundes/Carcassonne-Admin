import type { ReserveType } from "@/types";

/**
 * Contas das Estatísticas de reservas (Configurações → Estatísticas → Reservas).
 * Recebem as reservas já filtradas pelo período.
 */

type R = Pick<ReserveType, "bookingDate" | "time" | "adults" | "childs" | "status" | "code">;

/** Linhas do mapa de calor: segunda a domingo (o fim de semana fica junto, embaixo). */
export const HEAT_DAYS = [
  { wd: 1, short: "Seg", long: "Segunda" },
  { wd: 2, short: "Ter", long: "Terça" },
  { wd: 3, short: "Qua", long: "Quarta" },
  { wd: 4, short: "Qui", long: "Quinta" },
  { wd: 5, short: "Sex", long: "Sexta" },
  { wd: 6, short: "Sáb", long: "Sábado" },
  { wd: 0, short: "Dom", long: "Domingo" },
] as const;

const weekday = (r: R) => new Date(Number(r.bookingDate.year), Number(r.bookingDate.month) - 1, Number(r.bookingDate.day)).getDay();

/** Hora cheia do horário da reserva ("18:30" e "18:0" → 18); sem horário válido → null. */
export function reserveHour(time: string | undefined): number | null {
  const h = Number((time ?? "").split(":")[0]);
  return time && Number.isInteger(h) && h >= 0 && h <= 23 ? h : null;
}

export interface Heatmap {
  /** Horas que aparecem nas reservas, em ordem (as da madrugada vão depois das da noite). */
  hours: number[];
  /** counts[linha de HEAT_DAYS][coluna de hours] */
  counts: number[][];
  rowTotals: number[];
  colTotals: number[];
  max: number;
  total: number;
}

/** Ordem da noite: 0h–5h vêm depois das 23h (o pub fecha de madrugada). */
const nightOrder = (h: number) => (h < 6 ? h + 24 : h);

/** Reservas confirmadas por dia da semana × hora de chegada. */
export function reserveHeatmap(reserves: R[]): Heatmap {
  const confirmed = reserves.filter((r) => r.status === "confirmed");
  const hours = [...new Set(confirmed.map((r) => reserveHour(r.time)).filter((h): h is number => h !== null))].sort((a, b) => nightOrder(a) - nightOrder(b));
  const counts = HEAT_DAYS.map(() => hours.map(() => 0));
  for (const r of confirmed) {
    const h = reserveHour(r.time);
    if (h === null) continue;
    const row = HEAT_DAYS.findIndex((d) => d.wd === weekday(r));
    counts[row][hours.indexOf(h)]++;
  }
  const rowTotals = counts.map((row) => row.reduce((s, v) => s + v, 0));
  const colTotals = hours.map((_, c) => counts.reduce((s, row) => s + row[c], 0));
  return { hours, counts, rowTotals, colTotals, max: Math.max(0, ...counts.flat()), total: rowTotals.reduce((s, v) => s + v, 0) };
}

export interface GroupSizes {
  rows: { size: number; count: number; share: number; codes: string[] }[];
  /** Média de pessoas por reserva confirmada (null sem reservas). */
  average: number | null;
  /** Tamanho mais comum (null sem reservas). */
  mostCommon: number | null;
}

/** Quantas reservas confirmadas de cada tamanho (adultos + crianças). */
export function groupSizes(reserves: R[]): GroupSizes {
  const confirmed = reserves.filter((r) => r.status === "confirmed");
  const map = new Map<number, string[]>();
  for (const r of confirmed) {
    const size = (r.adults || 0) + (r.childs || 0);
    map.set(size, [...(map.get(size) ?? []), r.code]);
  }
  const total = confirmed.length;
  const rows = [...map.entries()]
    .sort(([a], [b]) => a - b)
    .map(([size, codes]) => ({ size, count: codes.length, share: total ? codes.length / total : 0, codes }));
  const people = rows.reduce((s, r) => s + r.size * r.count, 0);
  const top = rows.reduce<(typeof rows)[number] | null>((best, r) => (!best || r.count > best.count ? r : best), null);
  return { rows, average: total ? people / total : null, mostCommon: top?.size ?? null };
}

/** Reservas confirmadas em cada mês do ano (12 números). */
export function monthlyReserveCounts(reserves: Pick<ReserveType, "bookingDate" | "status">[], year: number): number[] {
  const counts = Array<number>(12).fill(0);
  for (const r of reserves) if (r.status === "confirmed" && Number(r.bookingDate.year) === year) counts[Number(r.bookingDate.month) - 1]++;
  return counts;
}
