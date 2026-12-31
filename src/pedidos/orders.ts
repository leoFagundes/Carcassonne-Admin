/**
 * Lançar pedidos (Pedidos, etapa 2): a lógica da tela do garçom e da tela ao
 * vivo, sem banco. Comanda + mesa digitadas, código → item do cardápio de
 * vendas, linhas do pedido, total e a divisão por setor (impressora).
 *
 * Tudo que é lançado guarda uma CÓPIA (nome, preço, setor): mudar o cardápio
 * depois não muda o que já foi lançado.
 */
import {
  codeUsage,
  comboSaleProblems,
  comboSaleStatus,
  itemSector,
  menuSaleProblems,
  menuSaleStatus,
  newSaleId,
  offersHalf,
  saleItemName,
  type ComboSale,
  type MenuSale,
} from "./catalog";
import { byItemOrder, type ItemOrder } from "./itemOrder";
import { NO_PRINT, resolveSector, type PedidosConfig } from "./config";
import { addonLabels, addonOut, addonsCents, listOptions, MAX_ADDON_QTY, MAX_LINE_ADDONS, type Addon, type LaunchAddon } from "./addons";
import { extraProblems, type InternalItem } from "./extras";
import { paperText, type PrintJobItem } from "./printJobs";
import { availableSides, itemSoldOutBySides, type SideDish } from "@/utils/sideDishes";

export const MAX_COMANDA = 99_999;
export const MAX_TABLE = 999;
export const MAX_ORDER_LINES = 60;
export const MAX_QTY = 99;

// ── Comanda e mesa ──

/**
 * "1001,5" / "1018.42" / "1001#5" / "1001" (como no Catedral). Separador repetido
 * ou misturado vale como um só ("1001,,,4", "1002,.5"); sobrando no fim, é só a
 * comanda. Null se não for comanda válida.
 */
export function parseComandaInput(raw: string): { number: number; table: number | null } | null {
  const m = /^(\d{1,5})(?:[\s.,;#]+(\d{1,3})?)?$/.exec(raw.trim());
  if (!m) return null;
  const number = Number(m[1]);
  const table = m[2] === undefined ? null : Number(m[2]);
  if (number < 1 || number > MAX_COMANDA) return null;
  if (table !== null && (table < 1 || table > MAX_TABLE)) return null;
  return { number, table };
}

/** Chave da comanda aberta: o treino ("T1001") nunca esbarra numa comanda de verdade ("1001"). */
export const comandaKey = (number: number, treino: boolean) => `${treino ? "T" : ""}${number}`;

/** Comanda nova exige a mesa; aberta usa a última ou passa a ser a informada. */
export function resolveTable(open: { table: number } | null, typed: number | null): { ok: true; table: number } | { ok: false; error: string } {
  if (typed !== null) return { ok: true, table: typed };
  if (open) return { ok: true, table: open.table };
  return { ok: false, error: "Comanda nova: informe a mesa (ex.: 1001,5)." };
}

/**
 * Comanda já aberta numa mesa e outra mesa digitada ("1002,2" com a 1002 na 1):
 * o Lançar pergunta antes (mudar ou manter). Sem mesa digitada, mesma mesa ou
 * comanda nova: null.
 */
export function tableChoice(open: { table: number } | null, typed: number | null): { from: number; to: number } | null {
  if (!open || typed === null || typed === open.table) return null;
  return { from: open.table, to: typed };
}

// ── Código → o que lançar ──

export { addonLabels, type Addon, type LaunchAddon };
export type LaunchItem = {
  kind: "item";
  code: number;
  refId: string;
  optionId: string;
  name: string;
  priceCents: number;
  sector: string;
  addons: LaunchAddon[];
  /** Acompanhamentos para escolher um (só quando há 2 ou mais; ex.: molho, sabor da borda). */
  sides: string[];
  /** Dos sides, os que estão em falta agora (aparecem desabilitados). */
  sidesOut: string[];
  /** Todos os acompanhamentos do item em falta: o item inteiro fica em falta. */
  soldOut: boolean;
  /** Invisível no cardápio: aparece "Indisponível" (e soldOut fica true). */
  offMenu?: boolean;
  /** Categoria do cardápio (observações rápidas por categoria). Item interno não tem. */
  category?: string;
  /** Pode ser meio a meio (pizza marcada): o nome do item e da opção, para achar o par e montar o nome. */
  half?: { itemName: string; label: string };
};
export type LaunchSlot = { id: string; label: string; qty: number; choices: { itemId: string; optionId: string; name: string; sector: string }[] };
export type LaunchCombo = { kind: "combo"; code: number; refId: string; name: string; priceCents: number; slots: LaunchSlot[]; soldOut?: boolean };
export type LaunchEntry = LaunchItem | LaunchCombo;

type LaunchSourceItem = { id: string; name: string; type: string; subtype?: string; sideDish?: string[]; isVisible?: boolean; sale: MenuSale | null };

/** Acompanhamentos distintos; um só não é escolha (já vem com o item). */
function sideChoices(list: string[] | undefined): string[] {
  const out: string[] = [];
  for (const raw of list ?? []) {
    const s = raw.trim().replace(/\s+/g, " ").slice(0, 40);
    if (s && !out.some((x) => x.toLowerCase() === s.toLowerCase())) out.push(s);
  }
  return out.length > 1 ? out : [];
}

/** Só o que está "Pronto" no cardápio de vendas entra (código, preço e impressora certos). */
export function buildLaunchIndex(
  catalog: { items: LaunchSourceItem[]; combos: { id: string; name: string; sale: ComboSale | null }[] },
  config: PedidosConfig,
  /** Cadastro de acompanhamentos (em falta). Sem ele, nada fica em falta. */
  sideCatalog: SideDish[] = [],
  /** Itens internos (fora do cardápio): entram depois, sem tomar código do cardápio. */
  extras: InternalItem[] = [],
  /** "Acabou hoje" (ids dos itens): ficam em falta no Lançar. */
  soldOutItems: Set<string> = new Set(),
): Map<number, LaunchEntry> {
  const usage = codeUsage([
    ...catalog.items.flatMap((it) => (it.sale?.options ?? []).map((o) => ({ code: o.code, ref: saleItemName(it.name, o) }))),
    ...catalog.combos.map((c) => ({ code: c.sale?.code ?? null, ref: c.name })),
  ]);

  const index = new Map<number, LaunchEntry>();
  // itemId:optionId → o que a parte do combo precisa (só itens prontos)
  const ready = new Map<string, { name: string; sector: string; soldOut: boolean }>();
  const exists = new Set<string>();

  for (const item of catalog.items) {
    const sale = item.sale;
    if (!sale) continue;
    for (const o of sale.options) exists.add(`${item.id}:${o.id}`);
    const problems = menuSaleProblems(sale, item.type, config, usage);
    const sector = itemSector(sale, item.type, config);
    if (menuSaleStatus(sale, problems) !== "pronto" || !sector) continue;
    const addons = sale.addons.flatMap((a): LaunchAddon[] => {
      if (a.priceCents === null) return [];
      const base = { id: a.id, label: a.label, priceCents: a.priceCents };
      const choices = listOptions(config.addonLists, a.listId);
      if (!choices.length) return [base];
      const inStock = availableSides(choices, sideCatalog);
      const choicesOut = choices.filter((x) => !inStock.includes(x));
      return [{ ...base, choices, ...(choicesOut.length ? { choicesOut } : {}) }];
    });
    const sides = sideChoices(item.sideDish);
    const open = availableSides(sides, sideCatalog);
    const sidesOut = sides.filter((x) => !open.includes(x));
    const offMenu = item.isVisible === false;
    const soldOut = offMenu || soldOutItems.has(item.id) || itemSoldOutBySides(item.sideDish, sideCatalog);
    for (const o of sale.options) {
      if (o.code === null || o.priceCents === null) continue;
      const name = saleItemName(item.name, o);
      ready.set(`${item.id}:${o.id}`, { name, sector, soldOut });
      const half = o.half && offersHalf(item.name) ? { half: { itemName: item.name.trim(), label: o.label } } : {};
      index.set(o.code, { kind: "item", code: o.code, refId: item.id, optionId: o.id, name, priceCents: o.priceCents, sector, addons, sides, sidesOut, soldOut, ...(offMenu ? { offMenu } : {}), category: item.type, ...half });
    }
  }

  for (const combo of catalog.combos) {
    const sale = combo.sale;
    if (!sale || sale.code === null || sale.priceCents === null) continue;
    const problems = comboSaleProblems(sale, usage, (itemId, optionId) => exists.has(`${itemId}:${optionId}`));
    if (comboSaleStatus(sale, problems) !== "pronto") continue;
    const slots: LaunchSlot[] = sale.slots.map((s) => ({
      id: s.id,
      label: s.label,
      qty: s.qty,
      choices: s.choices.flatMap((c) => {
        const r = ready.get(`${c.itemId}:${c.optionId}`);
        return r ? [{ itemId: c.itemId, optionId: c.optionId, name: r.name, sector: r.sector }] : [];
      }),
    }));
    // Parte que tinha escolhas e ficou sem nenhuma pronta: o combo não dá para lançar
    if (slots.some((s, i) => sale.slots[i].choices.length > 0 && s.choices.length === 0)) continue;
    // Item em falta sai das escolhas; parte que ficou sem nenhuma: o combo fica em falta
    const inStock = slots.map((s) => ({ ...s, choices: s.choices.filter((c) => !ready.get(`${c.itemId}:${c.optionId}`)?.soldOut) }));
    const comboOut = inStock.some((s, i) => slots[i].choices.length > 0 && s.choices.length === 0);
    index.set(sale.code, { kind: "combo", code: sale.code, refId: combo.id, name: combo.name, priceCents: sale.priceCents, slots: comboOut ? slots : inStock, ...(comboOut ? { soldOut: true } : {}) });
  }

  for (const x of extras) {
    if (!x.active || x.code === null || x.priceCents === null || index.has(x.code)) continue;
    if (extraProblems(x, extras, config, usage).length) continue;
    const sector = resolveSector(config.sectors, x.sector) as string;
    index.set(x.code, { kind: "item", code: x.code, refId: EXTRA_PREFIX + x.id, optionId: "", name: x.name, priceCents: x.priceCents, sector, addons: [], sides: sideChoices(x.choices), sidesOut: [], soldOut: false });
  }
  return index;
}

/** refId dos itens internos ("extra:<id>"). */
export const EXTRA_PREFIX = "extra:";
/** Categoria dos itens internos ("Outros") na tela do garçom (sempre no fim). */
export const INTERNAL_CATEGORY = "Outros";

/** A parte do combo tem mais de uma opção: o garçom precisa escolher. */
export const slotNeedsPick = (slot: LaunchSlot) => slot.choices.length > 1;

// ── Linhas do pedido ──

export type OrderPart =
  | { slotId: string; label: string; qty: number; itemId: string; optionId: string; name: string; sector: string }
  | { slotId: string; label: string; qty: number; itemId: null; optionId: null; name: string; sector: null };

export type OrderLine = {
  key: string;
  kind: "item" | "combo";
  refId: string;
  optionId: string | null;
  code: number;
  name: string;
  qty: number;
  unitCents: number;
  addons: Addon[];
  /** Detalhe escrito para os extras marcados (ex.: qual molho). Só existe com extra. */
  addonNote?: string;
  /** Acompanhamento escolhido (null = não tem ou falta escolher). */
  side: string | null;
  notes: string;
  /** Setor do item (combo: null, cada parte tem o seu). Observação: ALL_SECTORS = todos. */
  sector: string | null;
  parts: OrderPart[];
  /** "avulso": digitado na hora (nome e preço); "obs": observação que só vai para o papel. */
  tag?: LineTag;
  /** Pizza meio a meio: a outra metade (o item da linha é a primeira). */
  half?: HalfRef;
  /** Pedida como meio a meio ("½"), mas a outra metade ainda não foi escolhida: não envia até escolher uma, ou "Inteira". */
  needsHalf?: true;
};

/** A outra metade da pizza e os nomes inteiros dos dois sabores (para as estatísticas). */
export type HalfRef = { refId: string; optionId: string; code: number; names: [string, string] };

export type LineTag = "avulso" | "obs";
export const MAX_ADDON_NOTE = 60;

/** Setor da observação que vai para todos os setores do pedido. */
export const ALL_SECTORS = "*";
export const MAX_AVULSO_CENTS = 10_000_00;

const freeLine = (tag: LineTag, name: string, qty: number, unitCents: number, sector: string): OrderLine => ({
  key: newSaleId(),
  kind: "item",
  refId: tag,
  optionId: null,
  code: 0,
  name: name.trim().replace(/\s+/g, " ").slice(0, 120),
  qty,
  unitCents,
  addons: [],
  side: null,
  notes: "",
  sector,
  parts: [],
  tag,
});

/** Item avulso: o garçom digita nome, preço e quantidade (fica marcado "avulso"). */
export const avulsoLine = (x: { name: string; priceCents: number; qty: number; sector: string }) =>
  freeLine("avulso", x.name, Math.min(Math.max(1, Math.round(x.qty)), MAX_QTY), Math.min(Math.max(0, Math.round(x.priceCents)), MAX_AVULSO_CENTS), x.sector);

/** Observação como item: sai no papel do setor ("OBS: …"), fora da conta. */
export const obsLine = (text: string, sector: string) => freeLine("obs", text, 1, 0, sector);

/** Linha nova (qty 1). `picks`: parte do combo → índice da escolha; `side`: acompanhamento. */
export function lineFromEntry(entry: LaunchEntry, picks: Record<string, number> = {}, side: string | null = null): OrderLine {
  const chosen = entry.kind === "item" && side && entry.sides.includes(side) ? side : null;
  const base = { key: newSaleId(), refId: entry.refId, code: entry.code, name: entry.name, qty: 1, unitCents: entry.priceCents, addons: [], side: chosen, notes: "" };
  if (entry.kind === "item") return { ...base, kind: "item", optionId: entry.optionId, sector: entry.sector, parts: [] };
  const parts: OrderPart[] = entry.slots.map((s) => {
    const choice = s.choices[Math.min(Math.max(0, picks[s.id] ?? 0), s.choices.length - 1)];
    return choice
      ? { slotId: s.id, label: s.label, qty: s.qty, itemId: choice.itemId, optionId: choice.optionId, name: choice.name, sector: choice.sector }
      : { slotId: s.id, label: s.label, qty: s.qty, itemId: null, optionId: null, name: s.label, sector: null };
  });
  return { ...base, kind: "combo", optionId: null, sector: null, parts };
}

/** Lança um item (`qty` de uma vez): o mesmo item (mesmo acompanhamento, sem observação nem extra) soma na quantidade. */
export function addEntry(lines: OrderLine[], entry: LaunchEntry, picks?: Record<string, number>, side: string | null = null, qty = 1): OrderLine[] {
  const n = Math.min(Math.max(1, Math.round(qty) || 1), MAX_QTY);
  const line = { ...lineFromEntry(entry, picks, side), qty: n };
  if (entry.kind === "item") {
    const same = lines.findIndex((l) => l.kind === "item" && !l.tag && !l.half && !l.needsHalf && l.code === entry.code && l.side === line.side && !l.notes && !l.addons.length && !l.addonNote && l.qty < MAX_QTY);
    if (same >= 0) return lines.map((l, i) => (i === same ? { ...l, qty: Math.min(MAX_QTY, l.qty + n) } : l));
  }
  return [...lines, line];
}

/** O que impede a linha de ser enviada (null = pronta). */
export function lineProblem(line: OrderLine, index: Map<number, LaunchEntry>): string | null {
  const entry = index.get(line.code);
  if (entry?.kind === "item" && entry.offMenu) return "Indisponível no cardápio.";
  if (entry?.soldOut) return "Em falta agora.";
  if (entry?.kind === "item" && line.side && entry.sidesOut.includes(line.side)) return `${line.side} em falta: escolha outro.`;
  if (line.needsHalf && !line.half) return "Falta a outra metade.";
  if (entry?.kind === "item" && entry.sides.length > 0 && !line.side) return "Escolha o acompanhamento.";
  const out = entry?.kind === "item" ? addonOut(line.addons, entry.addons) : null;
  if (out) return `${out} em falta: troque o extra.`;
  if (line.half) {
    const other = index.get(line.half.code);
    if (other?.kind !== "item" || other.refId !== line.half.refId || other.optionId !== line.half.optionId || !other.half) return "Outra metade saiu do cardápio: escolha outra.";
    if (other.soldOut) return "Outra metade em falta: escolha outra.";
  }
  return null;
}

/** Por que não dá para lançar agora ("indisponível" = invisível no cardápio). */
export const unavailableWord = (e: LaunchEntry) => (e.kind === "item" && e.offMenu ? "indisponível" : "em falta");

export const lineTotalCents = (l: OrderLine) => l.qty * (l.unitCents + addonsCents(l.addons));
export const orderTotalCents = (lines: OrderLine[]) => lines.reduce((s, l) => s + lineTotalCents(l), 0);
export const itemCount = (lines: OrderLine[]) => lines.reduce((s, l) => s + (l.tag === "obs" ? 0 : l.qty), 0);

/** O que sai em cada impressora, na ordem dos setores. Combo sai repartido pelas partes. */
export function splitBySector(lines: OrderLine[], sectorOrder: string[]): { sector: string; items: PrintJobItem[] }[] {
  const groups = new Map<string, PrintJobItem[]>();
  const push = (sector: string, item: PrintJobItem) => groups.set(sector, [...(groups.get(sector) ?? []), item]);
  const withNotes = (qty: number, name: string, notes: string[]): PrintJobItem => {
    const text = notes.filter(Boolean).join(" · ");
    // "½" vira "1/2" já aqui: o programa de impressão instalado não conhece o símbolo
    return text ? { qty, name: paperText(name), notes: text } : { qty, name: paperText(name) };
  };

  for (const l of lines) {
    if (l.tag === "obs") continue;
    if (l.kind === "item") {
      if (!l.sector || l.sector === NO_PRINT) continue;
      push(l.sector, withNotes(l.qty, l.name, [l.side ?? "", ...addonLabels(l), l.notes]));
      continue;
    }
    // "Combo Happy" já diz que é combo; "Happy" vira "Combo Happy"
    const comboNote = /^combo\b/i.test(l.name) ? l.name : `Combo ${l.name}`;
    for (const p of l.parts) if (p.sector && p.sector !== NO_PRINT) push(p.sector, withNotes(l.qty * p.qty, p.name, [comboNote, l.notes]));
  }
  // Observações no começo do papel; "todos": cada setor do pedido (ou todos, se só tem observação)
  const obs = lines.filter((l) => l.tag === "obs" && l.sector && l.sector !== NO_PRINT);
  for (const o of obs.reverse()) {
    const targets = o.sector === ALL_SECTORS ? (groups.size ? [...groups.keys()] : sectorOrder) : [o.sector as string];
    for (const sector of targets) groups.set(sector, [{ qty: 1, name: `OBS: ${o.name}`, obs: true }, ...(groups.get(sector) ?? [])]);
  }
  const rank = (s: string) => {
    const i = sectorOrder.findIndex((x) => x.toLowerCase() === s.toLowerCase());
    return i < 0 ? sectorOrder.length : i;
  };
  return [...groups.entries()].sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0])).map(([sector, items]) => ({ sector, items }));
}

/** O que fica sem papel ("Não imprimir"), somado por nome: ["3x Coca", "1x Água"]. */
export function unprintedItems(lines: OrderLine[]): string[] {
  const qty = new Map<string, number>();
  const add = (name: string, n: number) => qty.set(name, (qty.get(name) ?? 0) + n);
  for (const l of lines) {
    if (l.kind === "item") {
      if (l.sector === NO_PRINT && l.tag !== "obs") add(l.name, l.qty);
      continue;
    }
    for (const p of l.parts) if (p.sector === NO_PRINT) add(p.name, l.qty * p.qty);
  }
  return [...qty.entries()].map(([name, n]) => `${n}x ${name}`);
}

// ── Leitura do banco ──

export type Comanda = {
  id: string;
  key: string;
  number: number;
  treino: boolean;
  status: "aberta" | "fechada";
  table: number;
  firstTable: number;
  openedAt: number | null;
  openedByName: string;
  lastOrderAt: number | null;
  lastWaiterName: string;
  totalCents: number;
  itemCount: number;
  orderCount: number;
  /** Fechada: quando, por quem e a conta (null se fechou sem conta, no treino). */
  closedAt: number | null;
  closedByName: string;
  contaId: string | null;
  /** Nome do cliente (opcional, Regras → Nome do cliente); "" = sem nome. */
  customerName: string;
  /** Aniversariante: a entrada desta comanda sai sozinha (regra, como o desconto por consumo). */
  aniversariante: boolean;
};

/** Nome do cliente na comanda: no máximo 40 letras. */
export const MAX_CUSTOMER_NAME = 40;

/** Nome digitado, limpo (espaços a mais tirados, cortado em 40). Não é texto: "". */
export const cleanCustomerName = (v: unknown) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, MAX_CUSTOMER_NAME).trim() : "");

export type ComandaOrder = {
  id: string;
  comandaId: string;
  number: number;
  table: number;
  treino: boolean;
  createdAt: number | null;
  createdBy: string;
  waiterName: string;
  totalCents: number;
  items: OrderLine[];
  printJobIds: string[];
  /** Unidades canceladas de cada linha (pela chave), com motivo e quem: o envio em si não muda. */
  canceled: Record<string, LineEvent[]>;
  /** Unidades transferidas de cada linha para outra comanda. */
  moved: Record<string, LineEvent[]>;
  /** Envio que nasceu de uma transferência (não imprime): de qual comanda veio. */
  transfer: { fromNumber: number; fromOrderId: string } | null;
};

/** Saída de unidades de uma linha: cancelamento (com motivo) ou transferência (com destino). */
export type LineEvent = { qty: number; byName: string; at: number; reason?: string; toNumber?: number; toOrderId?: string };
export const MAX_LINE_EVENTS = 20;

const str = (v: unknown, max = 120) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const int = (v: unknown, min: number, max: number) => (typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null);
const ms = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (v && typeof v === "object" && typeof (v as { toMillis?: unknown }).toMillis === "function") return (v as { toMillis: () => number }).toMillis();
  return null;
};
const obj = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});

export function sanitizeComanda(id: string, raw: unknown): Comanda {
  const r = obj(raw);
  const table = int(r.table, 1, MAX_TABLE) ?? 0;
  return {
    id,
    key: str(r.key, 12),
    number: int(r.number, 1, MAX_COMANDA) ?? 0,
    treino: r.treino === true,
    status: r.status === "fechada" ? "fechada" : "aberta",
    table,
    firstTable: int(r.firstTable, 1, MAX_TABLE) ?? table,
    openedAt: ms(r.openedAt),
    openedByName: str(r.openedByName, 60),
    lastOrderAt: ms(r.lastOrderAt),
    lastWaiterName: str(r.lastWaiterName, 60),
    totalCents: int(r.totalCents, 0, Number.MAX_SAFE_INTEGER) ?? 0,
    itemCount: int(r.itemCount, 0, Number.MAX_SAFE_INTEGER) ?? 0,
    orderCount: int(r.orderCount, 0, Number.MAX_SAFE_INTEGER) ?? 0,
    closedAt: ms(r.closedAt),
    closedByName: str(r.closedByName, 60),
    contaId: str(r.contaId, 40) || null,
    customerName: cleanCustomerName(r.customerName),
    aniversariante: r.aniversariante === true,
  };
}

function sanitizeLine(raw: unknown): OrderLine {
  const r = obj(raw);
  const addons = (Array.isArray(r.addons) ? r.addons : []).slice(0, MAX_LINE_ADDONS).map((a): Addon => {
    const x = obj(a);
    const qty = int(x.qty, 2, MAX_ADDON_QTY);
    const choice = str(x.choice, 40);
    return { id: str(x.id, 24), label: str(x.label, 40), priceCents: int(x.priceCents, 0, 100_000_00) ?? 0, ...(qty !== null ? { qty } : {}), ...(choice ? { choice } : {}) };
  });
  const parts = (Array.isArray(r.parts) ? r.parts : []).slice(0, 8).map((p): OrderPart => {
    const x = obj(p);
    const base = { slotId: str(x.slotId, 24), label: str(x.label, 60), qty: int(x.qty, 1, 20) ?? 1, name: str(x.name) || "Item" };
    const itemId = str(x.itemId, 64);
    return itemId ? { ...base, itemId, optionId: str(x.optionId, 24), sector: str(x.sector, 40) } : { ...base, itemId: null, optionId: null, sector: null };
  });
  return {
    key: str(r.key, 24),
    kind: r.kind === "combo" ? "combo" : "item",
    refId: str(r.refId, 64),
    optionId: str(r.optionId, 24) || null,
    code: int(r.code, 1, 99_999) ?? 0,
    name: str(r.name) || "Item",
    qty: int(r.qty, 1, MAX_QTY) ?? 1,
    unitCents: int(r.unitCents, 0, 100_000_00) ?? 0,
    addons,
    ...(addons.length && str(r.addonNote, MAX_ADDON_NOTE) ? { addonNote: str(r.addonNote, MAX_ADDON_NOTE) } : {}),
    side: str(r.side, 40) || null,
    notes: str(r.notes),
    sector: str(r.sector, 40) || null,
    parts,
    ...(r.tag === "avulso" || r.tag === "obs" ? { tag: r.tag } : {}),
    ...sanitizeHalf(r.half),
    ...(r.needsHalf === true && !sanitizeHalf(r.half).half ? { needsHalf: true as const } : {}),
  };
}

function sanitizeHalf(raw: unknown): { half?: HalfRef } {
  const x = obj(raw);
  const refId = str(x.refId, 64);
  const code = int(x.code, 1, 99_999);
  const names = Array.isArray(x.names) ? x.names.map((n) => str(n)) : [];
  if (!refId || code === null || names.length !== 2 || !names[0] || !names[1]) return {};
  return { half: { refId, optionId: str(x.optionId, 24), code, names: [names[0], names[1]] } };
}

export function sanitizeComandaOrder(id: string, raw: unknown): ComandaOrder {
  const r = obj(raw);
  return {
    id,
    comandaId: str(r.comandaId, 64),
    number: int(r.number, 1, MAX_COMANDA) ?? 0,
    table: int(r.table, 1, MAX_TABLE) ?? 0,
    treino: r.treino === true,
    createdAt: ms(r.createdAt),
    createdBy: str(r.createdBy, 128),
    waiterName: str(r.waiterName, 60),
    totalCents: int(r.totalCents, 0, Number.MAX_SAFE_INTEGER) ?? 0,
    items: (Array.isArray(r.items) ? r.items : []).slice(0, MAX_ORDER_LINES).map(sanitizeLine),
    printJobIds: (Array.isArray(r.printJobIds) ? r.printJobIds : []).map((x) => str(x, 64)).filter(Boolean).slice(0, 20),
    canceled: sanitizeEvents(r.canceled),
    moved: sanitizeEvents(r.moved),
    transfer: sanitizeTransfer(r.transfer),
  };
}

function sanitizeEvents(raw: unknown): Record<string, LineEvent[]> {
  const out: Record<string, LineEvent[]> = {};
  for (const [key, list] of Object.entries(obj(raw))) {
    if (!Array.isArray(list)) continue;
    const events = list.slice(0, MAX_LINE_EVENTS).flatMap((e): LineEvent[] => {
      const x = obj(e);
      const qty = int(x.qty, 1, MAX_QTY);
      if (qty === null) return [];
      const reason = str(x.reason, 80);
      const toNumber = int(x.toNumber, 1, MAX_COMANDA);
      const toOrderId = str(x.toOrderId, 64);
      return [{ qty, byName: str(x.byName, 60), at: ms(x.at) ?? 0, ...(reason ? { reason } : {}), ...(toNumber !== null ? { toNumber } : {}), ...(toOrderId ? { toOrderId } : {}) }];
    });
    if (events.length) out[str(key, 24)] = events;
  }
  return out;
}

function sanitizeTransfer(raw: unknown): ComandaOrder["transfer"] {
  const x = obj(raw);
  const fromNumber = int(x.fromNumber, 1, MAX_COMANDA);
  const fromOrderId = str(x.fromOrderId, 64);
  return fromNumber !== null && fromOrderId ? { fromNumber, fromOrderId } : null;
}

const sumQty = (list: LineEvent[] | undefined) => (list ?? []).reduce((s, e) => s + e.qty, 0);

/** Quantas unidades da linha ainda valem (fora as canceladas e as transferidas). */
export const liveQty = (o: Partial<Pick<ComandaOrder, "canceled" | "moved">>, l: OrderLine) => Math.max(0, l.qty - sumQty(o.canceled?.[l.key]) - sumQty(o.moved?.[l.key]));

/** As linhas do envio com a quantidade que ainda vale (as zeradas saem). Observação fica. */
export function liveLines(o: Pick<ComandaOrder, "items"> & Partial<Pick<ComandaOrder, "canceled" | "moved">>): OrderLine[] {
  return o.items.flatMap((l) => {
    if (l.tag === "obs") return [l];
    const qty = liveQty(o, l);
    return qty > 0 ? [{ ...l, qty }] : [];
  });
}

// ── Cardápio para tocar (categorias → itens) ──

export type LaunchGroup = { itemId: string; name: string; subtype: string; options: LaunchItem[] };
export type LaunchMenu = { categories: { name: string; groups: LaunchGroup[] }[]; combos: LaunchCombo[] };

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "pt-BR");
const allOff = (g: LaunchGroup) => g.options.every((o) => o.offMenu);

/** Os itens prontos agrupados por categoria (ordem do cardápio) e subcategoria, com as variações juntas. */
export function buildLaunchMenu(
  catalog: { items: LaunchSourceItem[]; combos: { id: string; name: string }[] },
  index: Map<number, LaunchEntry>,
  categories: { name: string; order: number; subtypes: { name: string; order: number }[] }[],
  /** Posição dos itens na categoria (Cardápio de vendas). */
  itemOrder: ItemOrder = {},
): LaunchMenu {
  const entries = [...index.values()];
  const catOrder = (name: string) => categories.find((c) => c.name === name)?.order ?? 999;
  const subOrder = (cat: string, sub: string) => categories.find((c) => c.name === cat)?.subtypes.find((s) => s.name === sub)?.order ?? 999;
  const map = new Map<string, LaunchGroup[]>();
  for (const item of catalog.items) {
    const options = entries.filter((e): e is LaunchItem => e.kind === "item" && e.refId === item.id);
    if (!options.length) continue;
    const order = item.sale?.options.map((o) => o.id) ?? [];
    options.sort((a, b) => order.indexOf(a.optionId) - order.indexOf(b.optionId));
    const groups = map.get(item.type) ?? [];
    groups.push({ itemId: item.id, name: item.name.trim(), subtype: (item.subtype ?? "").trim(), options });
    map.set(item.type, groups);
  }
  const internal = entries
    .filter((e): e is LaunchItem => e.kind === "item" && e.refId.startsWith(EXTRA_PREFIX))
    .map((e): LaunchGroup => ({ itemId: e.refId, name: e.name, subtype: "", options: [e] }))
    .sort(byName);
  const result = [...map.entries()]
    .sort((a, b) => catOrder(a[0]) - catOrder(b[0]) || a[0].localeCompare(b[0], "pt-BR"))
    // Invisível no cardápio sempre no fim da categoria
    .map(([name, groups]) => {
      const custom = byItemOrder<LaunchGroup>(itemOrder[name], (g) => g.itemId, (a, b) => subOrder(name, a.subtype) - subOrder(name, b.subtype) || byName(a, b));
      return { name, groups: groups.sort((a, b) => Number(allOff(a)) - Number(allOff(b)) || custom(a, b)) };
    });
  if (internal.length) result.push({ name: INTERNAL_CATEGORY, groups: internal });
  const combos = entries.filter((e): e is LaunchCombo => e.kind === "combo").sort(byName);
  return { categories: result, combos };
}

export const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Só números na busca: pode ser um código. */
export const isCodeTerm = (term: string) => /^\d+$/.test(term.trim());

/** O número digitado é o código, ou o começo dele. */
export const matchesCode = (code: number, term: string) => isCodeTerm(term) && String(code).startsWith(term.trim());

/**
 * O texto tem tudo o que foi digitado, sem acento e em qualquer ordem ("coca 310"
 * acha "Coca-Cola (310 ml)"). Só números: um número do texto que começa assim
 * ("310" acha "310 ml", mas "10" não), a partir de 2 algarismos.
 */
export function matchesText(text: string, term: string): boolean {
  const t = fold(term.trim());
  const name = fold(text);
  if (isCodeTerm(t)) return t.length > 1 && new RegExp(`(^|\\D)${t}`).test(name);
  // "310ml" acha "310 ml"
  const tight = name.replace(/\s+/g, "");
  return t.split(/\s+/).every((w) => name.includes(w) || (/^\d/.test(w) && tight.includes(w)));
}

/** Busca de itens: o começo do código ou o nome. */
export function matchesSearch(name: string, code: number, term: string): boolean {
  return !term.trim() || matchesCode(code, term) || matchesText(name, term);
}
