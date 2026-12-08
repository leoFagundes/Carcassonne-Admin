/**
 * Itens internos (documento pedidosConfig/extras): o que se vende e não está
 * no cardápio do cliente (embalagem, dose extra, taxa da rolha). Têm código,
 * preço e impressora próprios e entram na tela do garçom como qualquer item.
 *
 * O cardápio vale mais: item interno com código já usado no cardápio (ou
 * repetido entre os internos) fica parado até trocar o código.
 */
import { resolveSector, type PedidosConfig } from "./config";

export const EXTRAS_DOC = "extras";
export const MAX_EXTRAS = 60;
const MAX_CODE = 99_999;
const MAX_PRICE = 100_000_00;

export type InternalItem = {
  id: string;
  name: string;
  code: number | null;
  priceCents: number | null;
  /** Setor de impressão ou NO_PRINT. */
  sector: string | null;
  /** Aparece para lançar. */
  active: boolean;
  /** Opções para o garçom escolher uma (ex.: Coca, Guaraná); vale com 2 ou mais. */
  choices: string[];
};

export const MAX_EXTRA_CHOICES = 20;

/** Opções sem repetir (maiúscula/minúscula não conta), sem vazias, até 20. */
export function cleanChoices(raw: unknown): string[] {
  const out: string[] = [];
  for (const v of Array.isArray(raw) ? raw : []) {
    const s = clean(v, 40);
    if (s && !out.some((x) => x.toLowerCase() === s.toLowerCase())) out.push(s);
    if (out.length >= MAX_EXTRA_CHOICES) break;
  }
  return out;
}

const clean = (v: unknown, max: number) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");
const int = (v: unknown, min: number, max: number) => (typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null);

/** Documento do banco → lista (sem id: fora; o resto vira padrão seguro). */
export function sanitizeExtras(raw: unknown): InternalItem[] {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (!Array.isArray(r.items)) return [];
  const out: InternalItem[] = [];
  for (const it of r.items.slice(0, MAX_EXTRAS)) {
    const o = (it && typeof it === "object" ? it : {}) as Record<string, unknown>;
    const id = clean(o.id, 24);
    if (!id || out.some((x) => x.id === id)) continue;
    out.push({
      id,
      name: clean(o.name, 60),
      code: int(o.code, 1, MAX_CODE),
      priceCents: int(o.priceCents, 0, MAX_PRICE),
      sector: clean(o.sector, 40) || null,
      active: o.active === true,
      choices: cleanChoices(o.choices),
    });
  }
  return out;
}

/**
 * O que impede o item interno de aparecer na tela do garçom.
 * `menuUsage`: código → nomes no cardápio de vendas (ver codeUsage).
 */
export function extraProblems(item: InternalItem, list: InternalItem[], config: PedidosConfig, menuUsage: Map<number, string[]>): string[] {
  const problems: string[] = [];
  if (!item.name) problems.push("Escreva o nome.");
  if (item.code === null) problems.push("Falta o código.");
  if (item.priceCents === null) problems.push("Falta o preço.");
  if (!resolveSector(config.sectors, item.sector)) problems.push("Escolha a impressora.");
  if (item.code !== null) {
    const menu = menuUsage.get(item.code);
    // Entre os internos, o primeiro da lista fica com o código
    const before = list.slice(0, Math.max(0, list.findIndex((x) => x.id === item.id))).find((x) => x.code === item.code);
    const owner = menu?.length ? menu[0] : before ? before.name || "outro item de Outros" : null;
    if (owner) problems.push(`O código ${item.code} já é de ${owner}.`);
  }
  return problems;
}
