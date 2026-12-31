/**
 * Dividir conta (Lançar): quais comandas entram na conta e quanto cada parte
 * paga. Se o computador já montou ou imprimiu a conta dessas comandas, valem os
 * descontos e combos dela. Conta separada no computador não é somada com a
 * outra: cada uma tem os seus descontos.
 */
import { splitByOwners, splitEqual } from "./bill";
import { splitByComanda, type ComandaMoves, type ComandaSplitSource } from "./comandaSplit";
import type { SplitShare } from "./contas";
import type { PendingConta } from "./pendingConta";
import { WHOLE_PART } from "./tablePay";

/**
 * Pôs uma comanda que está numa conta junta do computador: entram as outras
 * comandas dela que ainda estão abertas (na ordem da conta).
 */
export function withJoined(ids: string[], pendings: Pick<PendingConta, "comandaIds">[], openIds: string[]): string[] {
  const out = [...ids];
  for (const p of pendings) {
    if (!p.comandaIds.some((id) => ids.includes(id))) continue;
    for (const id of p.comandaIds) if (!out.includes(id) && openIds.includes(id)) out.push(id);
  }
  return out;
}

export type ContaChoice = { ids: string[]; pending: PendingConta | null };

/**
 * As contas em que estas comandas estão no computador: cada conta com todas as
 * comandas abertas dela e, por último, as que não estão em conta nenhuma.
 * Uma só = é ela; mais de uma = a tela pergunta qual.
 */
export function contaChoices(ids: string[], pendings: PendingConta[], openIds: string[]): ContaChoice[] {
  const touched = pendings.filter((p) => p.comandaIds.some((id) => ids.includes(id)));
  const out: ContaChoice[] = touched
    .sort((a, b) => (a.grupo && a.grupo === b.grupo ? (a.grupoN ?? 99) - (b.grupoN ?? 99) : 0))
    .map((p) => ({ ids: p.comandaIds.filter((id) => openIds.includes(id)), pending: p }))
    .filter((c) => c.ids.length > 0);
  const taken = new Set(out.flatMap((c) => c.ids));
  const free = ids.filter((id) => !taken.has(id) && (isEmptyId(id) || openIds.includes(id)));
  if (free.length) out.push({ ids: free, pending: null });
  return out;
}

/** Dá para pôr todas numa conta só? Só quando no máximo uma já tem conta no computador (valem os descontos dela). */
export const canJoinAll = (choices: ContaChoice[]) => choices.length > 1 && choices.filter((c) => c.pending).length <= 1;

/** A conta do computador destas comandas (null = nenhuma, ou mais de uma). */
export function pendingOf(ids: string[], pendings: PendingConta[]): PendingConta | null {
  const touched = pendings.filter((p) => p.comandaIds.some((id) => ids.includes(id)));
  return touched.length === 1 ? touched[0] : null;
}

/**
 * Comanda que não pediu nada (não está aberta) e entra só com a entrada. Fica
 * só na tela: nada é aberto.
 */
const EMPTY_PREFIX = "vazia:";
export const emptyId = (number: number) => `${EMPTY_PREFIX}${number}`;
export const isEmptyId = (id: string) => id.startsWith(EMPTY_PREFIX);

/** "vazia:1003" que foi aberta de verdade vira o id da comanda (também dentro das chaves das linhas). */
export function realId(byNumber: Map<number, string>) {
  return (s: string) => s.replace(/vazia:(\d+)(?=$|:)/g, (m, n: string) => byNumber.get(Number(n)) ?? m);
}

export type CalcMember = { id: string; number: number; table: number | null; openedAt: number | null; empty: boolean };
type OpenLike = { id: string; number: number; table: number; openedAt: number | null };

/**
 * As comandas da conta, na ordem em que entraram. A que fechou no meio vai para
 * `closed`; a "só entrada" que foi aberta de verdade vira a real, sem repetir.
 */
export function calcMembers(list: { id: string; number: number }[], open: OpenLike[]): { members: CalcMember[]; closed: number[]; opened: Map<number, string> } {
  const members: CalcMember[] = [];
  const closed: number[] = [];
  const opened = new Map<number, string>();
  const seen = new Set<string>();
  for (const x of list) {
    const empty = isEmptyId(x.id);
    const c = empty ? open.find((o) => o.number === x.number) : open.find((o) => o.id === x.id);
    if (c && empty) opened.set(x.number, c.id);
    const id = c?.id ?? x.id;
    if (seen.has(id)) continue;
    seen.add(id);
    if (c) members.push({ id: c.id, number: c.number, table: c.table, openedAt: c.openedAt, empty: false });
    else if (empty) members.push({ id: x.id, number: x.number, table: null, openedAt: null, empty: true });
    else closed.push(x.number);
  }
  return { members, closed, opened };
}

type ItemSource = ComandaSplitSource & { totalCents: number };

export type CalcInput =
  | { mode: "livre"; totalCents: number }
  | { mode: "igual"; totalCents: number; people: number }
  | { mode: "itens"; bill: ItemSource; people: number; owners: Record<string, number[]> }
  | { mode: "comanda"; bill: ItemSource; comandas: { id: string; number: number }[]; moves: ComandaMoves };

export const comandaPart = (number: number) => `Comanda ${number}`;

/** Quanto cada parte paga (a soma dá o total). */
export function calcShares(input: CalcInput): SplitShare[] {
  if (input.mode === "livre") return [{ label: WHOLE_PART, cents: input.totalCents }];
  if (input.mode === "igual") return splitEqual(input.totalCents, input.people).map((cents, i) => ({ label: `Pessoa ${i + 1}`, cents }));
  if (input.mode === "itens") return splitByOwners(input.bill, input.owners, input.people).map((cents, i) => ({ label: `Pessoa ${i + 1}`, cents }));
  return splitByComanda(
    input.bill,
    input.comandas.map((c) => c.id),
    input.moves,
  ).map((cents, i) => ({ label: comandaPart(input.comandas[i].number), cents }));
}
