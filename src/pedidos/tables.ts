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

/** Mesas ligadas por conta: um cartão com as comandas dessa conta (`tables` em ordem). */
export type TableCluster<T extends TableLike> = TableGroup<T> & { tables: number[]; /** Todas as comandas do cartão (antes da busca). */ allIds: string[] };

/**
 * Mesas juntas na visão por mesas: uma conta (ou as contas de uma mesa separada)
 * com comandas de mais de uma mesa vira um cartão só, com as comandas dela. As
 * outras comandas dessas mesas continuam no cartão da própria mesa (a 1003 da
 * mesa 10 não entra no cartão "4 + 10" só porque a 1004 juntou com a 1002).
 * Duas contas diferentes são dois cartões, mesmo dividindo uma mesa.
 */
export function linkTables<T extends TableLike>(groups: TableGroup<T>[], pendings: { comandaIds: string[]; grupo?: string }[]): TableCluster<T>[] {
  const byId = new Map(groups.flatMap((g) => g.comandas.map((c) => [c.id, c] as const)));
  const units: string[][] = [];
  const byGrupo = new Map<string, string[]>();
  for (const p of pendings) {
    const ids = p.comandaIds.filter((id) => byId.has(id));
    if (p.grupo) byGrupo.set(p.grupo, [...(byGrupo.get(p.grupo) ?? []), ...ids]);
    else units.push(ids);
  }
  units.push(...byGrupo.values());
  const used = new Set<string>();
  const clusters: TableCluster<T>[] = [];
  for (const ids of units) {
    const list = [...new Set(ids)].filter((id) => !used.has(id)).map((id) => byId.get(id)!);
    const tables = [...new Set(list.map((c) => c.table))].sort((a, b) => a - b);
    if (tables.length < 2) continue;
    list.forEach((c) => used.add(c.id));
    const comandas = list.sort((a, b) => a.table - b.table || a.number - b.number);
    clusters.push({ ...sum(comandas, tables[0]), tables, allIds: comandas.map((c) => c.id) });
  }
  const singles = groups
    .map((g) => g.comandas.filter((c) => !used.has(c.id)))
    .filter((cs) => cs.length > 0)
    .map((cs) => ({ ...sum(cs, cs[0].table), tables: [cs[0].table], allIds: cs.map((c) => c.id) }));
  // Em ordem de mesa; na mesma mesa, o cartão só dela antes do de mesas juntas
  return [...singles, ...clusters].sort((a, b) => a.table - b.table || a.tables.length - b.tables.length);
}

function sum<T extends TableLike>(comandas: T[], table: number): TableGroup<T> {
  const times = comandas.map((x) => x.lastOrderAt).filter((t): t is number => t !== null);
  return { table, comandas, totalCents: comandas.reduce((s, x) => s + x.totalCents, 0), lastOrderAt: times.length ? Math.max(...times) : null };
}

/** A busca: cada cartão só com as comandas achadas (o total é o delas); cartão sem nenhuma some. */
export function onlyShown<T extends TableLike>(clusters: TableCluster<T>[], shown: Set<string>): TableCluster<T>[] {
  return clusters.flatMap((t) => {
    const cs = t.comandas.filter((c) => shown.has(c.id));
    return cs.length ? [{ ...t, ...sum(cs, t.table) }] : [];
  });
}
