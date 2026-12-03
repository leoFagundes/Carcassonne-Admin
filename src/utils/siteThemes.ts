import type { SiteThemeId, SiteThemeReminder, SiteThemeStyle } from "@/types";

// Registro dos temas sazonais do site. O dourado e o preto do Carcassonne
// continuam sendo as cores principais em todos eles — o tema soma o céu, a
// Cité no rodapé, decorações e uma cor de destaque, em partes que dá para
// ligar e desligar (versões completa, minimalista e personalizada).

// ── Partes de um tema ────────────────────────────────────────────────────────

/** As partes que dá para ligar e desligar (versão personalizada). */
export type ThemePartKey = "top" | "sky" | "landscape" | "actors" | "logo" | "bars";

/** Quantidade de partículas. */
export type ParticleLevel = "off" | "low" | "normal" | "high";

export interface SiteThemeParts {
  /** Decoração pendurada no topo (varal, guirlanda, estandartes...). */
  top: boolean;
  /** Efeito no céu (lua, fogos, holofotes, arco-íris...). */
  sky: boolean;
  /** A Cité no rodapé, com os enfeites do tema. */
  landscape: boolean;
  /** Bichos e objetos passando pela tela. */
  actors: boolean;
  /** Enfeite em cima do logo. */
  logo: boolean;
  /** Cabeçalho do cardápio e menu do admin decorados (desligado: só a faixa). */
  bars: boolean;
  particles: ParticleLevel;
}

export const PARTICLE_LEVELS: ParticleLevel[] = ["off", "low", "normal", "high"];

export const PARTICLE_LEVEL_LABELS: Record<ParticleLevel, string> = {
  off: "Nenhuma",
  low: "Poucas",
  normal: "Normal",
  high: "Muitas",
};

/** Quanto cada nível multiplica a quantidade de partículas. */
export const PARTICLE_FACTOR: Record<ParticleLevel, number> = {
  off: 0,
  low: 0.4,
  normal: 1,
  high: 1.7,
};

/** Nome de cada parte no admin, na ordem em que aparecem. */
export const THEME_PART_LABELS: { key: ThemePartKey | "particles"; label: string }[] = [
  { key: "top", label: "Decoração do topo" },
  { key: "sky", label: "Efeito no céu" },
  { key: "landscape", label: "Cenário com a Cité" },
  { key: "actors", label: "Animações passando pela tela" },
  { key: "particles", label: "Partículas" },
  { key: "logo", label: "Enfeite no logo" },
  { key: "bars", label: "Cardápio e menu do admin decorados" },
];

/** Completa: tudo ligado. */
export const FULL_PARTS: SiteThemeParts = {
  top: true,
  sky: true,
  landscape: true,
  actors: true,
  logo: true,
  bars: true,
  particles: "normal",
};

/** Minimalista: a decoração do topo, poucas partículas e o enfeite do logo. */
export const MINIMAL_PARTS: SiteThemeParts = {
  top: true,
  sky: false,
  landscape: false,
  actors: false,
  logo: true,
  bars: false,
  particles: "low",
};

export interface SiteThemeInfo {
  id: SiteThemeId;
  name: string;
  tagline: string;
  /** Quando costuma ser usado (ajuda a configurar o aviso). */
  season: string;
  /** Cores mostradas no admin — o dourado sempre vem primeiro. */
  swatches: string[];
  /** O que cada parte mostra neste tema (partes sem texto não existem no tema). */
  parts: Partial<Record<ThemePartKey | "particles", string>>;
  /** Ajustes da versão minimalista deste tema (ex: a lua fica no Halloween). */
  minimal?: Partial<SiteThemeParts>;
}

/** Ordem do calendário (o Padrão primeiro e a Noite de Torneio, sem data, no fim). */
export const SITE_THEME_IDS: SiteThemeId[] = [
  "default",
  "carnaval",
  "stpatricks",
  "pascoa",
  "aniversario",
  "namorados",
  "junina",
  "oktoberfest",
  "halloween",
  "natal",
  "reveillon",
  "torneio",
];

const BARS = "Partículas e enfeites no topo do cardápio e no menu lateral (desligado: só a faixa do tema)";

export const SITE_THEMES: Record<SiteThemeId, SiteThemeInfo> = {
  default: {
    id: "default",
    name: "Padrão",
    tagline: "O visual de sempre do Carcassonne",
    season: "O ano todo",
    swatches: ["#e6c56b", "#d4af37", "#121111"],
    parts: {},
  },
  carnaval: {
    id: "carnaval",
    name: "Carnaval",
    tagline: "Baile de máscaras na Cité, com confete e serpentina",
    season: "Fevereiro ou março",
    swatches: ["#e6c56b", "#ff3ea5", "#19c3b2", "#8b5cf6"],
    parts: {
      top: "Flâmulas em losango e serpentinas penduradas",
      sky: "Luzes de baile varrendo o céu",
      landscape: "A Cité com máscaras, plumas e pandeiro",
      actors: "Serpentinas sendo lançadas",
      particles: "Confete caindo",
      logo: "Chapéu de bobo da corte",
      bars: BARS,
    },
  },
  stpatricks: {
    id: "stpatricks",
    name: "St. Patrick's Day",
    tagline: "Trevos, harpa e o pote de ouro no fim do arco-íris",
    season: "17 de março",
    swatches: ["#e6c56b", "#2fbf71", "#9be7a5", "#f2d36b"],
    parts: {
      top: "Guirlanda de trevos com moedas",
      sky: "Arco-íris sobre a Cité",
      landscape: "A Cité com o pote de ouro e a harpa",
      actors: "Moeda de ouro rolando",
      particles: "Trevos caindo e brilhos dourados",
      logo: "Cartola verde de duende",
      bars: BARS,
    },
  },
  pascoa: {
    id: "pascoa",
    name: "Páscoa",
    tagline: "Flâmulas, coelho e ovos na Cité em festa",
    season: "Março ou abril",
    swatches: ["#e6c56b", "#c4a7ff", "#ffb3d1", "#9be7c4"],
    parts: {
      top: "Varal de flâmulas medievais",
      sky: "Sol nascendo atrás da Cité",
      landscape: "A Cité com ninho, ovos e flores",
      actors: "Coelho saltitando e borboletas",
      particles: "Pétalas no ar",
      logo: "Orelhas de coelho",
      bars: BARS,
    },
  },
  aniversario: {
    id: "aniversario",
    name: "Aniversário do Carcassonne",
    tagline: "A festa da casa: meeples, estandartes e bolo",
    season: "Maio (fundado em maio de 2013)",
    swatches: ["#e6c56b", "#c0392b", "#2f6db5", "#2a9d5c"],
    parts: {
      top: "Estandartes nas cores dos meeples",
      sky: "Luz dourada de festa",
      landscape: "A Cité com o bolo de velas acesas",
      actors: "Meeples pulando e dado rolando",
      particles: "Peças do Carcassonne caindo",
      logo: "Chapéu de festa",
      bars: BARS,
    },
  },
  namorados: {
    id: "namorados",
    name: "Dia dos Namorados",
    tagline: "Rosas, corações e flechas de cupido",
    season: "12 de junho",
    swatches: ["#e6c56b", "#e8456b", "#ff9eb5", "#7a1f3d"],
    parts: {
      top: "Guirlanda de rosas",
      sky: "Lua rosada sobre a Cité",
      landscape: "A Cité com rosas e o cadeado do amor",
      actors: "Flechas de cupido cruzando a tela",
      particles: "Pétalas e coraçõezinhos",
      logo: "Coroa de rosas",
      bars: BARS,
    },
  },
  junina: {
    id: "junina",
    name: "Festa Junina",
    tagline: "Bandeirinhas, fogueira e balões no arraiá da Cité",
    season: "Junho",
    swatches: ["#e6c56b", "#e63946", "#ffd23f", "#2f6db5"],
    parts: {
      top: "Varais de bandeirinhas de chita",
      sky: "Clarão da fogueira no céu",
      landscape: "A Cité com fogueira, milho e sanfona",
      actors: "Balões de papel subindo",
      particles: "Brasas da fogueira",
      logo: "Chapéu de palha",
      bars: BARS,
    },
  },
  oktoberfest: {
    id: "oktoberfest",
    name: "Oktoberfest",
    tagline: "Canecas brindando, barris e lúpulo",
    season: "Fim de setembro e começo de outubro",
    swatches: ["#e6c56b", "#f2a900", "#2f6db5", "#f8f4ec"],
    parts: {
      top: "Flâmulas da Baviera e ramos de lúpulo",
      sky: "Fim de tarde dourado",
      landscape: "A Cité com barris, pretzel e canecas brindando",
      particles: "Bolhinhas de chopp subindo",
      logo: "Chapéu tirolês com pena",
      bars: BARS,
    },
  },
  halloween: {
    id: "halloween",
    name: "Halloween",
    tagline: "Lua cheia sobre a Cité, morcegos e abóboras",
    season: "Fim de outubro",
    swatches: ["#e6c56b", "#ff7a1a", "#8b5cf6"],
    parts: {
      top: "Teia de aranha no canto, com a aranha descendo",
      sky: "Lua cheia com nuvens passando",
      landscape: "A Cité com abóboras-lanterna e névoa",
      actors: "Morcegos e um espectro passando",
      particles: "Brasas subindo",
      logo: "Chapéu de bruxa",
      bars: BARS,
    },
    minimal: { sky: true },
  },
  natal: {
    id: "natal",
    name: "Natal",
    tagline: "Guirlanda, lanternas e neve sobre a Cité",
    season: "Dezembro",
    swatches: ["#e6c56b", "#e63946", "#2a9d5c", "#f8f4ec"],
    parts: {
      top: "Guirlanda de pinheiro com lanternas",
      sky: "Estrela-guia e estrelas cadentes",
      landscape: "A Cité nevada entre pinheiros",
      particles: "Neve caindo",
      logo: "Coroa dos Reis Magos",
      bars: BARS,
    },
    minimal: { sky: true },
  },
  reveillon: {
    id: "reveillon",
    name: "Réveillon",
    tagline: "Fogos sobre a Cité, taças e sinos",
    season: "Fim de dezembro e começo de janeiro",
    swatches: ["#e6c56b", "#f7e7b4", "#cfd8e3", "#1c2a52"],
    parts: {
      top: "Estrelas penduradas e sinos",
      sky: "Fogos de artifício sobre a Cité",
      landscape: "A Cité com taças brindando e ampulheta",
      particles: "Purpurina dourada no ar",
      logo: "Cartola",
      bars: BARS,
    },
  },
  torneio: {
    id: "torneio",
    name: "Noite de Torneio",
    tagline: "Estandartes, troféu e dados — para dias de campeonato",
    season: "Dias de campeonato",
    swatches: ["#e6c56b", "#c8323c", "#3b6fd8", "#f8e6a8"],
    parts: {
      top: "Estandartes dos dois times",
      sky: "Holofotes varrendo o céu",
      landscape: "A Cité com troféu, espadas e escudos",
      actors: "Dado rolando",
      particles: "Brilho dourado no ar",
      logo: "Coroa de louros",
      bars: BARS,
    },
  },
};

/** Valor salvo inválido ou ausente vira o tema padrão. */
export function normalizeSiteTheme(value: unknown): SiteThemeId {
  return SITE_THEME_IDS.includes(value as SiteThemeId)
    ? (value as SiteThemeId)
    : "default";
}

/** Último tema visto no aparelho — aplicado na hora, antes de o banco responder. */
export const SITE_THEME_CACHE_KEY = "carcassonne-site-theme";
/** Versão (completa/minimalista) do último tema visto no aparelho. */
export const SITE_THEME_STYLE_CACHE_KEY = "carcassonne-site-theme-style";

// ── Versões dos temas ────────────────────────────────────────────────────────

export type SiteThemeStyles = Partial<Record<SiteThemeId, SiteThemeStyle>>;

/** Partes escolhidas na versão personalizada, por tema. */
export type SiteThemeCustoms = Partial<Record<SiteThemeId, SiteThemeParts>>;

export const SITE_THEME_STYLE_LABELS: Record<SiteThemeStyle, string> = {
  full: "Completa",
  minimal: "Minimalista",
  custom: "Personalizada",
};

const STYLES: SiteThemeStyle[] = ["full", "minimal", "custom"];

export const normalizeThemeStyle = (value: unknown): SiteThemeStyle =>
  STYLES.includes(value as SiteThemeStyle) ? (value as SiteThemeStyle) : "full";

/** Só aceita versões bem formadas vindas do banco (a completa é o padrão). */
export function normalizeThemeStyles(value: unknown): SiteThemeStyles {
  if (!value || typeof value !== "object") return {};
  const result: SiteThemeStyles = {};
  for (const [theme, style] of Object.entries(value as Record<string, unknown>)) {
    if (SITE_THEME_IDS.includes(theme as SiteThemeId) && (style === "minimal" || style === "custom")) {
      result[theme as SiteThemeId] = style;
    }
  }
  return result;
}

/** Partes de um tema na versão minimalista. */
export function minimalParts(theme: SiteThemeId): SiteThemeParts {
  return { ...MINIMAL_PARTS, ...SITE_THEMES[theme].minimal };
}

/** Partes bem formadas (o que faltar vem da versão completa). */
export function normalizeThemeParts(value: unknown): SiteThemeParts {
  const raw = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const bool = (key: ThemePartKey) => (typeof raw[key] === "boolean" ? (raw[key] as boolean) : FULL_PARTS[key]);
  return {
    top: bool("top"),
    sky: bool("sky"),
    landscape: bool("landscape"),
    actors: bool("actors"),
    logo: bool("logo"),
    bars: bool("bars"),
    particles: PARTICLE_LEVELS.includes(raw.particles as ParticleLevel) ? (raw.particles as ParticleLevel) : FULL_PARTS.particles,
  };
}

/** Versões personalizadas vindas do banco. */
export function normalizeThemeCustoms(value: unknown): SiteThemeCustoms {
  if (!value || typeof value !== "object") return {};
  const result: SiteThemeCustoms = {};
  for (const [theme, parts] of Object.entries(value as Record<string, unknown>)) {
    if (SITE_THEME_IDS.includes(theme as SiteThemeId) && theme !== "default" && parts && typeof parts === "object") {
      result[theme as SiteThemeId] = normalizeThemeParts(parts);
    }
  }
  return result;
}

/**
 * O que um tema mostra numa versão. A personalizada sem nada salvo começa
 * igual à completa.
 */
export function resolveThemeParts(theme: SiteThemeId, style: SiteThemeStyle, customs: SiteThemeCustoms = {}): SiteThemeParts {
  if (style === "minimal") return minimalParts(theme);
  if (style === "custom") return customs[theme] ?? FULL_PARTS;
  return FULL_PARTS;
}

/** Lista do que aparece no site (para o admin), na ordem das partes. */
export function themeHighlights(theme: SiteThemeId, parts: SiteThemeParts): string[] {
  const info = SITE_THEMES[theme];
  return THEME_PART_LABELS.flatMap(({ key }) => {
    const text = info.parts[key];
    if (!text) return [];
    if (key === "particles") {
      if (parts.particles === "off") return [];
      return [parts.particles === "low" ? `${text} (pouco)` : parts.particles === "high" ? `${text} (bastante)` : text];
    }
    return parts[key] ? [text] : [];
  });
}

// ── Avisos de tema ───────────────────────────────────────────────────────────

export type SiteThemeReminders = Partial<Record<SiteThemeId, SiteThemeReminder>>;

const MONTH_DAY = /^\d{2}-\d{2}$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Aviso que se repete todo ano (datas só com mês e dia: "MM-DD"). */
export const isYearlyReminder = (reminder: SiteThemeReminder) =>
  MONTH_DAY.test(reminder.start);

/** Só aceita avisos bem formados vindos do banco. */
export function normalizeReminders(value: unknown): SiteThemeReminders {
  if (!value || typeof value !== "object") return {};
  const result: SiteThemeReminders = {};
  for (const [theme, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!SITE_THEME_IDS.includes(theme as SiteThemeId) || !raw || typeof raw !== "object") continue;
    const { start, end, enabled } = raw as Record<string, unknown>;
    if (typeof start !== "string" || typeof end !== "string") continue;
    const yearly = MONTH_DAY.test(start) && MONTH_DAY.test(end);
    const dated = ISO_DATE.test(start) && ISO_DATE.test(end);
    if (yearly || dated) {
      result[theme as SiteThemeId] = { start, end, enabled: enabled !== false };
    }
  }
  return result;
}

/** Data de hoje no fuso do aparelho, como "YYYY-MM-DD". */
export function todayISO(date = new Date()) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/** "06-01" → "01/06"; "2026-06-01" → "01/06/2026" */
export function formatReminderDate(value: string) {
  return value.split("-").reverse().join("/");
}

/** "todo ano, de 20/10 a 31/10" ou "de 20/10/2026 a 31/10/2026" */
export function describeReminderPeriod(reminder: SiteThemeReminder) {
  const period = `de ${formatReminderDate(reminder.start)} a ${formatReminderDate(reminder.end)}`;
  return isYearlyReminder(reminder) ? `todo ano, ${period}` : period;
}

export type ReminderStatus = "upcoming" | "active" | "expired";

export function reminderStatus(reminder: SiteThemeReminder, today = todayISO()): ReminderStatus {
  if (isYearlyReminder(reminder)) {
    // Só dia e mês; o período pode atravessar a virada do ano (26/12 a 02/01)
    const day = today.slice(5);
    const { start, end } = reminder;
    const inside = start <= end ? day >= start && day <= end : day >= start || day <= end;
    return inside ? "active" : "upcoming";
  }
  if (today < reminder.start) return "upcoming";
  if (today > reminder.end) return "expired";
  return "active";
}

/** Dias até o próximo começo do aviso (no ano que vem, se o deste já passou). */
export function daysUntilReminder(reminder: SiteThemeReminder, today = todayISO()) {
  const [year, month, day] = today.split("-").map(Number);
  const from = Date.UTC(year, month - 1, day);
  const parts = reminder.start.split("-").map(Number);
  let start: number;
  if (isYearlyReminder(reminder)) {
    const [startMonth, startDay] = parts;
    start = Date.UTC(year, startMonth - 1, startDay);
    if (start < from) start = Date.UTC(year + 1, startMonth - 1, startDay);
  } else {
    const [startYear, startMonth, startDay] = parts;
    start = Date.UTC(startYear, startMonth - 1, startDay);
  }
  return Math.max(0, Math.round((start - from) / 86_400_000));
}

export interface PendingThemeReminder {
  theme: SiteThemeId;
  reminder: SiteThemeReminder;
}

/** Temas com aviso ligado, dentro do período e que não estão no ar. */
export function pendingThemeReminders(
  reminders: SiteThemeReminders,
  liveTheme: SiteThemeId,
  today = todayISO(),
): PendingThemeReminder[] {
  return SITE_THEME_IDS.flatMap((theme) => {
    const reminder = reminders[theme];
    if (
      !reminder ||
      !reminder.enabled ||
      theme === liveTheme ||
      reminderStatus(reminder, today) !== "active"
    ) {
      return [];
    }
    return [{ theme, reminder }];
  });
}
