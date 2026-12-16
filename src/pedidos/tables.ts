/** Visão por mesas do Ao vivo: as comandas abertas de cada mesa, com o total da mesa. */

type TableLike = { id: string; number: number; table: number; totalCents: number; lastOrderAt: number | null };

export type TableGroup<T extends TableLike> = { table: number; comandas: T[]; totalCents: number; lastOrderAt: number | null };

export function groupByTable<T extends TableLike>(list: T[]): TableGroup<T>[] {
  const map = new Map<number, T[]>();
  for (const c of list) map.set(c.table, [...(map.get(c.table) ?? []), c]);
  return [...map.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([table, comandas]) => {
      const sorted = [...comandas].sort((a, b) => a.number - b.number);
      const times = sorted.map((x) => x.lastOrderAt).filter((t): t is number => t !== null);
      return { table, comandas: sorted, totalCents: sorted.reduce((s, x) => s + x.totalCents, 0), lastOrderAt: times.length ? Math.max(...times) : null };
    });
}

/** Mesas ligadas por conta: um cartão com todas elas (`tables` em ordem). */
export type TableCluster<T extends TableLike> = TableGroup<T> & { tables: number[] };

/**
 * Mesas juntas na visão por mesas: uma conta (ou um grupo de contas da mesma
 * mesa separada) com comandas de mais de uma mesa liga essas mesas, também em
 * cadeia (1 com 2 e 2 com 5 = 1 + 2 + 5). Só contam as comandas da lista.
 */
export function linkTables<T extends TableLike>(groups: TableGroup<T>[], pendings: { comandaIds: string[]; grupo?: string }[]): TableCluster<T>[] {
  const tableOf = new Map(groups.flatMap((g) => g.comandas.map((c) => [c.id, g.table] as const)));
  const parent = new Map(groups.map((g) => [g.table, g.table]));
  const find = (t: number): number => {
    const p = parent.get(t)!;
    if (p === t) return t;
    const root = find(p);
    parent.set(t, root);
    return root;
  };
  const union = (list: number[]) => {
    for (const t of list.slice(1)) {
      const [a, b] = [find(list[0]), find(t)];
      if (a !== b) parent.set(Math.max(a, b), Math.min(a, b));
    }
  };
  const byGrupo = new Map<string, number[]>();
  for (const p of pendings) {
    const ts = [...new Set(p.comandaIds.flatMap((id) => (tableOf.has(id) ? [tableOf.get(id)!] : [])))];
    if (p.grupo) byGrupo.set(p.grupo, [...(byGrupo.get(p.grupo) ?? []), ...ts]);
    else union(ts);
  }
  for (const ts of byGrupo.values()) union([...new Set(ts)]);

  const out = new Map<number, TableGroup<T>[]>();
  for (const g of groups) out.set(find(g.table), [...(out.get(find(g.table)) ?? []), g]);
  return [...out.values()].map((gs) => {
    const comandas = gs.flatMap((g) => g.comandas);
    const times = gs.map((g) => g.lastOrderAt).filter((t): t is number => t !== null);
    return { table: gs[0].table, tables: gs.map((g) => g.table), comandas, totalCents: gs.reduce((s, g) => s + g.totalCents, 0), lastOrderAt: times.length ? Math.max(...times) : null };
  });
}
