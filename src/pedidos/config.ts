/**
 * Configuração dos Pedidos (documento pedidosConfig/geral): os setores de
 * impressão do pub e qual setor cada categoria do cardápio usa.
 *
 * Sem imports com "@/": o programa de impressão (print-agent/) também lê os
 * setores daqui.
 */

export const PEDIDOS_CONFIG_COLLECTION = "pedidosConfig";
export const PEDIDOS_CONFIG_DOC = "geral";

export type PedidosConfig = {
  /** Setores de impressão ("Bar", "Cozinha"…): cada impressora atende um ou mais. */
  sectors: string[];
  /** Categoria do cardápio (tipo do item) → setor (ou NO_PRINT). O item pode ter setor próprio. */
  categorySectors: Record<string, string>;
};

/**
 * "Não imprimir": no lugar do setor (categoria ou item). O item entra na comanda
 * e na conta, só não sai no papel (o garçom mesmo pega, ex.: refrigerante).
 */
export const NO_PRINT = "-";

export const DEFAULT_PEDIDOS_CONFIG: PedidosConfig = { sectors: ["Bar", "Cozinha"], categorySectors: {} };
export const MAX_SECTORS = 12;

const clean = (v: unknown, max: number) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");

/** Lista de setores sem vazios nem repetidos (maiúsculas não contam). */
export function cleanSectorList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const v of raw) {
    const s = clean(v, 40);
    if (s && s !== "*" && s !== NO_PRINT && !out.some((x) => x.toLowerCase() === s.toLowerCase())) out.push(s);
  }
  return out.slice(0, MAX_SECTORS);
}

export function sanitizePedidosConfig(raw: unknown): PedidosConfig {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const sectors = cleanSectorList(r.sectors);
  const list = sectors.length ? sectors : [...DEFAULT_PEDIDOS_CONFIG.sectors];
  const categorySectors: Record<string, string> = {};
  if (r.categorySectors && typeof r.categorySectors === "object") {
    for (const [category, sector] of Object.entries(r.categorySectors as Record<string, unknown>)) {
      const s = clean(sector, 40);
      const match = s === NO_PRINT ? NO_PRINT : list.find((x) => x.toLowerCase() === s.toLowerCase());
      if (category.trim() && match) categorySectors[category.trim().slice(0, 60)] = match;
    }
  }
  return { sectors: list, categorySectors };
}

/** Setor que existe na lista (com a grafia da lista), ou null. NO_PRINT não é setor: ver resolveSector. */
export const findSector = (sectors: string[], name: string | null | undefined) =>
  name ? (sectors.find((s) => s.toLowerCase() === name.trim().toLowerCase()) ?? null) : null;

/** Setor da lista, NO_PRINT ("Não imprimir") ou null (nenhum escolhido / não existe mais). */
export const resolveSector = (sectors: string[], name: string | null | undefined) => (name?.trim() === NO_PRINT ? NO_PRINT : findSector(sectors, name));

/** Nome do setor para a tela ("não imprime" no lugar do NO_PRINT). */
export const sectorLabel = (s: string) => (s === NO_PRINT ? "não imprime" : s);
