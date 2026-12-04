import type {
  RentalCustomQuickFilter,
  RentalCustomQuickKind,
  RentalQuickFilter,
  RentalQuickRule,
} from "@/types";
import type { GameAvailability } from "./availability";

// Ordem do catálogo do aluguel e os atalhos de filtro do celular.

/**
 * "default": a ordem do pub — mais pedidos primeiro (quando o admin deixa
 * ligado; o cliente não vê isso) ou alfabética. O catálogo usa sempre a
 * padrão; nome e preço ficam para outras listas.
 */
export type RentalSort = "default" | "name" | "price_asc" | "price_desc";

/** Vezes alugado (só conta depois da devolução); inválido = 0. */
export const timesRented = (game: { timesRented?: number }) =>
  typeof game.timesRented === "number" &&
  Number.isFinite(game.timesRented) &&
  game.timesRented > 0
    ? Math.floor(game.timesRented)
    : 0;

interface Sortable {
  id: string;
  name: string;
  timesRented?: number;
}

/**
 * Ordena o catálogo. Mantém a ordem de relevância da busca quando há texto
 * buscado (quem digita quer o jogo certo). Desempate sempre pelo nome.
 */
export function sortRentalGames<T extends Sortable>(
  games: T[],
  sort: RentalSort,
  priceOf: (game: T) => number,
  options: { searching: boolean; popularityOn: boolean },
): T[] {
  if (options.searching) return games;
  const byName = (a: T, b: T) => a.name.localeCompare(b.name, "pt-BR");
  const list = [...games];
  switch (sort) {
    case "price_asc":
      return list.sort((a, b) => priceOf(a) - priceOf(b) || byName(a, b));
    case "price_desc":
      return list.sort((a, b) => priceOf(b) - priceOf(a) || byName(a, b));
    case "default":
      if (options.popularityOn)
        return list.sort(
          (a, b) => timesRented(b) - timesRented(a) || byName(a, b),
        );
      return list.sort(byName);
    default:
      return list.sort(byName);
  }
}

// ── Atalhos de filtro (faixa que rola de lado, no celular) ──

export type QuickFilter = RentalQuickFilter;

export const QUICK_FILTERS: {
  id: QuickFilter;
  label: string;
  hint: string;
  icon: QuickIconKey;
}[] = [
  {
    id: "available",
    label: "Disponível agora",
    hint: "Jogos que dá para retirar hoje",
    icon: "check",
  },
  {
    id: "promo",
    label: "Em promoção",
    hint: "Jogos com desconto (só aparece quando há promoção)",
    icon: "percent",
  },
  {
    id: "two",
    label: "Para 2",
    hint: "Jogos que dão para jogar em dupla",
    icon: "heart",
  },
  {
    id: "group",
    label: "Para 5 ou mais",
    hint: "Jogos para grupos de 5 pessoas ou mais",
    icon: "users",
  },
  {
    id: "quick",
    label: "Até 30 min",
    hint: "Partidas rápidas, de até 30 minutos",
    icon: "zap",
  },
  {
    id: "light",
    label: "Leves",
    hint: "Dificuldade Muito Leve ou Leve",
    icon: "leaf",
  },
];

/** Ícones que o pub pode pôr num atalho (o desenho fica em rental/quickIcons). */
export const QUICK_ICON_KEYS = [
  "sparkles",
  "crown",
  "star",
  "heart",
  "flame",
  "users",
  "user",
  "handshake",
  "baby",
  "party",
  "brain",
  "puzzle",
  "swords",
  "dices",
  "ghost",
  "trophy",
  "clock",
  "hourglass",
  "zap",
  "leaf",
  "moon",
  "coffee",
  "gift",
  "tag",
  "percent",
  "check",
] as const;
export type QuickIconKey = (typeof QUICK_ICON_KEYS)[number];
const isIconKey = (key: unknown): key is QuickIconKey =>
  typeof key === "string" &&
  (QUICK_ICON_KEYS as readonly string[]).includes(key);

type RuleInput = "list" | "number" | "none";

/** Condições que um atalho criado pode ter, na ordem em que aparecem no admin. */
export const QUICK_RULE_KINDS: {
  kind: RentalCustomQuickKind;
  label: string;
  hint: string;
  input: RuleInput;
  /** Número: unidade mostrada ao lado do campo, limites e valor inicial. */
  unit?: string;
  limits?: [number, number];
  initial?: number;
}[] = [
  {
    kind: "type",
    label: "Categoria",
    hint: "De uma destas categorias",
    input: "list",
  },
  {
    kind: "players",
    label: "Joga com",
    hint: "Dá para jogar com exatamente esse número de pessoas",
    input: "number",
    unit: "pessoas",
    limits: [1, 30],
    initial: 4,
  },
  {
    kind: "groupMin",
    label: "Grupo grande",
    hint: "Aceita esse número de pessoas ou mais",
    input: "number",
    unit: "pessoas ou mais",
    limits: [2, 30],
    initial: 6,
  },
  {
    kind: "maxTime",
    label: "Partida curta",
    hint: "Partidas de até tantos minutos",
    input: "number",
    unit: "min no máximo",
    limits: [5, 600],
    initial: 30,
  },
  {
    kind: "minTime",
    label: "Partida longa",
    hint: "Partidas de tantos minutos ou mais",
    input: "number",
    unit: "min ou mais",
    limits: [5, 600],
    initial: 90,
  },
  {
    kind: "difficulty",
    label: "Dificuldade",
    hint: "De uma destas dificuldades",
    input: "list",
  },
  {
    kind: "maxPrice",
    label: "Preço",
    hint: "Aluguel de até tantos reais (já com a promoção)",
    input: "number",
    unit: "reais no máximo",
    limits: [1, 10_000],
    initial: 30,
  },
  {
    kind: "new",
    label: "Novidade",
    hint: "Cadastrado no aluguel nos últimos dias",
    input: "number",
    unit: "dias",
    limits: [1, 365],
    initial: 30,
  },
  {
    kind: "available",
    label: "Disponível agora",
    hint: "Só os que dá para retirar hoje",
    input: "none",
  },
  {
    kind: "promo",
    label: "Em promoção",
    hint: "Só os que estão com desconto",
    input: "none",
  },
  {
    kind: "games",
    label: "Jogos escolhidos",
    hint: "Só os jogos que você escolher (ex.: Escolhas da casa)",
    input: "list",
  },
  {
    kind: "exactPlayers",
    label: "Apenas com",
    hint: "Jogos exclusivos para esse número exato de pessoas",
    input: "number",
    unit: "pessoas",
    limits: [1, 30],
    initial: 2,
  },
];
const RULE_INFO = new Map(QUICK_RULE_KINDS.map((info) => [info.kind, info]));
export const quickRuleInfo = (kind: RentalCustomQuickKind) =>
  RULE_INFO.get(kind)!;

export const MAX_CUSTOM_QUICK = 12;
export const MAX_QUICK_RULES = 6;
export const MAX_QUICK_LABEL = 28;
const MAX_LIST = { type: 30, difficulty: 10, games: 60 } as const;

/** Cabe no botão: corta numa palavra inteira, com reticências. */
export function fitQuickLabel(text: string): string {
  const clean = text.trim().replace(/\s+/g, " ");
  if (clean.length <= MAX_QUICK_LABEL) return clean;
  const cut = clean.slice(0, MAX_QUICK_LABEL - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > 8 ? cut.slice(0, space) : cut).replace(/[\s,.;:-]+$/, "")}…`;
}

const minutes = (value: number) =>
  value >= 60 && value % 60 === 0 ? `${value / 60}h` : `${value} min`;

/** Resumo curto de uma condição (nome sugerido e descrição no admin). */
export function quickRuleLabel(rule: RentalQuickRule): string {
  const n = rule.value ?? 0;
  const list = rule.values ?? [];
  switch (rule.kind) {
    case "type":
    case "difficulty":
      return list.length <= 2
        ? list.join(" ou ")
        : `${list.slice(0, 2).join(", ")} +${list.length - 2}`;
    case "games":
      return list.length === 1
        ? "1 jogo escolhido"
        : `${list.length} jogos escolhidos`;
    case "players":
      return `Para ${n}`;
    case "groupMin":
      return `Para ${n} ou mais`;
    case "maxTime":
      return `Até ${minutes(n)}`;
    case "minTime":
      return `${minutes(n)} ou mais`;
    case "exactPlayers":
      return `Apenas para ${n}`;
    case "maxPrice":
      return `Até R$ ${n}`;
    case "new":
      return "Novidades";
    case "available":
      return "Disponível agora";
    case "promo":
      return "Em promoção";
  }
}

/** Nome sugerido para um atalho: a primeira condição (ou as duas primeiras). */
export function suggestQuickLabel(rules: RentalQuickRule[]): string {
  const parts = rules
    .filter((rule) => rule.kind !== "games")
    .map(quickRuleLabel)
    .filter(Boolean);
  if (!parts.length) return rules.length ? "Escolhas da casa" : "";
  return fitQuickLabel(parts.slice(0, 2).join(" · "));
}

/** Uma condição vinda do banco ou do formulário: só se bem formada. */
export function sanitizeQuickRule(raw: unknown): RentalQuickRule | null {
  if (!raw || typeof raw !== "object") return null;
  const { kind, value, values } = raw as Record<string, unknown>;
  const info = RULE_INFO.get(kind as RentalCustomQuickKind);
  if (!info) return null;
  if (info.input === "none") return { kind: info.kind };
  if (info.input === "number") {
    const n = typeof value === "number" ? value : Number(value);
    const [min, max] = info.limits!;
    if (!Number.isFinite(n) || n < min || n > max) return null;
    return { kind: info.kind, value: Math.round(n) };
  }
  const list = (Array.isArray(values) ? values : [])
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim().slice(0, 80))
    .filter(Boolean);
  const clean = [...new Set(list)].slice(
    0,
    MAX_LIST[info.kind as keyof typeof MAX_LIST],
  );
  return clean.length ? { kind: info.kind, values: clean } : null;
}

/** Condições de um atalho: bem formadas, uma de cada tipo, até 6. */
export function sanitizeQuickRules(raw: unknown): RentalQuickRule[] {
  if (!Array.isArray(raw)) return [];
  const out: RentalQuickRule[] = [];
  for (const item of raw) {
    const rule = sanitizeQuickRule(item);
    if (!rule || out.some((other) => other.kind === rule.kind)) continue;
    out.push(rule);
    if (out.length >= MAX_QUICK_RULES) break;
  }
  return out;
}

/** Atalhos criados que vieram do banco: só os bem formados (até 12). */
export function sanitizeCustomQuick(raw: unknown): RentalCustomQuickFilter[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: RentalCustomQuickFilter[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const data = item as Record<string, unknown>;
    const { id, label, icon } = data;
    if (
      typeof id !== "string" ||
      !/^c-[a-z0-9-]{1,40}$/i.test(id) ||
      seen.has(id)
    )
      continue;
    // Formato antigo (uma condição só: kind + value)
    const rawRules = Array.isArray(data.rules)
      ? data.rules
      : [
          typeof data.value === "string"
            ? { kind: data.kind, values: [data.value] }
            : { kind: data.kind, value: data.value },
        ];
    const rules = sanitizeQuickRules(rawRules);
    if (!rules.length) continue;
    const name = fitQuickLabel(
      typeof label === "string" && label.trim()
        ? label
        : suggestQuickLabel(rules),
    );
    seen.add(id);
    out.push({ id, label: name, ...(isIconKey(icon) ? { icon } : {}), rules });
    if (out.length >= MAX_CUSTOM_QUICK) break;
  }
  return out;
}

/** Um atalho na faixa: padrão ou criado pelo pub. */
export interface QuickOption {
  id: string;
  label: string;
  icon?: QuickIconKey;
  custom?: RentalCustomQuickFilter;
}

/** Todos os atalhos que existem: os padrão e depois os criados. */
export function allQuickOptions(
  settings?: { customQuickFilters?: unknown } | null,
): QuickOption[] {
  return [
    ...QUICK_FILTERS.map((option) => ({
      id: option.id,
      label: option.label,
      icon: option.icon,
    })),
    ...sanitizeCustomQuick(settings?.customQuickFilters).map((custom) => ({
      id: custom.id,
      label: custom.label,
      icon: custom.icon as QuickIconKey | undefined,
      custom,
    })),
  ];
}

/**
 * Atalhos que o pub ligou, na ordem que ele escolheu. Sem escolha salva (ou
 * inválida), todos.
 */
export function quickFiltersOf(
  settings?: { quickFilters?: unknown; customQuickFilters?: unknown } | null,
): QuickOption[] {
  const all = allQuickOptions(settings);
  const saved = settings?.quickFilters;
  if (!Array.isArray(saved)) return all;
  const byId = new Map(all.map((option) => [option.id, option]));
  const out: QuickOption[] = [];
  for (const id of saved) {
    const option = typeof id === "string" ? byId.get(id) : undefined;
    if (option && !out.includes(option)) out.push(option);
  }
  return out;
}

const LIGHT = ["Muito Leve", "Leve"];
const DAY = 24 * 60 * 60 * 1000;

/** Data de cadastro (Timestamp do Firestore, {seconds} serializado ou Date). */
function millisOf(value: unknown): number | null {
  if (!value) return null;
  if (value instanceof Date) return value.getTime();
  const v = value as { toMillis?: () => number; seconds?: number };
  if (typeof v.toMillis === "function") return v.toMillis();
  if (typeof v.seconds === "number") return v.seconds * 1000;
  return null;
}

export interface QuickGame {
  id?: string;
  minPlayers: number;
  maxPlayers: number;
  playTime: number;
  difficulty: string;
  types?: string[];
  createdAt?: unknown;
}

export interface QuickExtra {
  availability: GameAvailability;
  onSale: boolean;
  price: number;
  /** Agora (para "novidade"); padrão: Date.now(). */
  now?: number;
}

/** O jogo passa nesta condição? */
export function passesQuickRule(
  game: QuickGame,
  rule: RentalQuickRule,
  extra: QuickExtra,
): boolean {
  const n = rule.value ?? 0;
  const list = rule.values ?? [];
  switch (rule.kind) {
    case "type":
      return list.some((type) => (game.types ?? []).includes(type));
    case "difficulty":
      return list.includes(game.difficulty);
    case "games":
      return !!game.id && list.includes(game.id);
    case "players":
      return game.minPlayers <= n && game.maxPlayers >= n;
    case "groupMin":
      return game.maxPlayers >= n;
    case "maxTime":
      return game.playTime <= n;
    case "exactPlayers":
      return game.minPlayers === n && game.maxPlayers === n;
    case "minTime":
      return game.playTime >= n;
    case "maxPrice":
      return extra.price <= n;
    case "new": {
      const created = millisOf(game.createdAt);
      return created !== null && created >= (extra.now ?? Date.now()) - n * DAY;
    }
    case "available":
      return extra.availability.state === "available";
    case "promo":
      return extra.onSale;
  }
}

/** O jogo passa em todos os atalhos ligados? */
export function passesQuick(
  game: QuickGame,
  active: QuickOption[],
  extra: QuickExtra,
): boolean {
  for (const option of active) {
    if (option.custom) {
      if (
        !option.custom.rules.every((rule) => passesQuickRule(game, rule, extra))
      )
        return false;
      continue;
    }
    const id = option.id as QuickFilter;
    if (id === "available" && extra.availability.state !== "available")
      return false;
    if (id === "promo" && !extra.onSale) return false;
    if (id === "two" && !(game.minPlayers <= 2 && game.maxPlayers >= 2))
      return false;
    if (id === "twoOnly" && !(game.minPlayers === 2 && game.maxPlayers === 2))
      return false;
    if (id === "group" && game.maxPlayers < 5) return false;
    if (id === "quick" && game.playTime > 30) return false;
    if (id === "light" && !LIGHT.includes(game.difficulty)) return false;
  }
  return true;
}
