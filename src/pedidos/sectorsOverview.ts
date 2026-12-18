/**
 * Pedidos → Setores como painel de conferência: o que sai em cada setor, a
 * impressora que o atende agora, os itens que fogem do setor da categoria e
 * os avisos do que está mal configurado (antes de o pedido não sair).
 * Só conta o que está nos pedidos (venda ligada).
 */
import { NO_PRINT, resolveSector, type PedidosConfig } from "./config";
import type { PrintStatus, SectorStatus } from "./printStatus";

export type SectorItem = { id: string; name: string; type: string; sale: { active: boolean; sector: string | null } | null };

export type SectorCard = {
  sector: string;
  /** Categorias que mandam para este setor, na ordem do cardápio. */
  categories: string[];
  /** Itens nos pedidos que saem aqui. */
  items: number;
  /** Desses, quantos por setor próprio (não pela categoria). */
  own: number;
  /** A impressora agora (null: sem acesso aos computadores ou carregando). */
  status: SectorStatus | null;
};

export type SectorException = { id: string; name: string; category: string; categorySector: string | null; own: string; missing: boolean };

export type SectorWarning = { kind: "categoria-sem-setor" | "setor-apagado" | "programa-desligado" | "sem-impressora" | "setor-vazio"; text: string };

const live = (items: SectorItem[]) => items.filter((i): i is SectorItem & { sale: NonNullable<SectorItem["sale"]> } => !!i.sale?.active);
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const list = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}`);

/** Para onde o item sai: o setor próprio, senão o da categoria. Setor próprio que sumiu: null (não sai). */
function whereItGoes(item: SectorItem & { sale: { sector: string | null } }, config: PedidosConfig): string | null {
  if (item.sale.sector) return resolveSector(config.sectors, item.sale.sector);
  return resolveSector(config.sectors, config.categorySectors[item.type]);
}

export function sectorCards(config: PedidosConfig, categories: string[], items: SectorItem[], status: PrintStatus | null): { cards: SectorCard[]; noPrint: { categories: string[]; items: number } } {
  const active = live(items);
  const catsOf = (sector: string) => categories.filter((c) => resolveSector(config.sectors, config.categorySectors[c]) === sector);
  const goingTo = (sector: string) => active.filter((i) => whereItGoes(i, config) === sector);
  const cards = config.sectors.map((sector): SectorCard => {
    const here = goingTo(sector);
    return {
      sector,
      categories: catsOf(sector),
      items: here.length,
      own: here.filter((i) => !!i.sale.sector).length,
      status: status ? (status.sectors.find((s) => same(s.sector, sector)) ?? { sector, state: "sem" }) : null,
    };
  });
  return { cards, noPrint: { categories: catsOf(NO_PRINT), items: goingTo(NO_PRINT).length } };
}

export function sectorExceptions(config: PedidosConfig, categories: string[], items: SectorItem[]): SectorException[] {
  const rank = (c: string) => (categories.includes(c) ? categories.indexOf(c) : categories.length);
  return live(items)
    .filter((i) => !!i.sale.sector)
    .map((i): SectorException => {
      const raw = i.sale.sector as string;
      const own = resolveSector(config.sectors, raw);
      return { id: i.id, name: i.name, category: i.type, categorySector: resolveSector(config.sectors, config.categorySectors[i.type]), own: own ?? raw.trim(), missing: own === null };
    })
    .filter((x) => x.missing || x.own !== x.categorySector)
    .sort((a, b) => rank(a.category) - rank(b.category) || a.name.localeCompare(b.name, "pt-BR"));
}

export function sectorWarnings(config: PedidosConfig, categories: string[], items: SectorItem[], status: PrintStatus | null): SectorWarning[] {
  const active = live(items);
  const out: SectorWarning[] = [];

  // Categoria sem setor com item que depende dela (sem setor próprio válido)
  const loose = categories.filter(
    (c) => !resolveSector(config.sectors, config.categorySectors[c]) && active.some((i) => i.type === c && !resolveSector(config.sectors, i.sale.sector)),
  );
  if (loose.length)
    out.push({
      kind: "categoria-sem-setor",
      text: `${list(loose)} ${loose.length === 1 ? "está" : "estão"} sem setor: os itens ${loose.length === 1 ? "dela" : "delas"} só aparecem no Lançar com setor próprio.`,
    });

  const gone = active.filter((i) => i.sale.sector && !resolveSector(config.sectors, i.sale.sector)).length;
  if (gone) out.push({ kind: "setor-apagado", text: `${gone} ${gone === 1 ? "item" : "itens"} com um setor que não existe mais (veja a categoria em Setor de cada categoria).` });

  const { cards } = sectorCards(config, categories, items, status);
  if (status && !status.online) out.push({ kind: "programa-desligado", text: "O programa de impressão está desligado: não dá para conferir as impressoras agora." });
  else if (status)
    for (const c of cards)
      if (c.items > 0 && c.status?.state === "sem") out.push({ kind: "sem-impressora", text: `Nenhuma impressora atende ${c.sector}: os pedidos desse setor ficam esperando na fila.` });

  for (const c of cards) if (c.items === 0) out.push({ kind: "setor-vazio", text: `${c.sector} não recebe nenhum item.` });
  return out;
}
