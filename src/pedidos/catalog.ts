/**
 * Cardápio de vendas: o que cada item e combo do cardápio precisa para ser
 * lançado num pedido (código, preço em número, setor de impressão).
 *
 * Fica num campo SEPARADO do item ("sale"), que só a página Pedidos grava.
 * O cardápio que o cliente vê (nome, descrição, preço em texto) não muda, e
 * item sem "sale" continua funcionando como sempre: a troca é aos poucos.
 */
import { formatBRL, parseBRL } from "@/rental/money";
import { resolveSector, type CodeRange, type PedidosConfig } from "./config";

/**
 * Uma forma de vender o item: "350 ml", "Broto", "Dose"… (vazio = preço único).
 * `half`: pode ser meio a meio (só em pizza; divide com a mesma opção de outra pizza marcada).
 */
export type SaleOption = { id: string; label: string; code: number | null; priceCents: number | null; half?: true };
/** Adicional cobrado à parte ("Vodka" + R$ 5,00). `listId`: a lista de opções dele (ex.: Molhos). */
export type SaleAddon = { id: string; label: string; priceCents: number | null; listId?: string };

export type MenuSale = {
  /** Aparece para lançar nos pedidos. */
  active: boolean;
  /** Setor próprio; null = o setor da categoria. */
  sector: string | null;
  options: SaleOption[];
  addons: SaleAddon[];
  /** Saiu dos pedidos porque a faixa de outra categoria pegou o código dele:
   * volta sozinho quando ganhar código de novo. (Só existe com active false.) */
  offByRange?: true;
};

/** Põe ou tira dos pedidos à mão: a marca da faixa some (decisão de alguém). */
export function withActive(sale: MenuSale, active: boolean): MenuSale {
  const { offByRange: _drop, ...rest } = sale;
  void _drop;
  return { ...rest, active };
}

/** Põe (ou tira) vários de uma vez nos pedidos: devolve só quem muda. */
export function bulkActive(list: { id: string; sale: MenuSale | null }[], active: boolean): Record<string, MenuSale> {
  const out: Record<string, MenuSale> = {};
  for (const { id, sale } of list) if (sale && sale.active !== active) out[id] = withActive(sale, active);
  return out;
}

/** Volta para os pedidos se quem tirou foi a faixa (não alguém, à mão). */
function backFromRange(sale: MenuSale): MenuSale {
  if (!sale.offByRange) return sale;
  const { offByRange: _drop, ...rest } = sale;
  void _drop;
  return { ...rest, active: true };
}

/**
 * Parte do combo: um entre os itens listados ou o Passaporte (`entrada`: a entrada
 * da comanda, que não é item do cardápio). Sem `entrada` gravado (combos de antes
 * dessa escolha), parte sem itens é o Passaporte. Ver isPassport.
 */
export type ComboSlot = { id: string; label: string; qty: number; choices: { itemId: string; optionId: string }[]; entrada?: boolean };

/** A parte é o Passaporte (a entrada da comanda). */
export const isPassport = (slot: Pick<ComboSlot, "choices" | "entrada">) => slot.entrada ?? slot.choices.length === 0;

export type ComboSale = {
  active: boolean;
  code: number | null;
  priceCents: number | null;
  slots: ComboSlot[];
  /** Junta sozinho no fechamento quando a conta tem os itens (sem marcar: só montando na mão). */
  auto?: true;
  /** Saiu dos pedidos porque a faixa de códigos de uma categoria pegou o código dele. (Só com active false.) */
  offByRange?: true;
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
    return { id: id(x.id, `o${i}`), label: text(x.label, 40), code: code(x.code), priceCents: cents(x.priceCents), ...(x.half === true ? { half: true as const } : {}) };
  });
  const addons = (Array.isArray(r.addons) ? r.addons : []).slice(0, MAX_ADDONS).map((a, i) => {
    const x = (a && typeof a === "object" ? a : {}) as Record<string, unknown>;
    const listId = text(x.listId, 24);
    return { id: id(x.id, `a${i}`), label: text(x.label, 40), priceCents: cents(x.priceCents), ...(listId ? { listId } : {}) };
  });
  const sale: MenuSale = {
    active: r.active !== false,
    sector: text(r.sector, 40) || null,
    options: options.length ? options : [{ id: "o0", label: "", code: null, priceCents: null }],
    addons: addons.filter((a) => a.label),
  };
  if (r.active === false && r.offByRange === true) sale.offByRange = true;
  return sale;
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
    const entrada = typeof x.entrada === "boolean" ? { entrada: x.entrada } : {};
    return { id: id(x.id, `s${i}`), label: text(x.label, 60), qty, choices: x.entrada === true ? [] : choices, ...entrada };
  });
  const active = r.active !== false;
  return {
    active,
    code: code(r.code),
    priceCents: cents(r.priceCents),
    slots,
    ...(r.auto === true ? { auto: true as const } : {}),
    ...(!active && r.offByRange === true ? { offByRange: true as const } : {}),
  };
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

// ── Extras editados no formulário do cardápio ──

const addonKey = (label: string) => text(label, 40).toLowerCase();

/** Tira as linhas em branco (sem nome e sem preço) e arruma os espaços. */
export function cleanAddons(list: SaleAddon[]): SaleAddon[] {
  return list.map((a) => ({ ...a, label: text(a.label, 40) })).filter((a) => a.label || a.priceCents !== null);
}

/** O que impede salvar os extras (null = tudo certo). */
export function addonsProblem(list: SaleAddon[]): string | null {
  const seen = new Set<string>();
  for (const a of cleanAddons(list)) {
    if (!a.label) return `Falta o nome de um extra (${formatBRL(a.priceCents ?? 0)}).`;
    if (a.priceCents === null) return `Falta o preço do extra ${a.label}.`;
    if (seen.has(addonKey(a.label))) return `O extra ${a.label} está repetido.`;
    seen.add(addonKey(a.label));
  }
  return null;
}

/** Observações com preço ("Molho extra R$ 3") viram extras; as outras ficam como observação. */
export function addonsFromObservations(observations: string[], addons: SaleAddon[]): { observations: string[]; addons: SaleAddon[]; moved: number } {
  const out = [...addons];
  const keep: string[] = [];
  let moved = 0;
  for (const line of observations) {
    const found = parseAddons([line])[0];
    if (!found) {
      keep.push(line);
      continue;
    }
    moved++;
    if (!out.some((a) => addonKey(a.label) === addonKey(found.label)) && out.length < MAX_ADDONS) out.push({ id: newSaleId(), ...found });
  }
  return { observations: keep, addons: out, moved };
}

/** Extras que o cliente vê no cardápio (os com preço). */
export function shownAddons(sale: unknown): { label: string; priceCents: number }[] {
  return (sanitizeMenuSale(sale)?.addons ?? []).flatMap((a) => (a.priceCents === null ? [] : [{ label: a.label, priceCents: a.priceCents }]));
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

/** "PIZZA BROTO + REFRI ou SUCO + PASSAPORTE" → uma parte para cada "+" (a do Passaporte já marcada). */
export function suggestComboSale(combo: { value?: string; description?: string }): ComboSale {
  const parts = (combo.description ?? "")
    .split("+")
    .map((p) => tidyLabel(p.replace(/\s+/g, " ")))
    .filter(Boolean)
    .slice(0, MAX_SLOTS);
  const price = parsePriceText(combo.value ?? "")[0]?.priceCents ?? null;
  return { active: true, code: null, priceCents: price, slots: parts.map((label) => ({ id: newSaleId(), label, qty: 1, choices: [], entrada: /passaporte|entrada/i.test(label) })) };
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
    if (!slot.choices.length && !isPassport(slot)) problems.push(`${slot.label || "Uma parte"}: falta escolher os itens ou o Passaporte.`);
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

const foldText = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** A escolha "Meio a meio" aparece só em item com "pizza" no nome. */
export const offersHalf = (itemName: string) => foldText(itemName).includes("pizza");

// ── Nomes das opções em massa ("Broto (4 pedaços)" → "Broto" em todos os itens) ──

/** Cada nome de opção em uso (sem o vazio), do mais usado para o menos. */
export function optionLabelCounts(items: { sale: MenuSale | null }[]): { label: string; count: number }[] {
  const map = new Map<string, number>();
  for (const it of items) for (const o of it.sale?.options ?? []) {
    const label = o.label.trim();
    if (label) map.set(label, (map.get(label) ?? 0) + 1);
  }
  return [...map.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "pt-BR"));
}

/** Sugestão: o nome sem o que está entre parênteses ("Broto (4 pedaços)" → "Broto"). */
export function shortOptionLabel(label: string): string {
  const short = label.replace(/\s*\([^)]*\)\s*/g, " ").replace(/\s+/g, " ").trim();
  return short || label.trim();
}

/** Troca os nomes das opções (nome atual → novo) em todos os itens; devolve só os itens que mudaram. */
export function renameOptionLabels(items: { id: string; sale: MenuSale | null }[], renames: Record<string, string>): Record<string, MenuSale> {
  const out: Record<string, MenuSale> = {};
  for (const { id, sale } of items) {
    if (!sale) continue;
    let changed = false;
    const options = sale.options.map((o) => {
      const next = renames[o.label.trim()]?.trim().replace(/\s+/g, " ").slice(0, 40);
      if (!next || next === o.label) return o;
      changed = true;
      return { ...o, label: next };
    });
    if (changed) out[id] = { ...sale, options };
  }
  return out;
}

/** Nome para a comanda: "Chopp Pilsen (500 ml)". */
export const saleItemName = (itemName: string, option: SaleOption) => (option.label ? `${itemName.trim()} (${option.label})` : itemName.trim());

/** Como o item aparece na hora de lançar: uma linha por variação (código, nome da comanda, preço). */
export function salePreview(itemName: string, sale: MenuSale): { id: string; code: number | null; name: string; priceCents: number | null }[] {
  return sale.options.map((o) => ({ id: o.id, code: o.code, name: saleItemName(itemName, o), priceCents: o.priceCents }));
}

/** Todos os códigos em uso (para sugerir o próximo livre). */
export const usedCodes = (usage: Map<number, string[]>) => [...usage.keys()];

/** Quantas variações (códigos) a seção precisa. */
export function optionCount(items: { sale: MenuSale | null }[]): number {
  return items.reduce((n, it) => n + (it.sale?.options.length ?? 0), 0);
}

/** Outra seção cuja faixa cruza esta ("Bebidas (15 a 40)"), ou null. */
export function rangeConflict(ranges: Record<string, CodeRange>, category: string, start: number, end: number): string | null {
  for (const [cat, r] of Object.entries(ranges)) if (cat !== category && start <= r.end && end >= r.start) return `${cat} (${r.start} a ${r.end})`;
  return null;
}

/**
 * Item que entrou numa seção com faixa: variação sem código (ou com código fora
 * da faixa) pega o próximo livre da faixa, em ordem. `used`: códigos já em uso
 * (fora este item). Faixa cheia: fica sem código (`missing` conta quantos).
 */
export function fillFromRange(sale: MenuSale, range: CodeRange, used: Set<number>): { sale: MenuSale; given: number[]; missing: number } {
  const taken = new Set(used);
  const inRange = (c: number | null): c is number => c !== null && c >= range.start && c <= range.end;
  for (const o of sale.options) if (inRange(o.code)) taken.add(o.code);
  const given: number[] = [];
  let missing = 0;
  let next = range.start;
  const options = sale.options.map((o) => {
    if (inRange(o.code)) return o;
    while (next <= range.end && taken.has(next)) next++;
    if (next > range.end) {
      missing++;
      return { ...o, code: null };
    }
    taken.add(next);
    given.push(next);
    return { ...o, code: next };
  });
  const filled = { ...sale, options };
  return { sale: missing ? filled : backFromRange(filled), given, missing };
}

export type RangeResult = { items: Record<string, MenuSale>; combos: Record<string, ComboSale>; cleared: string[] };

/**
 * Numera uma seção do cardápio a partir de `start`, na ordem da lista (cada
 * variação um código: start, start+1...). A faixa toda (start a end) fica
 * reservada: item de outra seção ou combo com código nela fica sem código e
 * indisponível (`cleared` traz os nomes, para avisar). Devolve só o que mudou.
 */
export function numberRange(
  items: { id: string; sale: MenuSale | null }[],
  start: number,
  end: number,
  others: { id: string; name: string; sale: MenuSale | null }[],
  combos: { id: string; name: string; sale: ComboSale | null }[],
): RangeResult {
  const out: RangeResult = { items: {}, combos: {}, cleared: [] };
  const first = Math.max(1, Math.round(start));
  const inRange = (code: number) => code >= first && code <= end;
  let next = first;
  for (const it of items) {
    if (!it.sale) continue;
    let changed = false;
    const options = it.sale.options.map((o) => {
      const code = Math.min(next++, MAX_CODE);
      if (code !== o.code) changed = true;
      return { ...o, code };
    });
    if (changed || it.sale.offByRange) out.items[it.id] = backFromRange({ ...it.sale, options });
  }
  for (const it of others) {
    if (!it.sale?.options.some((o) => o.code !== null && inRange(o.code))) continue;
    // Já estava fora à mão: continua fora, sem a marca (não volta sozinho)
    const wasOn = it.sale.active || it.sale.offByRange;
    out.items[it.id] = {
      ...it.sale,
      active: false,
      ...(wasOn ? { offByRange: true as const } : {}),
      options: it.sale.options.map((o) => (o.code !== null && inRange(o.code) ? { ...o, code: null } : o)),
    };
    out.cleared.push(it.name);
  }
  for (const c of combos) {
    if (c.sale?.code == null || !inRange(c.sale.code)) continue;
    const wasOn = c.sale.active || c.sale.offByRange;
    out.combos[c.id] = { ...c.sale, code: null, active: false, ...(wasOn ? { offByRange: true as const } : {}) };
    out.cleared.push(c.name);
  }
  return out;
}
