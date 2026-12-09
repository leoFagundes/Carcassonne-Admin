/**
 * Calculadora do garçom (página Calculadora): só calcula a divisão na mesa,
 * não lança nem fecha nada. Junta as comandas digitadas; se o computador já
 * montou ou imprimiu a conta dessas comandas, usa os descontos e combos dela.
 */
import { splitByOwners, splitEqual } from "./bill";
import { splitByComanda, type ComandaMoves, type ComandaSplitSource } from "./comandaSplit";
import type { SplitShare } from "./contas";
import type { PendingConta } from "./pendingConta";

/**
 * Pôs uma comanda que está numa conta junta do computador: entram as outras
 * comandas dela que ainda estão abertas (na ordem da conta).
 */
export function withJoined(ids: string[], pendings: PendingConta[], openIds: string[]): string[] {
  const out = [...ids];
  for (const p of pendings) {
    if (!p.comandaIds.some((id) => out.includes(id))) continue;
    for (const id of p.comandaIds) if (!out.includes(id) && openIds.includes(id)) out.push(id);
  }
  return out;
}

/**
 * Comanda que não pediu nada (não está aberta) e entra na calculadora só com a
 * entrada. Fica só na tela: nada é aberto nem gravado.
 */
const EMPTY_PREFIX = "vazia:";
export const emptyId = (number: number) => `${EMPTY_PREFIX}${number}`;
export const isEmptyId = (id: string) => id.startsWith(EMPTY_PREFIX);

export type CalcMember = { id: string; number: number; table: number | null; openedAt: number | null; empty: boolean };
type OpenLike = { id: string; number: number; table: number; openedAt: number | null };

/**
 * As comandas da calculadora, na ordem em que entraram: a que fechou no meio
 * sai; a "só entrada" que foi aberta de verdade (alguém lançou ou fechou) vira
 * a comanda real, sem repetir.
 */
export function calcMembers(ids: string[], open: OpenLike[]): { ids: string[]; members: CalcMember[] } {
  const members: CalcMember[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    let c: OpenLike | undefined;
    let empty: number | null = null;
    if (isEmptyId(id)) {
      const n = Number(id.slice(EMPTY_PREFIX.length));
      c = open.find((o) => o.number === n);
      if (!c) empty = n;
    } else {
      c = open.find((o) => o.id === id);
    }
    if (c && !seen.has(c.id)) {
      seen.add(c.id);
      members.push({ id: c.id, number: c.number, table: c.table, openedAt: c.openedAt, empty: false });
    } else if (empty !== null && Number.isInteger(empty) && !seen.has(id)) {
      seen.add(id);
      members.push({ id, number: empty, table: null, openedAt: null, empty: true });
    }
  }
  return { ids: members.map((m) => m.id), members };
}

/** A conta do computador com exatamente estas comandas (senão a calculadora usa a prévia). */
export function matchingPending(ids: string[], pendings: PendingConta[]): PendingConta | null {
  const set = new Set(ids);
  return pendings.find((p) => p.comandaIds.length === set.size && p.comandaIds.every((id) => set.has(id))) ?? null;
}

type ItemSource = ComandaSplitSource & { totalCents: number };

export type CalcInput =
  | { mode: "igual"; totalCents: number; people: number }
  | { mode: "itens"; bill: ItemSource; people: number; owners: Record<string, number[]> }
  | { mode: "comanda"; bill: ItemSource; comandas: { id: string; number: number }[]; moves: ComandaMoves };

/** Quanto cada parte paga (a soma dá o total). */
export function calcShares(input: CalcInput): SplitShare[] {
  if (input.mode === "igual") return splitEqual(input.totalCents, input.people).map((cents, i) => ({ label: `Pessoa ${i + 1}`, cents }));
  if (input.mode === "itens") return splitByOwners(input.bill, input.owners, input.people).map((cents, i) => ({ label: `Pessoa ${i + 1}`, cents }));
  return splitByComanda(
    input.bill,
    input.comandas.map((c) => c.id),
    input.moves,
  ).map((cents, i) => ({ label: `Comanda ${input.comandas[i].number}`, cents }));
}
