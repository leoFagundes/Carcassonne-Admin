/**
 * A mesa inteira mudou de lugar: todas as comandas dela passam para a mesa
 * nova. As contas (juntas, separadas, com pagamento) ficam como estão.
 */
import type { TableMove } from "./dragContas";
import type { Comanda } from "./orders";

export type MesaMovePlan = { ok: false; reason: string } | { ok: true; moves: TableMove[]; from: number[]; message: string };

export function planMesaMove(comandas: Pick<Comanda, "id" | "number" | "table">[], to: number): MesaMovePlan {
  if (!comandas.length) return { ok: false, reason: "Mesa sem comanda aberta." };
  if (!Number.isInteger(to) || to < 1 || to > 999) return { ok: false, reason: "Mesa de 1 a 999." };
  const moves = comandas.filter((c) => c.table !== to).map((c): TableMove => ({ id: c.id, number: c.number, from: c.table, to }));
  if (!moves.length) return { ok: false, reason: "Já é esta mesa." };
  const from = [...new Set(moves.map((m) => m.from))].sort((a, b) => a - b);
  return { ok: true, moves, from, message: `${from.length > 1 ? `Mesas ${from.join(" + ")} mudaram` : `Mesa ${from[0]} mudou`} para a ${to}.` };
}

/** Grava todas ao mesmo tempo; diz quais entraram (dá para desfazer) e quais não. */
export async function runMoves(moves: TableMove[], setTable: (id: string, table: number) => Promise<unknown>): Promise<{ done: TableMove[]; failed: TableMove[]; error: unknown }> {
  const r = await Promise.allSettled(moves.map((m) => setTable(m.id, m.to)));
  const bad = r.find((x): x is PromiseRejectedResult => x.status === "rejected");
  return { done: moves.filter((_, i) => r[i].status === "fulfilled"), failed: moves.filter((_, i) => r[i].status === "rejected"), error: bad?.reason ?? null };
}

/** O que avisar quando alguma não mudou. */
export function moveFailText(r: { done: TableMove[]; failed: TableMove[]; error: unknown }): string {
  if (!r.failed.length) return "";
  const why = r.error instanceof Error && /fechou/i.test(r.error.message) ? "já fechou" : "confira a internet";
  return r.done.length ? `Não mudou de mesa: ${r.failed.map((m) => m.number).join(", ")} (${why}).` : `Não foi possível mudar a mesa (${why}).`;
}
