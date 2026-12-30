/**
 * Regras do fechamento da conta (Pedidos → Regras; documento
 * pedidosConfig/fechamento): entrada por dia da semana, taxa de serviço,
 * desconto na entrada por consumo e combos que se montam sozinhos.
 * Dinheiro em centavos; porcentagens em pontos-base (10% = 1000), como no Caixa.
 */
import { businessDate } from "@/caixa/dates";
import { weekdayOf } from "@/rental/dates";
import { MAX_DISCOUNT_TEMPLATES, sanitizeDiscountTemplate, type DiscountTemplate } from "./discountTemplates";
import { workdayTurnHour } from "./turnHour";
import { DEFAULT_PRINT_QUEUE_HOURS, printQueueHoursOf } from "./printJobs";

export const CLOSING_RULES_DOC = "fechamento";
export const MAX_AUTO_COMBOS = 20;
const MAX_SLOTS = 6;
const MAX_CODES = 80;
const MAX_CENTS = 100_000_00;

export type AutoComboSlot = {
  id: string;
  label: string;
  /** Códigos do cardápio de vendas que servem nesta parte. */
  codes: number[];
  /**
   * Os mesmos itens por referência ("itemId:optionId"): vale mesmo depois de
   * renumerar o cardápio. Linha da conta com referência é comparada por ela.
   */
  refs?: string[];
  /** A parte é a entrada da comanda (ex.: Passaporte do CarcaPromo). */
  entrada: boolean;
};
export type AutoCombo = { id: string; name: string; priceCents: number; active: boolean; slots: AutoComboSlot[] };

export type ConsumoMode = "valor" | "percentual";
/** A cada `everyCents` de consumo, uma entrada ganha `amount` (centavos ou pontos-base) de desconto. */
export type ConsumoRule = { enabled: boolean; everyCents: number; mode: ConsumoMode; amount: number };

export type ClosingRules = {
  entrada: { enabled: boolean; label: string; /** dom..sáb, centavos */ byWeekday: number[] };
  service: { bps: number; onEntrada: boolean };
  /**
   * Desconto na entrada por consumo. `enabled` liga tudo; com `byWeekday`, vale a
   * regra de cada dia (`days`, dom..sáb), senão a mesma regra todo dia.
   */
  consumo: ConsumoRule & { byWeekday: boolean; days: ConsumoRule[] };
  combos: AutoCombo[];
  /** Setor (impressora) que imprime a conta; vazio = o primeiro setor. */
  billSector: string;
  /** "Imprimir ao fechar" já vem marcado no fechamento (padrão: desligado). */
  printOnClose: boolean;
  /** Modelos de desconto (ex.: Funcionário 20% em Bebidas), aplicados com um toque no fechamento. */
  discounts: DiscountTemplate[];
  /** Cancelar item no Ao vivo imprime um aviso "CANCELAR" no setor do item (padrão: desligado). */
  cancelNotice: boolean;
  /** Ao vivo destaca a comanda aberta sem pedido novo há `minutes` (padrão: desligado). */
  idleAlert: { enabled: boolean; minutes: number };
  /** Fechamento só com o tipo (Dinheiro, Crédito, Débito, Pix); a forma é separada no Caixa (padrão: desligado). */
  payByKind: boolean;
  /** Lançar: observações de um toque. `categories` vazio = vale para todos os itens. */
  quickNotes: QuickNote[];
  /** Lançar: vibrar o celular ao pôr item e ao enviar (padrão: ligado; o iPhone ignora). */
  vibrate: boolean;
  /** Lançar: favoritos de cada conta (estrela e categoria Favoritos). Padrão: ligado. */
  favorites: boolean;
  /** Lançar (mesa): um papel por comanda (padrão) ou um papel por setor para a mesa inteira (programa 0.5.3). */
  tablePaper: TablePaper;
  /** Ao vivo → Preparo: tela dos pedidos para o bar/cozinha (tablet). Cor amarela e vermelha pelo tempo. Padrão: desligada. */
  preparo: { enabled: boolean; warnMinutes: number; lateMinutes: number; totals: boolean; fontSize: PrepFont; sound: PrepSound };
  /** Ao vivo: som quando chega pedido novo numa comanda (padrão: sem som). Cada computador pode silenciar o seu. */
  liveSound: PrepSound;
  /** Ao vivo: botão Mapa (a planta do pub com a situação de cada mesa). Padrão: desligado. */
  liveMap: boolean;
  /** Lançar e Ao vivo: nome do cliente na comanda, opcional (ex.: 1001 · João). Padrão: desligado. */
  customerName: boolean;
  /** Lançar e Ao vivo: "Entregar comandas" (mesa e números; abrem antes do primeiro pedido, já com a entrada). Padrão: desligado. */
  handOut: boolean;
  /** Fechar conta: forma "Descontar do repique" (consumo de alguém da equipe do Caixa, sai do repique no fim do mês). Padrão: desligado. */
  staffCharge: boolean;
  /** Impressão: por quantas horas o pedido sem impressora ainda sai sozinho (null = sem limite). Programa 0.6.0. Padrão: 6. */
  printQueueHours: number | null;
};

export type QuickNote = { text: string; categories: string[] };
export type TablePaper = "comanda" | "mesa";
export const MAX_QUICK_NOTES = 30;
export const MAX_QUICK_NOTE_LEN = 30;
const MAX_NOTE_CATEGORIES = 40;

/** Tela de preparo: tamanho da letra (zoom da tela). */
export type PrepFont = "pequena" | "normal" | "grande" | "maior";
export const PREP_FONTS: { id: PrepFont; label: string; zoom: number }[] = [
  { id: "pequena", label: "Pequena", zoom: 0.88 },
  { id: "normal", label: "Normal", zoom: 1 },
  { id: "grande", label: "Grande", zoom: 1.15 },
  { id: "maior", label: "Maior", zoom: 1.32 },
];
/** Som quando chega pedido novo (tela de preparo e Ao vivo). */
export type PrepSound = "nenhum" | "sino" | "bipe" | "suave" | "campainha" | "carrilhao" | "marimba" | "gota" | "moeda" | "alerta";
export const PREP_SOUNDS: { id: PrepSound; label: string }[] = [
  { id: "nenhum", label: "Sem som" },
  { id: "sino", label: "Sino" },
  { id: "bipe", label: "Bipe" },
  { id: "suave", label: "Suave" },
  { id: "campainha", label: "Campainha de balcão" },
  { id: "carrilhao", label: "Carrilhão" },
  { id: "marimba", label: "Marimba" },
  { id: "gota", label: "Gota" },
  { id: "moeda", label: "Moeda" },
  { id: "alerta", label: "Alerta forte" },
];
const soundOf = (v: unknown): PrepSound => PREP_SOUNDS.find((f) => f.id === v)?.id ?? "nenhum";
/** Nome do som para mostrar ("Carrilhão"). */
export const soundLabel = (id: PrepSound) => PREP_SOUNDS.find((s) => s.id === id)?.label ?? id;

/** Tela de preparo: minutos para o amarelo e o vermelho. */
export const PREP_MINUTES = { min: 5, max: 240, warn: 30, late: 60 } as const;
export const IDLE_MINUTES = { min: 15, max: 720, default: 120 } as const;

export const DEFAULT_CLOSING_RULES: ClosingRules = {
  entrada: { enabled: true, label: "Entrada", byWeekday: [2500, 2500, 2500, 2000, 2500, 2500, 2500] },
  service: { bps: 1000, onEntrada: false },
  consumo: {
    enabled: false,
    everyCents: 10000,
    mode: "valor",
    amount: 1000,
    byWeekday: false,
    days: Array.from({ length: 7 }, () => ({ enabled: true, everyCents: 10000, mode: "valor" as const, amount: 1000 })),
  },
  combos: [],
  billSector: "",
  printOnClose: false,
  discounts: [],
  cancelNotice: false,
  idleAlert: { enabled: false, minutes: IDLE_MINUTES.default },
  payByKind: false,
  quickNotes: ["sem gelo", "sem cebola", "para viagem", "sem açúcar"].map((text) => ({ text, categories: [] })),
  vibrate: true,
  favorites: true,
  tablePaper: "comanda",
  preparo: { enabled: false, warnMinutes: PREP_MINUTES.warn, lateMinutes: PREP_MINUTES.late, totals: false, fontSize: "normal", sound: "nenhum" },
  liveSound: "nenhum",
  liveMap: false,
  customerName: false,
  handOut: false,
  staffCharge: false,
  printQueueHours: DEFAULT_PRINT_QUEUE_HOURS,
};

const obj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");
const int = (v: unknown, min: number, max: number) => (typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null);

function sanitizePreparo(raw: unknown): ClosingRules["preparo"] {
  const p = obj(raw);
  const warn = int(p?.warnMinutes, PREP_MINUTES.min, PREP_MINUTES.max);
  const late = int(p?.lateMinutes, PREP_MINUTES.min, PREP_MINUTES.max);
  const ok = warn !== null && late !== null && late > warn;
  const fontSize = PREP_FONTS.find((f) => f.id === p?.fontSize)?.id ?? "normal";
  const sound = soundOf(p?.sound);
  return { enabled: p?.enabled === true, warnMinutes: ok ? warn : PREP_MINUTES.warn, lateMinutes: ok ? late : PREP_MINUTES.late, totals: p?.totals === true, fontSize, sound };
}

function sanitizeConsumoRule(raw: unknown, fallback: ConsumoRule): ConsumoRule | null {
  const c = obj(raw);
  if (!c) return null;
  const mode: ConsumoMode = c.mode === "percentual" ? "percentual" : "valor";
  const amount = int(c.amount, 0, mode === "percentual" ? 10000 : MAX_CENTS);
  return {
    enabled: typeof c.enabled === "boolean" ? c.enabled : fallback.enabled,
    everyCents: int(c.everyCents, 100, MAX_CENTS) ?? fallback.everyCents,
    mode: amount === null ? fallback.mode : mode,
    amount: amount ?? fallback.amount,
  };
}

function sanitizeSlot(raw: unknown): AutoComboSlot | null {
  const r = obj(raw);
  if (!r) return null;
  const codes: number[] = [];
  for (const c of Array.isArray(r.codes) ? r.codes : []) {
    const n = int(c, 1, 99_999);
    if (n !== null && !codes.includes(n)) codes.push(n);
  }
  const refs: string[] = [];
  for (const x of Array.isArray(r.refs) ? r.refs : []) {
    const s = typeof x === "string" ? x.trim().slice(0, 90) : "";
    if (s && !refs.includes(s)) refs.push(s);
  }
  const entrada = r.entrada === true;
  if (!entrada && !codes.length && !refs.length) return null;
  return {
    id: str(r.id, 24) || "parte",
    label: str(r.label, 40) || (entrada ? "Entrada" : "Parte"),
    codes: entrada ? [] : codes.slice(0, MAX_CODES),
    ...(!entrada && refs.length ? { refs: refs.slice(0, MAX_CODES) } : {}),
    entrada,
  };
}

/**
 * A linha da conta serve nesta parte do combo? Com referência dos dois lados,
 * vale a referência (o código pode ter mudado depois do lançamento); senão, o código.
 * Pizza meio a meio: os dois sabores precisam caber.
 */
export function slotFits(slot: AutoComboSlot, line: { code: number; ref?: string; half?: { code: number; ref: string } }): boolean {
  const fits = (code: number, ref?: string) => (ref && slot.refs?.length ? slot.refs.includes(ref) : slot.codes.includes(code));
  return fits(line.code, line.ref) && (!line.half || fits(line.half.code, line.half.ref));
}

export function sanitizeCombo(raw: unknown): AutoCombo | null {
  const r = obj(raw);
  if (!r) return null;
  const name = str(r.name, 60);
  const priceCents = int(r.priceCents, 0, MAX_CENTS);
  const slots = (Array.isArray(r.slots) ? r.slots : []).slice(0, MAX_SLOTS).map(sanitizeSlot);
  if (!name || priceCents === null || !slots.length || slots.some((s) => s === null)) return null;
  return { id: str(r.id, 24) || name, name, priceCents, active: r.active !== false, slots: slots as AutoComboSlot[] };
}

function sanitizeQuickNotes(raw: unknown): QuickNote[] {
  if (!Array.isArray(raw)) return DEFAULT_CLOSING_RULES.quickNotes.map((n) => ({ ...n, categories: [...n.categories] }));
  const seen = new Set<string>();
  const out: QuickNote[] = [];
  for (const r of raw) {
    const n = obj(r);
    const text = str(n?.text, MAX_QUICK_NOTE_LEN);
    if (!text || seen.has(text.toLowerCase())) continue;
    seen.add(text.toLowerCase());
    const cats = Array.isArray(n?.categories) ? n.categories : [];
    const categories = [...new Set(cats.map((c) => str(c, 60)).filter(Boolean))].slice(0, MAX_NOTE_CATEGORIES);
    out.push({ text, categories });
    if (out.length === MAX_QUICK_NOTES) break;
  }
  return out;
}

/** Observações de um toque para um item dessa categoria (null = avulso/combo: só as de todos). */
export function quickNotesFor(notes: QuickNote[], category: string | null): string[] {
  const out: string[] = [];
  for (const n of notes) if ((!n.categories.length || (category !== null && n.categories.includes(category))) && !out.includes(n.text)) out.push(n.text);
  return out;
}

export function sanitizeClosingRules(raw: unknown): ClosingRules {
  const r = obj(raw) ?? {};
  const d = DEFAULT_CLOSING_RULES;
  const e = obj(r.entrada);
  const week = Array.isArray(e?.byWeekday) && e.byWeekday.length === 7 && e.byWeekday.every((v) => int(v, 0, MAX_CENTS) !== null) ? (e.byWeekday as number[]) : d.entrada.byWeekday;
  const s = obj(r.service);
  const c = obj(r.consumo);
  const geral = sanitizeConsumoRule(c ?? {}, { ...d.consumo, enabled: false }) as ConsumoRule;
  const geralDia = { ...geral, enabled: true };
  const rawDays = Array.isArray(c?.days) && c.days.length === 7 ? (c.days as unknown[]) : null;
  return {
    entrada: {
      enabled: typeof e?.enabled === "boolean" ? e.enabled : d.entrada.enabled,
      label: str(e?.label, 30) || d.entrada.label,
      byWeekday: [...week],
    },
    service: { bps: int(s?.bps, 0, 3000) ?? d.service.bps, onEntrada: s?.onEntrada === true },
    consumo: {
      ...geral,
      enabled: c?.enabled === true,
      byWeekday: c?.byWeekday === true,
      days: Array.from({ length: 7 }, (_, i) => (rawDays ? sanitizeConsumoRule(rawDays[i], geralDia) : null) ?? { ...geralDia }),
    },
    combos: (Array.isArray(r.combos) ? r.combos : [])
      .slice(0, MAX_AUTO_COMBOS)
      .map(sanitizeCombo)
      .filter((x): x is AutoCombo => x !== null),
    billSector: str(r.billSector, 40),
    printOnClose: r.printOnClose === true,
    discounts: (Array.isArray(r.discounts) ? r.discounts : [])
      .slice(0, MAX_DISCOUNT_TEMPLATES)
      .map(sanitizeDiscountTemplate)
      .filter((x): x is DiscountTemplate => x !== null),
    cancelNotice: r.cancelNotice === true,
    payByKind: r.payByKind === true,
    idleAlert: { enabled: obj(r.idleAlert)?.enabled === true, minutes: int(obj(r.idleAlert)?.minutes, IDLE_MINUTES.min, IDLE_MINUTES.max) ?? IDLE_MINUTES.default },
    quickNotes: sanitizeQuickNotes(r.quickNotes),
    vibrate: r.vibrate !== false,
    favorites: r.favorites !== false,
    preparo: sanitizePreparo(r.preparo),
    liveSound: soundOf(r.liveSound),
    liveMap: r.liveMap === true,
    customerName: r.customerName === true,
    handOut: r.handOut === true,
    staffCharge: r.staffCharge === true,
    tablePaper: r.tablePaper === "mesa" ? "mesa" : "comanda",
    printQueueHours: printQueueHoursOf(r),
  };
}

/** Quando começa (ms) o dia de trabalho "AAAA-MM-DD": na virada do Caixa (padrão 6h), em Brasília (UTC−3, sem horário de verão). */
export const workdayStartMs = (date: string) => Date.parse(`${date}T${String(workdayTurnHour()).padStart(2, "0")}:00:00-03:00`);

/** Dia da semana (0 = domingo) do dia de trabalho em Brasília. */
export const workdayOf = (ms: number) => weekdayOf(businessDate(new Date(ms), workdayTurnHour()));

/** Preço da entrada de uma comanda aberta nessa hora (0 = sem entrada). */
export function entradaPriceFor(rules: ClosingRules, openedAt: number): number {
  if (!rules.entrada.enabled) return 0;
  return rules.entrada.byWeekday[workdayOf(openedAt)] ?? 0;
}

/** Regra de desconto por consumo que vale para uma conta aberta nessa hora. */
export function consumoRuleFor(rules: ClosingRules, openedAt: number): ConsumoRule {
  const { enabled, everyCents, mode, amount, byWeekday, days } = rules.consumo;
  if (!enabled) return { enabled: false, everyCents, mode, amount };
  if (!byWeekday) return { enabled, everyCents, mode, amount };
  const day = days[workdayOf(openedAt)];
  return day ? { ...day } : { enabled: false, everyCents, mode, amount };
}
