/**
 * Configuração dos Pedidos (documento pedidosConfig/geral): os setores de
 * impressão do pub e qual setor cada categoria do cardápio usa.
 *
 * Sem imports com "@/": o programa de impressão (print-agent/) também lê os
 * setores daqui.
 */
import { sanitizeItemOrder, type ItemOrder } from "./itemOrder";

export const PEDIDOS_CONFIG_COLLECTION = "pedidosConfig";
export const PEDIDOS_CONFIG_DOC = "geral";

export type PedidosConfig = {
  /** Setores de impressão ("Bar", "Cozinha"…): cada impressora atende um ou mais. */
  sectors: string[];
  /** Categoria do cardápio (tipo do item) → setor (ou NO_PRINT). O item pode ter setor próprio. */
  categorySectors: Record<string, string>;
  /** Categoria → faixa de códigos reservada (ex.: Snacks 1 a 20). Item novo nela pega o próximo livre. */
  codeRanges: Record<string, CodeRange>;
  /** Categoria → ids dos itens na ordem escolhida (setas no Cardápio de vendas). */
  itemOrder?: ItemOrder;
  /** Listas de opções dos extras (ex.: Molhos): cada extra do cardápio pode usar uma. */
  addonLists?: AddonList[];
};

/** Lista de opções: cadastrada uma vez, usada por quantos extras for preciso. */
export type AddonList = { id: string; name: string; options: string[] };
export const MAX_ADDON_LISTS = 12;
export const MAX_ADDON_OPTIONS = 30;

export type CodeRange = { start: number; end: number };
const MAX_RANGE_CODE = 99_999;

/**
 * "Não imprimir": no lugar do setor (categoria ou item). O item entra na comanda
 * e na conta, só não sai no papel (o garçom mesmo pega, ex.: refrigerante).
 */
export const NO_PRINT = "-";

export const DEFAULT_PEDIDOS_CONFIG: PedidosConfig = { sectors: ["Bar", "Cozinha"], categorySectors: {}, codeRanges: {}, itemOrder: {} };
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

/** Opções sem repetir (maiúscula/minúscula não conta) e sem vazias. */
export function cleanAddonOptions(raw: unknown): string[] {
  const out: string[] = [];
  for (const v of Array.isArray(raw) ? raw : []) {
    const s = clean(v, 40);
    if (s && !out.some((x) => x.toLowerCase() === s.toLowerCase())) out.push(s);
  }
  return out.slice(0, MAX_ADDON_OPTIONS);
}

export function sanitizeAddonLists(raw: unknown): AddonList[] {
  const out: AddonList[] = [];
  for (const v of Array.isArray(raw) ? raw.slice(0, MAX_ADDON_LISTS) : []) {
    const x = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
    const id = clean(x.id, 24);
    if (id && !out.some((l) => l.id === id)) out.push({ id, name: clean(x.name, 40) || "Lista", options: cleanAddonOptions(x.options) });
  }
  return out;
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
  const codeRanges: Record<string, CodeRange> = {};
  if (r.codeRanges && typeof r.codeRanges === "object") {
    for (const [category, raw] of Object.entries(r.codeRanges as Record<string, unknown>).slice(0, 60)) {
      const x = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
      const ok = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= MAX_RANGE_CODE;
      if (category.trim() && ok(x.start) && ok(x.end) && x.end >= x.start) codeRanges[category.trim().slice(0, 60)] = { start: x.start, end: x.end };
    }
  }
  const addonLists = sanitizeAddonLists(r.addonLists);
  return { sectors: list, categorySectors, codeRanges, itemOrder: sanitizeItemOrder(r.itemOrder), ...(addonLists.length ? { addonLists } : {}) };
}

/** Setor que existe na lista (com a grafia da lista), ou null. NO_PRINT não é setor: ver resolveSector. */
export const findSector = (sectors: string[], name: string | null | undefined) =>
  name ? (sectors.find((s) => s.toLowerCase() === name.trim().toLowerCase()) ?? null) : null;

/** Setor da lista, NO_PRINT ("Não imprimir") ou null (nenhum escolhido / não existe mais). */
export const resolveSector = (sectors: string[], name: string | null | undefined) => (name?.trim() === NO_PRINT ? NO_PRINT : findSector(sectors, name));

/** Nome do setor para a tela ("não imprime" no lugar do NO_PRINT). */
export const sectorLabel = (s: string) => (s === NO_PRINT ? "não imprime" : s);
