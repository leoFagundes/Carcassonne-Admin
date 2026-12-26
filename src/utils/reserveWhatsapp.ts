import { RENTAL_TZ, addDays, todaySP, weekdayOf } from "@/rental/dates";
import { daysArray } from "@/utils/patternValues";

// Mensagem de confirmação de reserva pelo WhatsApp (Configurações → Reservas).
// Módulo puro: monta o texto e o link wa.me; quem usa é a página Reservas e a
// prévia nas configurações.

export const RESERVE_WHATSAPP_DEFAULT = [
  "Olá, {saudacao}, {primeiro_nome}!",
  "Posso confirmar a reserva de {quando} no *Carcassonne Pub*?",
  "",
  "*Dia:* {dia_semana}, {data_curta}",
  "*Horário:* {horario}",
  "*Pessoas:* {pessoas}",
  "",
  "Se a quantidade de pessoas mudou, é só avisar.",
].join("\n");

export const RESERVE_WHATSAPP_VARIABLES = [
  { token: "{saudacao}", description: "Bom dia, boa tarde ou boa noite, pela hora do envio" },
  { token: "{primeiro_nome}", description: "Primeiro nome do cliente (Leonardo)" },
  { token: "{nome}", description: "Nome completo, como foi digitado" },
  { token: "{quando}", description: "Hoje, amanhã ou o dia com a data (sábado, 12/10)" },
  { token: "{horario}", description: "Horário da reserva (19:00)" },
  { token: "{pessoas}", description: "Total de pessoas (4 pessoas)" },
  { token: "{adultos}", description: "Adultos (3 adultos)" },
  { token: "{criancas}", description: "Crianças (1 criança, nenhuma criança)" },
  { token: "{data}", description: "Data completa (12/10/2026)" },
  { token: "{data_curta}", description: "Data curta (12/10)" },
  { token: "{dia_semana}", description: "Dia da semana (sábado)" },
  { token: "{codigo}", description: "Código da reserva" },
] as const;

/** O que a mensagem usa da reserva. */
export type ReserveMessageData = {
  name: string;
  code: string;
  bookingDate: { day: string; month: string; year: string };
  time: string;
  adults: number;
  childs: number;
};

/** Hora cheia (0–23) em Brasília. */
function hourSP(now: Date): number {
  const h = new Intl.DateTimeFormat("en-US", { timeZone: RENTAL_TZ, hour: "numeric", hourCycle: "h23" }).format(now);
  return Number(h) % 24;
}

/** Bom dia das 5h ao meio-dia, boa tarde até as 18h, boa noite no resto. */
export function greetingSP(now: Date = new Date()): "bom dia" | "boa tarde" | "boa noite" {
  const h = hourSP(now);
  if (h >= 5 && h < 12) return "bom dia";
  if (h >= 12 && h < 18) return "boa tarde";
  return "boa noite";
}

const weekdayLower = (dateKey: string) => daysArray[weekdayOf(dateKey)].toLowerCase();

/** "hoje", "amanhã" ou "sábado, 12/10" (datas "YYYY-MM-DD"). */
export function whenLabel(dateKey: string, today: string): string {
  if (dateKey === today) return "hoje";
  if (dateKey === addDays(today, 1)) return "amanhã";
  return `${weekdayLower(dateKey)}, ${dateKey.slice(8, 10)}/${dateKey.slice(5, 7)}`;
}

/** Primeira palavra do nome; tudo em maiúsculas ou minúsculas vira "Leonardo". */
export function firstName(name: string): string {
  const word = name.trim().split(/\s+/)[0] ?? "";
  if (!word) return "";
  const uniform = word === word.toLowerCase() || word === word.toUpperCase();
  return uniform ? word.charAt(0).toUpperCase() + word.slice(1).toLowerCase() : word;
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const pad2 = (v: string) => v.padStart(2, "0");
const capitalize = (v: string) => v.charAt(0).toUpperCase() + v.slice(1);

/** Começo do texto, depois de ponto final, "!" ou "?", ou começo de linha. */
const SENTENCE_START = /(^|[.!?]\s+|\n\s*)$/;

/**
 * Troca {saudacao}, {nome}, etc. pelos dados da reserva. Texto vazio usa o
 * padrão; variável desconhecida fica como está. Variável que abre uma frase
 * ganha inicial maiúscula ("Bom dia", "Hoje").
 */
export function fillReserveWhatsapp(template: string, reserve: ReserveMessageData, now: Date = new Date()): string {
  const text = template.trim() ? template : RESERVE_WHATSAPP_DEFAULT;
  const day = pad2(String(reserve.bookingDate.day));
  const month = pad2(String(reserve.bookingDate.month));
  const year = String(reserve.bookingDate.year);
  const dateKey = `${year}-${month}-${day}`;
  const adults = Number(reserve.adults) || 0;
  const childs = Number(reserve.childs) || 0;

  const values: Record<string, string> = {
    "{saudacao}": greetingSP(now),
    "{nome}": reserve.name.trim(),
    "{primeiro_nome}": firstName(reserve.name),
    "{quando}": whenLabel(dateKey, todaySP(now)),
    "{horario}": reserve.time,
    "{pessoas}": count(adults + childs, "pessoa", "pessoas"),
    "{adultos}": count(adults, "adulto", "adultos"),
    "{criancas}": childs === 0 ? "nenhuma criança" : count(childs, "criança", "crianças"),
    "{data}": `${day}/${month}/${year}`,
    "{data_curta}": `${day}/${month}`,
    "{dia_semana}": weekdayLower(dateKey),
    "{codigo}": reserve.code,
  };

  return text.replace(/\{[a-z_]+\}/g, (token, offset: number) => {
    const value = values[token];
    if (value === undefined) return token;
    return SENTENCE_START.test(text.slice(0, offset)) ? capitalize(value) : value;
  });
}

/**
 * Número para o wa.me: só dígitos, com DDI. Sem "+" na frente e com 10 ou 11
 * dígitos (DDD + número), é do Brasil e ganha o 55.
 */
export function whatsappNumber(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (raw.trim().startsWith("+")) return digits;
  return digits.length === 10 || digits.length === 11 ? `55${digits}` : digits;
}

/** Link do WhatsApp para o número, com o texto já escrito (se houver). */
export function reserveWhatsappUrl(phone: string, text?: string): string {
  const base = `https://wa.me/${whatsappNumber(phone)}`;
  return text ? `${base}?text=${encodeURIComponent(text)}` : base;
}
