// Núcleo da Lenda da Muralha: tipos e funções puras, usado no cliente e no servidor.
// Sem imports com efeito colateral.

// Temporada 2: enigmas novos (o progresso da 1 não vale mais; a muralha fica)
export const LENDA_SEASON = 2;
export const CHAPTER_COUNT = 5;
export const ACHIEVEMENT_ID = "muralha";
export const STARTED_KEY = "lenda_started";
export const WALL_NAME_MAX = 30;
export const ANSWER_COOLDOWN_MS = 2000;
/** Minutos depois de o capítulo abrir em que cada dica aparece. */
export const HINT_AFTER_MIN = [30, 60, 90];

export type SealSpot = "ajuda" | "fosso" | "perdida";
const SEAL_SPOTS: SealSpot[] = ["ajuda", "fosso", "perdida"];
/** Capítulo de cada selo (o teste de conteúdo confere com os capítulos). */
export const SPOT_CHAPTER: Record<SealSpot, number> = { ajuda: 1, fosso: 3, perdida: 4 };

// chapter: 1–5 em aberto, 6 = todos resolvidos
export type LendaProgress = {
  season: number;
  chapter: number;
  spot: SealSpot | null;
  seals: SealSpot[];
  startedAt: number;
  /** Quando o capítulo atual abriu (conta o tempo das dicas). */
  chapterAt: number;
  lastTryAt: number;
  finishedAt: number | null;
};

/** O que o selo do capítulo entrega, além da palavra: a lente (gravura) ou o marcador vazado (grade). */
export type ChapterTool = { kind: "lente" } | { kind: "marcador"; holes: [number, number][] };

export type ChapterView = {
  n: number;
  title: string;
  story: string[];
  riddle: string;
  image: string | null;
  /** O que a lente amplia (só dentro do vidro, nunca à mostra). */
  lensImage: string | null;
  solved: boolean;
  fragment: string | null;
  /** Grade de letras do capítulo (uma linha por texto). */
  grid: string[] | null;
  /** Ferramenta do selo, depois de achado. */
  tool: ChapterTool | null;
  /** Dicas já liberadas pelo tempo. */
  hints: string[];
  /** Quando sai a próxima dica (null = não há mais). */
  nextHintAt: number | null;
};

export type LendaState = { progress: LendaProgress | null; chapters: ChapterView[] };

export type WallStone = { id: string; name: string; adminIds: string[]; solvedAt: number };

export type Achievement = { id: string; at: number };

/** Lugares em que o selo aparece: todos os de capítulos já alcançados, sempre. */
export function sealSpotsOpen(p: LendaProgress | null): SealSpot[] {
  if (!p) return [];
  return SEAL_SPOTS.filter((s) => SPOT_CHAPTER[s] <= p.chapter);
}

/** Linhas do achado: cada grupo separado por "|" fica numa linha, inteiro (ex.: o caminho da serpente). */
export function fragmentLines(fragment: string): string[] {
  return fragment
    .split("|")
    .map((s) => s.trim())
    .filter(Boolean);
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);

// Ignora maiúsculas, acentos e espaços extras
export function normalizeAnswer(raw: string): string {
  return String(raw ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toUpperCase()
    .replace(/\s+/g, " ")
    .trim();
}

// Nome na muralha: 1 a 30 letras depois do trim
export function cleanWallName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim();
  const len = [...s].length;
  return len >= 1 && len <= WALL_NAME_MAX ? s : null;
}

export function wallNameFor(freeName: string | null, adminNames: string[]): string {
  return freeName ?? adminNames.join(" & ");
}

export function sanitizeProgress(raw: unknown): LendaProgress | null {
  // Progresso de outra temporada não vale: começa de novo
  if (!isObj(raw) || raw.season !== LENDA_SEASON) return null;
  const chapter = Math.min(CHAPTER_COUNT + 1, Math.max(1, Math.floor(num(raw.chapter, 1))));
  const seals = Array.isArray(raw.seals)
    ? SEAL_SPOTS.filter((s) => (raw.seals as unknown[]).includes(s))
    : [];
  const spot = SEAL_SPOTS.includes(raw.spot as SealSpot) ? (raw.spot as SealSpot) : null;
  return {
    season: num(raw.season, LENDA_SEASON),
    chapter,
    spot,
    seals,
    startedAt: num(raw.startedAt, 0),
    chapterAt: num(raw.chapterAt, num(raw.startedAt, 0)),
    lastTryAt: num(raw.lastTryAt, 0),
    finishedAt: typeof raw.finishedAt === "number" && Number.isFinite(raw.finishedAt) ? raw.finishedAt : null,
  };
}

export function sanitizeStone(id: string, raw: unknown): WallStone | null {
  if (!isObj(raw)) return null;
  const name = cleanWallName(raw.name);
  if (!name) return null;
  const adminIds = Array.isArray(raw.adminIds) ? raw.adminIds.filter((a): a is string => typeof a === "string") : [];
  return { id, name, adminIds, solvedAt: num(raw.solvedAt, 0) };
}

/** Muralha para quem não fez login (entrada do site): só os nomes, sem as contas de quem gravou. */
export function publicWall(stones: WallStone[], max: number): WallStone[] {
  return [...stones]
    .sort((a, b) => b.solvedAt - a.solvedAt)
    .slice(0, max)
    .map((s) => ({ ...s, adminIds: [] }));
}

export function hasAchievement(list: unknown, id: string = ACHIEVEMENT_ID): Achievement | null {
  if (!Array.isArray(list)) return null;
  for (const it of list) {
    if (isObj(it) && it.id === id) return { id, at: num(it.at, 0) };
  }
  return null;
}

// "[[x]]" marca trecho dourado
export function splitRich(text: string): { text: string; gold: boolean }[] {
  const out: { text: string; gold: boolean }[] = [];
  const re = /\[\[(.*?)\]\]/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push({ text: text.slice(last, m.index), gold: false });
    out.push({ text: m[1], gold: true });
    last = m.index + m[0].length;
  }
  if (last < text.length || out.length === 0) out.push({ text: text.slice(last), gold: false });
  return out;
}
