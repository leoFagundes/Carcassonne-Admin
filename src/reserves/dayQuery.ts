// Como achar as reservas de um dia no banco sem ler a coleção inteira. O dia e
// o mês foram gravados de dois jeitos ao longo do tempo: o site grava "05" e o
// admin gravava "5". A busca pede os dois.

export type DayQueryValues = { year: string; months: string[]; days: string[] };

const variants = (n: number) => [...new Set([String(n), String(n).padStart(2, "0")])];

export function dayQueryValues(year: number, month: number, day: number): DayQueryValues {
  return { year: String(year), months: variants(month), days: variants(day) };
}

/** Data da reserva no formato que o site grava: dia e mês com dois dígitos. */
export function bookingDateOf(year: number, month: number, day: number) {
  return { day: String(day).padStart(2, "0"), month: String(month).padStart(2, "0"), year: String(year) };
}
