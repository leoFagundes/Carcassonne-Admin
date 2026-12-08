/**
 * Cardápio de vendas: o que cada item e combo do cardápio precisa para ser
 * lançado num pedido (código, preço em número, setor de impressão).
 *
 * Fica num campo SEPARADO do item ("sale"), que só a página Pedidos grava.
 * O cardápio que o cliente vê (nome, descrição, preço em texto) não muda, e
 * item sem "sale" continua funcionando como sempre: a troca é aos poucos.
 */
import { parseBRL } from "@/rental/money";
import { resolveSector, type PedidosConfig } from "./config";

/** Uma forma de vender o item: "350 ml", "Broto", "Dose"… (vazio = preço único). */
export type SaleOption = { id: string; label: string; code: number | null; priceCents: number | null };
/** Adicional cobrado à parte ("Vodka" + R$ 5,00). */
export type SaleAddon = { id: string; label: string; priceCents: number | null };

export type MenuSale = {
  /** Aparece para lançar nos pedidos. */
  active: boolean;
  /** Setor próprio; null = o setor da categoria. */
  sector: string | null;
  options: SaleOption[];
  addons: SaleAddon[];
};

/** Parte do combo: escolhe um entre os itens listados (sem itens = só aparece na conta, ex.: Passaporte). */
export type ComboSlot = { id: string; label: string; qty: number; choices: { itemId: string; optionId: string }[] };

export type ComboSale = {
  active: boolean;
  code: number | null;
  priceCents: number | null;
  slots: ComboSlot[];
};

export const MAX_CODE = 99_999;
export const MAX_OPTIONS = 12;
export const MAX_ADDONS = 20;
export const MAX_SLOTS = 8;
export const MAX_SLOT_CHOICES = 80;
const MAX_PRICE = 100_000_00;

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");
const code = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= MAX_CODE ? v : null);
const cents = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= MAX_PRICE ? v : null);
const id = (v: unknown, fallback: string) => {
  const s = text(v, 24);
  return /^[A-Za-z0-9_-]+$/.test(s) ? s : fallback;
};

/** Id curto para variação, adicional ou parte de combo. */
export const newSaleId = () => Math.random().toString(36).slice(2, 10);

// ── Leitura do banco ──

export function sanitizeMenuSale(raw: unknown): MenuSale | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const options = (Array.isArray(r.options) ? r.options : []).slice(0, MAX_OPTIONS).map((o, i) => {
    const x = (o && typeof o === "object" ? o : {}) as Record<string, unknown>;
    return { id: id(x.id, `o${i}`), label: text(x.label, 40), code: code(x.code), priceCents: cents(x.priceCents) };
  });
  const addons = (Array.isArray(r.addons) ? r.addons : []).slice(0, MAX_ADDONS).map((a, i) => {
    const x = (a && typeof a === "object" ? a : {}) as Record<string, unknown>;
    return { id: id(x.id, `a${i}`), label: text(x.label, 40), priceCents: cents(x.priceCents) };
  });
  return {
    active: r.active !== false,
    sector: text(r.sector, 40) || null,
    options: options.length ? options : [{ id: "o0", label: "", code: null, priceCents: null }],
    addons: addons.filter((a) => a.label),
  };
}

export function sanitizeComboSale(raw: unknown): ComboSale | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const slots = (Array.isArray(r.slots) ? r.slots : []).slice(0, MAX_SLOTS).map((s, i) => {
    const x = (s && typeof s === "object" ? s : {}) as Record<string, unknown>;
    const choices = (Array.isArray(x.choices) ? x.choices : [])
      .slice(0, MAX_SLOT_CHOICES)
      .map((c) => {
        const y = (c && typeof c === "object" ? c : {}) as Record<string, unknown>;
        return { itemId: text(y.itemId, 64), optionId: text(y.optionId, 24) };
      })
      .filter((c) => c.itemId && c.optionId);
    const qty = typeof x.qty === "number" && Number.isInteger(x.qty) && x.qty >= 1 && x.qty <= 20 ? x.qty : 1;
    return { id: id(x.id, `s${i}`), label: text(x.label, 60), qty, choices };
  });
  return { active: r.active !== false, code: code(r.code), priceCents: cents(r.priceCents), slots };
}

// ── Sugestão a partir do texto do cardápio ──

/** Corrige os erros comuns de digitação do preço ("RS 30,00", "R99,99"). */
const normalizeMoneyText = (s: string) => s.replace(/\bR\s*S\s*(?=\d)/gi, "R$ ").replace(/\bR(?=\d)/g, "R$ ");

const MONEY = /R\$\s*(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:,\d{1,2})?)/g;

const tidyLabel = (s: string) =>
  s
    .replace(/\s*\(\s*/g, " (")
    .replace(/\s*\)/g, ")")
    .replace(/^[\s/;,|+-]+|[\s/;,|+-]+$/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40);

/**
 * "Broto(4 pedaços) R$ 49,00 / Grande(8 pedaços) R$79,00" →
 * [{ label: "Broto (4 pedaços)", priceCents: 4900 }, { label: "Grande (8 pedaços)", priceCents: 7900 }].
 * O nome vem entre parênteses logo depois do preço ("R$15,00 (Dose)") ou no texto antes dele.
 */
export function parsePriceText(raw: string): { label: string; priceCents: number }[] {
  const value = normalizeMoneyText(raw ?? "");
  const out: { label: string; priceCents: number }[] = [];
  let cursor = 0;
  for (const m of value.matchAll(MONEY)) {
    const start = m.index ?? 0;
    if (start < cursor) continue;
    const priceCents = parseBRL(m[1]);
    let end = start + m[0].length;
    let label = "";
    const after = /^\s*\(([^)]*)\)/.exec(value.slice(end));
    if (after) {
      label = after[1];
      end += after[0].length;
    } else {
      label = value.slice(cursor, start);
    }
    cursor = end;
    if (priceCents !== null) out.push({ label: tidyLabel(label), priceCents });
  }
  // Um preço só: o rótulo não importa (é o item em si)
  if (out.length === 1) out[0].label = "";
  return out;
}

/** "Adicional de Vodka R$5,00" (nas observações do item) → { label: "Vodka", priceCents: 500 }. */
export function parseAddons(observations: string[] | undefined): { label: string; priceCents: number }[] {
  const out: { label: string; priceCents: number }[] = [];
  for (const line of observations ?? []) {
    const normalized = normalizeMoneyText(line);
    // "Adicional de Vodka R$5,00" ou qualquer observação com preço ("Molho extra R$3")
    const m = /adicional\s+(?:de\s+)?(.+?)\s*:?\s*(R\$\s*[\d.,]+)/i.exec(normalized) ?? /^(.+?)\s*:?\s*(R\$\s*\d[\d.,]*)/.exec(normalized.trim());
    if (!m) continue;
    const price = parseBRL(m[2].replace(/R\$/i, "").replace(/[.,]$/, ""));
    const label = tidyLabel(m[1]);
    if (price !== null && label) out.push({ label: label[0].toUpperCase() + label.slice(1), priceCents: price });
  }
  return out;
}

type MenuItemLike = { value?: string; observation?: string[] };

/** Dados de venda sugeridos pelo cardápio atual (nada é gravado até salvar). */
export function suggestMenuSale(item: MenuItemLike): MenuSale {
  const prices = parsePriceText(item.value ?? "");
  return {
    active: true,
    sector: null,
    options: (prices.length ? prices : [{ label: "", priceCents: null }]).map((p) => ({ id: newSaleId(), label: p.label, code: null, priceCents: p.priceCents })),
    addons: parseAddons(item.observation).map((a) => ({ id: newSaleId(), ...a })),
  };
}

/** "PIZZA BROTO + REFRI ou SUCO + PASSAPORTE" → uma parte para cada "+". */
export function suggestComboSale(combo: { value?: string; description?: string }): ComboSale {
  const parts = (combo.description ?? "")
    .split("+")
    .map((p) => tidyLabel(p.replace(/\s+/g, " ")))
    .filter(Boolean)
    .slice(0, MAX_SLOTS);
  const price = parsePriceText(combo.value ?? "")[0]?.priceCents ?? null;
  return { active: true, code: null, priceCents: price, slots: parts.map((label) => ({ id: newSaleId(), label, qty: 1, choices: [] })) };
}

// ── Conferência (o que falta para lançar) ──

export type SaleStatus = "nao-configurado" | "fora" | "faltando" | "pronto";

/** Código → onde ele está (para achar repetidos entre itens, variações e combos). */
export function codeUsage(entries: { code: number | null; ref: string }[]): Map<number, string[]> {
  const map = new Map<number, string[]>();
  for (const e of entries) if (e.code !== null) map.set(e.code, [...(map.get(e.code) ?? []), e.ref]);
  return map;
}

/**
 * Setor que o item usa: o próprio ou, se não escolheu, o da categoria. Pode ser
 * NO_PRINT ("Não imprimir"). Null = nenhum escolhido (ou não existe mais).
 */
export function itemSector(sale: MenuSale | null, category: string, config: PedidosConfig): string | null {
  return resolveSector(config.sectors, sale?.sector) ?? resolveSector(config.sectors, config.categorySectors[category]);
}

/** O que falta no item para lançar (vazio = pronto). */
export function menuSaleProblems(sale: MenuSale, category: string, config: PedidosConfig, usage: Map<number, string[]>): string[] {
  const problems: string[] = [];
  const name = (o: SaleOption) => (sale.options.length > 1 ? ` (${o.label || "sem nome"})` : "");
  if (sale.sector && !resolveSector(config.sectors, sale.sector)) problems.push(`A impressora (setor) ${sale.sector} não existe mais.`);
  else if (!itemSector(sale, category, config)) problems.push("Falta escolher a impressora.");
  if (sale.options.length > 1 && sale.options.some((o) => !o.label)) problems.push("Dê nome a cada opção (ex.: 350 ml, Broto).");
  for (const o of sale.options) {
    if (o.code === null) problems.push(`Falta o código${name(o)}.`);
    else if ((usage.get(o.code)?.length ?? 0) > 1) problems.push(`Código ${o.code} repetido.`);
    if (o.priceCents === null) problems.push(`Falta o preço${name(o)}.`);
  }
  if (sale.addons.some((a) => a.priceCents === null)) problems.push("Falta o preço de um extra.");
  return problems;
}

export function menuSaleStatus(sale: MenuSale | null, problems: string[]): SaleStatus {
  if (!sale) return "nao-configurado";
  if (!sale.active) return "fora";
  return problems.length ? "faltando" : "pronto";
}

export function comboSaleProblems(sale: ComboSale, usage: Map<number, string[]>, itemExists: (itemId: string, optionId: string) => boolean): string[] {
  const problems: string[] = [];
  if (sale.code === null) problems.push("Falta o código.");
  else if ((usage.get(sale.code)?.length ?? 0) > 1) problems.push(`Código ${sale.code} repetido.`);
  if (sale.priceCents === null) problems.push("Falta o preço.");
  if (!sale.slots.length) problems.push("Falta dizer o que vem no combo.");
  for (const slot of sale.slots) {
    if (!slot.label) problems.push("Uma parte do combo está sem nome.");
    if (slot.choices.some((c) => !itemExists(c.itemId, c.optionId))) problems.push(`${slot.label || "Uma parte"}: um item escolhido não existe mais.`);
  }
  return problems;
}

export const comboSaleStatus = (sale: ComboSale | null, problems: string[]): SaleStatus =>
  !sale ? "nao-configurado" : !sale.active ? "fora" : problems.length ? "faltando" : "pronto";

/** Menor código livre a partir de `from`. */
export function nextFreeCode(used: Iterable<number>, from = 1): number | null {
  const set = new Set(used);
  for (let c = Math.max(1, from); c <= MAX_CODE; c++) if (!set.has(c)) return c;
  return null;
}

/** Nome para a comanda: "Chopp Pilsen (500 ml)". */
export const saleItemName = (itemName: string, option: SaleOption) => (option.label ? `${itemName.trim()} (${option.label})` : itemName.trim());

/** Como o item aparece na hora de lançar: uma linha por variação (código, nome da comanda, preço). */
export function salePreview(itemName: string, sale: MenuSale): { id: string; code: number | null; name: string; priceCents: number | null }[] {
  return sale.options.map((o) => ({ id: o.id, code: o.code, name: saleItemName(itemName, o), priceCents: o.priceCents }));
}

/** Todos os códigos em uso (para sugerir o próximo livre). */
export const usedCodes = (usage: Map<number, string[]>) => [...usage.keys()];
