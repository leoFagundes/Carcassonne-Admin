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
