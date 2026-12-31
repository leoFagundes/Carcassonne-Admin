/**
 * Busca do Ao vivo (e o F9): o que foi digitado vira uma comanda, várias
 * ("1001,1002") ou uma mesa ("m42"), para os atalhos abrirem direto o
 * fechamento. Sem banco e sem tela.
 */
import { MAX_COMANDAS_PER_CONTA } from "./contas";
import { parseMesaInput } from "./tableLaunch";

export type LiveQuery =
  | { kind: "vazio" }
  | { kind: "uma"; number: number }
  | { kind: "varias"; numbers: number[] }
  | { kind: "mesa"; tables: number[] }
  | { kind: "invalido" };

type ComandaLike = { id: string; number: number; table: number; treino: boolean };

/** Só o que a busca aceita: números, separadores e o "m" da mesa. */
export const cleanLiveQuery = (text: string) => text.replace(/[^0-9mM,.+;\s]/g, "").slice(0, 80);

export function parseLiveQuery(text: string): LiveQuery {
  const t = text.trim();
  if (!t) return { kind: "vazio" };
  const tables = parseMesaInput(t);
  if (tables) return { kind: "mesa", tables };
  if (!/^\d{1,6}([\s,;+]+\d{1,6})*$/.test(t)) return { kind: "invalido" };
  const numbers = [...new Set(t.split(/[\s,;+]+/).map(Number))];
  return numbers.length === 1 ? { kind: "uma", number: numbers[0] } : { kind: "varias", numbers };
}

/** A comanda aberta com esse número (a de verdade antes da do treino). */
const byNumber = <T extends ComandaLike>(list: T[], n: number) => list.filter((c) => c.number === n).sort((a, b) => Number(a.treino) - Number(b.treino))[0];

/** O que a lista mostra para a busca. */
export function liveMatches<T extends ComandaLike>(q: LiveQuery, list: T[]): T[] {
  switch (q.kind) {
    case "vazio":
    case "invalido":
      return q.kind === "vazio" ? list : [];
    case "uma": {
      const term = String(q.number);
      const found = list.filter((c) => String(c.number).includes(term) || String(c.table) === term);
      return [...found.filter((c) => c.number === q.number), ...found.filter((c) => c.number !== q.number)];
    }
    case "varias":
      return list.filter((c) => q.numbers.includes(c.number));
    case "mesa":
      return list.filter((c) => q.tables.includes(c.table));
  }
}

/**
 * Números digitados que não têm comanda aberta (a pessoa não pediu nada, mas
 * paga a entrada): o fechamento oferece abrir só com a entrada. Mesa não conta.
 */
export function missingNumbers<T extends ComandaLike>(q: LiveQuery, list: T[]): number[] {
  const numbers = q.kind === "uma" ? [q.number] : q.kind === "varias" ? q.numbers : [];
  return numbers.filter((n) => n >= 1 && n <= 99999 && !byNumber(list, n));
}

/** Quem o atalho abre no fechamento (juntas, na ordem digitada). */
export function liveTargets<T extends ComandaLike>(q: LiveQuery, list: T[]): { comandas: T[]; error: string | null } {
  const fail = (error: string) => ({ comandas: [] as T[], error });
  let comandas: T[];
  if (q.kind === "uma") {
    const c = byNumber(list, q.number);
    if (!c) return fail(`A comanda ${q.number} não está aberta.`);
    comandas = [c];
  } else if (q.kind === "varias") {
    const missing = q.numbers.filter((n) => !byNumber(list, n));
    if (missing.length) return fail(missing.length === 1 ? `A comanda ${missing[0]} não está aberta.` : `As comandas ${missing.join(", ")} não estão abertas.`);
    comandas = q.numbers.map((n) => byNumber(list, n));
  } else if (q.kind === "mesa") {
    comandas = list.filter((c) => q.tables.includes(c.table));
    if (!comandas.length) return fail(q.tables.length === 1 ? `Nenhuma comanda aberta na mesa ${q.tables[0]}.` : `Nenhuma comanda aberta nas mesas ${q.tables.join("+")}.`);
  } else {
    return fail("Digite o número da comanda (ou 1001,1002 para juntar, ou m42 para a mesa).");
  }
  if (comandas.length > MAX_COMANDAS_PER_CONTA) return fail(`No máximo ${MAX_COMANDAS_PER_CONTA} comandas numa conta.`);
  return { comandas, error: null };
}

type ClosedLike = { numbers: number[]; tables: number[]; closedAt: number | null; reopenedAt: number | null };

/**
 * Contas já fechadas hoje que a busca acha: o número exato, ou um pedaço dele a
 * partir de três dígitos (com menos, viria a noite inteira). Reaberta não entra:
 * a comanda dela está aberta de novo. O número exato vem antes; depois, a mais nova.
 */
export function closedMatches<T extends ClosedLike>(q: LiveQuery, contas: T[]): T[] {
  const live = contas.filter((c) => c.reopenedAt === null);
  const newest = (list: T[]) => [...list].sort((a, b) => (b.closedAt ?? Infinity) - (a.closedAt ?? Infinity));
  switch (q.kind) {
    case "vazio":
    case "invalido":
      return [];
    case "uma": {
      const term = String(q.number);
      const exact = (c: T) => c.numbers.includes(q.number);
      const found = newest(live.filter((c) => exact(c) || c.tables.includes(q.number) || (term.length >= 3 && c.numbers.some((n) => String(n).includes(term)))));
      return [...found.filter(exact), ...found.filter((c) => !exact(c))];
    }
    case "varias":
      return newest(live.filter((c) => c.numbers.some((n) => q.numbers.includes(n))));
    case "mesa":
      return newest(live.filter((c) => c.tables.some((t) => q.tables.includes(t))));
  }
}
