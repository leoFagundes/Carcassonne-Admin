/**
 * Entregar comandas (opcional, Regras → Entrega de comandas): quem recebe o
 * grupo diz a mesa e os números entregues, e as comandas já abrem com a
 * entrada, antes do primeiro pedido.
 */
import { MAX_COMANDA, type Comanda } from "./orders";
import { isFromPreviousDay } from "./workday";

export const MAX_HAND_OUT = 30;
/** Passou disto numa vez só: a tela confirma antes (pode ter sido um número errado). */
export const HAND_OUT_CONFIRM = 10;

/** "1001-1006, 1010 1012" (ou "1001 a 1006 e 1010") → números, sem repetir, na ordem. */
export function parseHandOut(raw: string): { numbers: number[]; error: string | null } {
  const text = raw.trim().toLowerCase().replace(/\s*(?:-|–|\ba\b|até)\s*/g, "-").replace(/\s+e\s+/g, ",");
  if (!text) return { numbers: [], error: null };
  const out: number[] = [];
  for (const part of text.split(/[\s,;.+#]+/).filter(Boolean)) {
    const m = /^(\d{1,6})(?:-(\d{1,6}))?$/.exec(part);
    if (!m) return { numbers: [], error: "Use números: 1001 ou 1001-1006." };
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    if (a < 1 || b < 1 || a > MAX_COMANDA || b > MAX_COMANDA) return { numbers: [], error: `Comanda de 1 a ${MAX_COMANDA}.` };
    if (b < a) return { numbers: [], error: `De ${b} a ${a}: o menor vem primeiro.` };
    if (b - a >= MAX_HAND_OUT) return { numbers: [], error: `No máximo ${MAX_HAND_OUT} comandas por vez.` };
    for (let n = a; n <= b; n++) if (!out.includes(n)) out.push(n);
  }
  return out.length > MAX_HAND_OUT ? { numbers: [], error: `No máximo ${MAX_HAND_OUT} comandas por vez.` } : { numbers: out, error: null };
}

/** Enquanto digita: o que já dá para entender ("1001-" e "1001-10" ainda são só a 1001). */
export function liveHandOut(raw: string): { numbers: number[]; error: string | null } {
  const text = raw.trim().replace(/[\s,;.+#\-–]+$/, "");
  const r = parseHandOut(text);
  if (!r.error) return r;
  // O fim do intervalo ainda pela metade: por enquanto, só o começo dele
  const half = /^(.*?)(\d{1,6})\s*[-–]\s*(\d{1,6})$/.exec(text);
  if (half && half[3].length < half[2].length) {
    const start = parseHandOut(`${half[1]}${half[2]}`);
    if (!start.error) return start;
  }
  return r;
}

/** Números → o texto do campo, com os seguidos em intervalo: "1001-1003,1010". */
export function handOutText(numbers: number[]): string {
  const list = [...new Set(numbers)].sort((a, b) => a - b);
  const out: string[] = [];
  for (let i = 0; i < list.length; ) {
    let j = i;
    while (list[j + 1] === list[j] + 1) j++;
    out.push(j - i >= 2 ? `${list[i]}-${list[j]}` : list.slice(i, j + 1).join(","));
    i = j + 1;
  }
  return out.join(",");
}

/** Os mesmos números para ler: "1001 até 1003 e 1010". */
export function handOutLabel(numbers: number[]): string {
  const parts = handOutText(numbers).split(",").map((p) => p.replace("-", " até "));
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} e ${parts[parts.length - 1]}` : parts[0];
}

/** Botões "até" (-) e "e" (,): põe o sinal depois do último número, trocando um que já esteja lá. */
export const withSeparator = (text: string, sep: "-" | ",") => `${text.trim().replace(/[\s,;.+#\-–]+$/, "")}${sep}`;

/** Por que esta comanda não pode ser entregue agora (null = livre). */
export function handOutProblem(number: number, open: Comanda[], now: number): string | null {
  const c = open.find((x) => x.number === number);
  if (!c) return null;
  return isFromPreviousDay(c, now) ? "aberta de outro dia" : `já na mesa ${c.table}`;
}

/** A próxima do bloco (depois da última digitada) que ainda está livre. */
export function nextHandOut(numbers: number[], open: Comanda[]): number | null {
  if (!numbers.length) return null;
  const busy = new Set([...numbers, ...open.map((c) => c.number)]);
  for (let n = numbers[numbers.length - 1] + 1; n <= MAX_COMANDA; n++) if (!busy.has(n)) return n;
  return null;
}
