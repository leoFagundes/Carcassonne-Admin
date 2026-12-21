/**
 * Ao vivo: qual comanda acabou de receber pedido (para tocar o som e destacar
 * por alguns segundos). Compara com a leitura anterior: a primeira só guarda
 * (abrir a tela não toca) e pedido mais velho que 2 min não conta (ex.: a
 * internet voltou e chegou tudo de uma vez).
 */
export const FRESH_MAX_AGE_MS = 2 * 60_000;
/** Quanto tempo a comanda fica destacada. */
export const FRESH_SHOW_MS = 12_000;

type Seen = Map<string, number | null>;

export function freshComandas(prev: Seen | null, list: { id: string; lastOrderAt: number | null }[], now: number): { seen: Seen; fresh: string[] } {
  const seen: Seen = new Map(list.map((c) => [c.id, c.lastOrderAt]));
  if (!prev) return { seen, fresh: [] };
  const fresh = list
    .filter((c) => {
      if (c.lastOrderAt === null || now - c.lastOrderAt > FRESH_MAX_AGE_MS) return false;
      const before = prev.get(c.id);
      return before === undefined || before === null || c.lastOrderAt > before;
    })
    .map((c) => c.id);
  return { seen, fresh };
}
