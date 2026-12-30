/**
 * Entregar comandas (opcional, Regras → Entrega de comandas): quem recebe o
 * grupo diz a mesa e os números entregues, e as comandas já abrem com a
 * entrada, antes do primeiro pedido.
 */
import { MAX_COMANDA, type Comanda } from "./orders";
import { isFromPreviousDay } from "./workday";

export const MAX_HAND_OUT = 30;

/** "1001-1006, 1010 1012" (ou "1001 a 1006") → números, sem repetir, na ordem. */
export function parseHandOut(raw: string): { numbers: number[]; error: string | null } {
  const text = raw.trim().toLowerCase().replace(/\s*(?:-|–|\ba\b|\baté\b)\s*/g, "-");
  if (!text) return { numbers: [], error: null };
  const out: number[] = [];
  for (const part of text.split(/[\s,;.+]+/).filter(Boolean)) {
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
