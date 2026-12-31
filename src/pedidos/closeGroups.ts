/**
 * Fechar conta com a mesa separada em contas: quais contas a tela mostra e como
 * fica cada uma depois de separar de novo (puro; a tela grava).
 *
 * Cada conta é uma conta pendente (contasPendentes); as de uma mesa separada
 * levam o mesmo `grupo` e o número da conta (`grupoN`).
 * Desenho: docs/superpowers/specs/2026-12-15-contas-no-fechamento-design.md
 */
import type { PendingConta } from "./pendingConta";

/** Uma conta na tela: `key` é o id da conta pendente (ou "nova-…" antes de gravar). */
export type ContaSlot = { key: string; ids: string[]; pending: PendingConta | null };

/**
 * As contas com que o fechamento abre: as pendentes que tocam nas comandas pedidas,
 * mais as outras do mesmo grupo (na ordem do número da conta). Comanda solta entra
 * na primeira conta que já existe; sem nenhuma, todas numa conta nova.
 */
export function initialContas(startIds: string[], pendings: PendingConta[], openIds: string[]): { grupo: string | null; contas: ContaSlot[] } {
  const open = new Set(openIds);
  const start = startIds.filter((id) => open.has(id));
  const touching = pendings.filter((p) => p.comandaIds.some((id) => start.includes(id)));
  const grupo = touching.find((p) => p.grupo)?.grupo ?? null;
  const chosen = [...touching];
  if (grupo) for (const p of pendings) if (p.grupo === grupo && !chosen.includes(p)) chosen.push(p);
  // Grupo: na ordem do número da conta; o resto, na ordem em que apareceu
  const ordered = chosen
    .map((p, i) => ({ p, i }))
    .sort((a, b) => (a.p.grupo === grupo && b.p.grupo === grupo ? (a.p.grupoN ?? 99) - (b.p.grupoN ?? 99) || a.i - b.i : a.i - b.i))
    .map((x) => x.p);
  const contas: ContaSlot[] = [];
  const used = new Set<string>();
  for (const p of ordered) {
    const ids = p.comandaIds.filter((id) => open.has(id) && !used.has(id));
    ids.forEach((id) => used.add(id));
    if (ids.length) contas.push({ key: p.id, ids, pending: p });
  }
  const loose = start.filter((id) => !used.has(id));
  if (loose.length) {
    if (contas.length) contas[0] = { ...contas[0], ids: [...contas[0].ids, ...loose] };
    else contas.push({ key: "nova-1", ids: loose, pending: null });
  }
  return { grupo, contas };
}

/**
 * Para cada grupo novo, a conta antiga com mais comandas em comum (cada antiga uma vez).
 * `stuck`: comandas que não saem da conta (pagamento): a conta segue com elas, mesmo que entrem muitas.
 */
export function matchGroups(old: string[][], next: string[][], stuck: string[] = []): (number | null)[] {
  const pairs: { o: number; n: number; common: number; held: number }[] = [];
  next.forEach((g, n) =>
    old.forEach((og, o) => {
      const same = g.filter((id) => og.includes(id));
      if (same.length) pairs.push({ o, n, common: same.length, held: same.filter((id) => stuck.includes(id)).length });
    }),
  );
  pairs.sort((a, b) => b.held - a.held || b.common - a.common || a.o - b.o || a.n - b.n);
  const out: (number | null)[] = next.map(() => null);
  const takenOld = new Set<number>();
  for (const { o, n } of pairs) {
    if (out[n] !== null || takenOld.has(o)) continue;
    out[n] = o;
    takenOld.add(o);
  }
  return out;
}

/**
 * Separou de novo: cada grupo novo fica com a conta antiga mais parecida (mesma chave),
 * o resto ganha chave nova. `moved`: comandas que mudaram de conta (os ajustes delas vão
 * junto); `dropped`: contas antigas que ficaram sem comanda.
 */
export function regroup(contas: ContaSlot[], next: string[][], newKey: () => string, stuck: string[] = []): { contas: ContaSlot[]; moved: { id: string; from: string; to: string }[]; dropped: ContaSlot[] } {
  const groups = next.filter((g) => g.length);
  const match = matchGroups(
    contas.map((c) => c.ids),
    groups,
    stuck,
  );
  const out: ContaSlot[] = groups.map((ids, i) => {
    const o = match[i];
    return o === null ? { key: newKey(), ids, pending: null } : { ...contas[o], ids };
  });
  const fromOf = new Map<string, string>();
  for (const c of contas) for (const id of c.ids) fromOf.set(id, c.key);
  const moved: { id: string; from: string; to: string }[] = [];
  for (const c of out)
    for (const id of c.ids) {
      const from = fromOf.get(id);
      if (from && from !== c.key) moved.push({ id, from, to: c.key });
    }
  const kept = new Set(out.map((c) => c.key));
  return { contas: out, moved, dropped: contas.filter((c) => !kept.has(c.key)) };
}
