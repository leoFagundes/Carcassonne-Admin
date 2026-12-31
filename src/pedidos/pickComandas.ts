/**
 * Dividir conta: o que foi digitado vira as comandas da conta. Comanda: "1001"
 * ou "1001,1002"; mesa: "42" ou "1,2" (mesas juntas). Número que não está aberto
 * (a pessoa não pediu nada) só entra com confirmação, pagando a entrada.
 */
import { emptyId } from "./calculator";
import { MAX_COMANDAS_PER_CONTA } from "./contas";
import { liveTargets, missingNumbers, parseLiveQuery, type LiveQuery } from "./liveSearch";
import { parseTablesInput } from "./tableLaunch";

type OpenLike = { id: string; number: number; table: number; treino: boolean };
export type Picked = { id: string; number: number };
export type PickResult = { kind: "erro"; error: string } | { kind: "vazias"; numbers: number[] } | { kind: "ok"; comandas: Picked[]; byTable: boolean };

/**
 * O que estava no campo do Lançar ("1001,5" = comanda, mesa; "m42" = mesa) como
 * se digita aqui, onde a vírgula junta comandas. "1001,1002" com as duas abertas
 * continua sendo as duas.
 */
export function fromLaunchField(text: string, by: "comanda" | "mesa", open: { number: number; table: number }[]): { text: string; by: "comanda" | "mesa" } {
  const t = text.trim();
  if (by === "mesa") return { text: t, by };
  const m = /^m\s*(.+)$/i.exec(t);
  if (m) return { text: m[1], by: "mesa" };
  const pair = /^(\d+)[,.;#\s]+(\d+)$/.exec(t);
  if (!pair) return { text: t.replace(/[,.;#\s]+$/, ""), by };
  const second = Number(pair[2]);
  const isTable = !open.some((c) => c.number === second) || open.find((c) => c.number === Number(pair[1]))?.table === second;
  return { text: isTable ? pair[1] : `${pair[1]},${second}`, by };
}

export function pickComandas(text: string, by: "comanda" | "mesa", open: OpenLike[], opts: { entrada: boolean; confirmEmpty?: boolean }): PickResult {
  const fail = (error: string): PickResult => ({ kind: "erro", error });
  const tables = by === "mesa" ? parseTablesInput(text) : null;
  if (by === "mesa" && !tables) return fail("Digite a mesa (ex.: 42), ou 1,2 para mesas juntas.");
  const q: LiveQuery = tables ? { kind: "mesa", tables } : parseLiveQuery(text);
  const missing = missingNumbers(q, open);
  if (missing.length) {
    if (!opts.entrada) return fail(missing.length === 1 ? `A comanda ${missing[0]} não está aberta.` : `As comandas ${missing.join(", ")} não estão abertas.`);
    if (!opts.confirmEmpty) return { kind: "vazias", numbers: missing };
  }
  const numbers = q.kind === "uma" ? [q.number] : q.kind === "varias" ? q.numbers : null;
  if (!numbers) {
    const r = liveTargets(q, open);
    if (r.error) return fail(q.kind === "mesa" ? r.error : "Digite o número da comanda, ex.: 1001 (1001,1002 junta as duas).");
    return { kind: "ok", comandas: r.comandas.map((c) => ({ id: c.id, number: c.number })), byTable: true };
  }
  if (numbers.length > MAX_COMANDAS_PER_CONTA) return fail(`No máximo ${MAX_COMANDAS_PER_CONTA} comandas numa conta.`);
  if (numbers.some((n) => n < 1 || n > 99_999)) return fail("Número de comanda inválido.");
  const found = liveTargets({ kind: "varias", numbers: numbers.filter((n) => !missing.includes(n)) }, open).comandas;
  return { kind: "ok", comandas: numbers.map((n) => ({ id: found.find((c) => c.number === n)?.id ?? emptyId(n), number: n })), byTable: false };
}
