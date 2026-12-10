// Núcleo da Lenda da Muralha: tipos e funções puras, usado no cliente e no servidor.
// Sem imports com efeito colateral.

export const LENDA_SEASON = 1;
export const CHAPTER_COUNT = 5;
export const ACHIEVEMENT_ID = "muralha";
export const STARTED_KEY = "lenda_started";
export const WALL_NAME_MAX = 30;
export const ANSWER_COOLDOWN_MS = 2000;

export type SealSpot = "ajuda" | "fosso" | "retrato";
const SEAL_SPOTS: SealSpot[] = ["ajuda", "fosso", "retrato"];

// chapter: 1–5 em aberto, 6 = todos resolvidos
export type LendaProgress = {
  season: number;
  chapter: number;
  spot: SealSpot | null;
  seals: SealSpot[];
  startedAt: number;
  lastTryAt: number;
  finishedAt: number | null;
};

export type ChapterView = {
  n: number;
  title: string;
  story: string[];
  riddle: string;
  image: string | null;
  solved: boolean;
  fragment: string | null;
};

export type LendaState = { progress: LendaProgress | null; chapters: ChapterView[] };

export type WallStone = { id: string; name: string; adminIds: string[]; solvedAt: number };

export type Achievement = { id: string; at: number };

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
  if (!isObj(raw)) return null;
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
