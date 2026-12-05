import type { RentalExtension, RentalGameType, RentalSettingsType } from "@/types";
import { gamePricing, type GamePricing } from "./discounts";
import { formatBRL } from "./money";

/**
 * Mais tempo de aluguel: o cliente escolhe ficar 1, 2, 3… períodos com o jogo
 * (1 período = o prazo do jogo, ex.: 7 dias). Cada período a mais custa uma
 * porcentagem do preço do jogo (com a promoção que valer) ou um valor fixo.
 * O admin liga em Regras e pode desligar jogo a jogo.
 */

export const MIN_MAX_PERIODS = 2;
export const MAX_MAX_PERIODS = 4;
export const MAX_EXTRA_PERCENT = 200;
/** R$ 1.000,00 por período a mais, em centavos. */
export const MAX_EXTRA_AMOUNT = 100_000;

export const DEFAULT_EXTENSION: RentalExtension = { enabled: false, maxPeriods: 3, kind: "percent", value: 50 };

const int = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? Math.round(value) : null;

/** Configuração salva (ou digitada), limpa; ausente ou inválida → padrão desligado. */
export function sanitizeExtension(raw: unknown): RentalExtension {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_EXTENSION };
  const e = raw as Partial<RentalExtension>;
  const kind = e.kind === "amount" ? "amount" : "percent";
  const max = int(e.maxPeriods);
  const value = int(e.value);
  const limit = kind === "percent" ? MAX_EXTRA_PERCENT : MAX_EXTRA_AMOUNT;
  return {
    enabled: e.enabled === true,
    maxPeriods: max === null ? DEFAULT_EXTENSION.maxPeriods : Math.min(MAX_MAX_PERIODS, Math.max(MIN_MAX_PERIODS, max)),
    kind,
    value: value === null ? (kind === "percent" ? DEFAULT_EXTENSION.value : 0) : Math.min(limit, Math.max(0, value)),
  };
}

type Settings = Pick<RentalSettingsType, "extension" | "promotion"> | null | undefined;
type GamePick = Pick<RentalGameType, "price" | "discount" | "rentalDays" | "allowExtension"> & Partial<TestPick>;

type TestPick = Pick<RentalGameType, "testOnly" | "testRules">;

/**
 * Regras de mais tempo que valem para o jogo: as próprias do jogo de teste
 * (quando ele tem) ou as gerais (Regras → Mais tempo de aluguel).
 */
export function extensionFor(game: Partial<TestPick>, settings: Settings): RentalExtension {
  if (game.testOnly === true && game.testRules?.extension) return sanitizeExtension(game.testRules.extension);
  return sanitizeExtension(settings?.extension);
}

/** Quantos períodos este jogo aceita (1 = só o prazo normal). */
export function maxPeriodsFor(game: Pick<RentalGameType, "allowExtension"> & Partial<TestPick>, settings: Settings): number {
  const ext = extensionFor(game, settings);
  // Regras próprias do jogo de teste valem sozinhas (sem o "permitir" do cadastro)
  const own = game.testOnly === true && !!game.testRules?.extension;
  return ext.enabled && (own || game.allowExtension !== false) ? ext.maxPeriods : 1;
}

/** Períodos pedidos: inteiro de 1 até o máximo do jogo; ausente = 1; inválido = null. */
export function periodsOf(raw: unknown, max: number): number | null {
  if (raw === undefined || raw === null) return 1;
  return typeof raw === "number" && Number.isInteger(raw) && raw >= 1 && raw <= max ? raw : null;
}

/** Quanto custa cada período a mais, para um preço por período. */
export function extraPeriodPrice(periodPrice: number, ext: Pick<RentalExtension, "kind" | "value">): number {
  return ext.kind === "percent" ? Math.round((periodPrice * ext.value) / 100) : ext.value;
}

export type PeriodPricing = GamePricing & {
  periods: number;
  /** Dias com o jogo (prazo do jogo × períodos). */
  days: number;
  /** Quanto os períodos a mais somaram ao preço (0 no período normal). */
  extra: number;
};

/** Preço e prazo de ficar `periods` períodos com o jogo hoje (promoção vale para o aluguel todo). */
export function periodPricing(game: GamePick, settings: Settings, today: string, periods = 1): PeriodPricing {
  const base = gamePricing(game, settings, today);
  const ext = extensionFor(game, settings);
  const n = Math.max(1, Math.floor(periods)) - 1;
  const extra = n * extraPeriodPrice(base.price, ext);
  const listExtra = base.listPrice !== undefined ? n * extraPeriodPrice(base.listPrice, ext) : 0;
  return {
    ...base,
    price: base.price + extra,
    ...(base.listPrice !== undefined ? { listPrice: base.listPrice + listExtra } : {}),
    periods: n + 1,
    days: game.rentalDays * (n + 1),
    extra,
  };
}

/** O jogo "esticado" para o período escolhido (a disponibilidade usa o prazo do jogo). */
export const stretched = <T extends { rentalDays: number }>(game: T, periods: number): T =>
  periods > 1 ? { ...game, rentalDays: game.rentalDays * periods } : game;

/** "7 dias" → "1 semana", "14 dias" → "2 semanas", "10 dias" → "10 dias". */
export function periodLabel(days: number): string {
  if (days >= 7 && days % 7 === 0) return days === 7 ? "1 semana" : `${days / 7} semanas`;
  return days === 1 ? "1 dia" : `${days} dias`;
}

/** Texto do preço de cada período a mais (para o admin e o cliente). */
export function extraRuleText(ext: Pick<RentalExtension, "kind" | "value">): string {
  if (ext.kind === "amount") return ext.value === 0 ? "sem custo a mais" : `+${formatBRL(ext.value)} por período a mais`;
  return ext.value === 0 ? "sem custo a mais" : `+${ext.value}% do preço por período a mais`;
}
