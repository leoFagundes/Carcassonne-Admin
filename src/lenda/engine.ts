// Regras puras da Lenda da Muralha. Os capítulos chegam por parâmetro: este
// arquivo não importa o conteúdo, então não carrega resposta nenhuma.

import {
  ANSWER_COOLDOWN_MS,
  CHAPTER_COUNT,
  HINT_AFTER_MIN,
  LENDA_SEASON,
  normalizeAnswer,
  type ChapterTool,
  type LendaProgress,
  type LendaState,
  type SealSpot,
} from "./core";

export type ChapterContent = {
  n: number;
  title: string;
  story: string[];
  riddle: string;
  /** Imagem do capítulo em aberto. */
  image: string | null;
  /** Imagem depois de resolvido (no lugar da de cima), ex.: a foto que entregaria a resposta. */
  imageAfter?: string;
  /** Com o selo achado, a imagem vira esta (ex.: a gravura com as letras miúdas da lente). */
  imageWithTool?: string;
  /** Grade de letras mostrada no pergaminho. */
  grid?: string[];
  /** O que o selo entrega além da palavra. */
  tool?: ChapterTool;
  /** Dicas, uma para cada marca de HINT_AFTER_MIN. */
  hints: string[];
  spot: SealSpot | null;
  fragment: string | null;
  answers: string[];
};

const chapterAt = (chapters: ChapterContent[], n: number) => chapters.find((c) => c.n === n) ?? null;

export function newProgress(now: number, chapters: ChapterContent[]): LendaProgress {
  return {
    season: LENDA_SEASON,
    chapter: 1,
    spot: chapterAt(chapters, 1)?.spot ?? null,
    seals: [],
    retry: [],
    startedAt: now,
    chapterAt: now,
    lastTryAt: 0,
    finishedAt: null,
  };
}

/** Dicas liberadas pelo tempo desde que o capítulo abriu, e quando sai a próxima. */
export function hintsAt(hints: string[], openedAt: number, now: number): { hints: string[]; nextHintAt: number | null } {
  const marks = HINT_AFTER_MIN.slice(0, hints.length).map((m) => openedAt + m * 60_000);
  const shown = marks.filter((t) => now >= t).length;
  return { hints: hints.slice(0, shown), nextHintAt: marks[shown] ?? null };
}

// Só os capítulos liberados; respostas e lugares dos selos nunca saem daqui
export function viewFor(progress: LendaProgress | null, chapters: ChapterContent[], now: number): LendaState {
  if (!progress) return { progress: null, chapters: [] };
  const open = Math.min(progress.chapter, chapters.length, CHAPTER_COUNT);
  return {
    progress,
    chapters: chapters
      .filter((c) => c.n <= open)
      .map((c) => {
        const solved = c.n < progress.chapter;
        const sealed = !!c.spot && progress.seals.includes(c.spot);
        // Capítulo sem selo: a ferramenta (se houver) já vem junto
        const hasTool = !c.spot || sealed;
        const hint = solved ? { hints: [], nextHintAt: null } : hintsAt(c.hints, progress.chapterAt, now);
        return {
          n: c.n,
          title: c.title,
          story: c.story,
          riddle: c.riddle,
          image: solved && c.imageAfter ? c.imageAfter : hasTool && c.imageWithTool ? c.imageWithTool : c.image,
          solved,
          fragment: sealed ? c.fragment : null,
          grid: c.grid ?? null,
          tool: hasTool ? (c.tool ?? null) : null,
          ...hint,
        };
      }),
  };
}

export function applySeal(
  p: LendaProgress,
  spot: string,
  chapters: ChapterContent[],
): { progress: LendaProgress; fragment: string } | { error: "wrong_spot" } {
  // O selo do capítulo aberto, ou o de um resolvido que foi esquecido
  const current = chapterAt(chapters, p.chapter);
  const target =
    current?.spot === spot
      ? current
      : (p.retry as string[]).includes(spot)
        ? (chapters.find((c) => c.spot === spot && c.n < p.chapter) ?? null)
        : null;
  if (!target || !target.spot || target.fragment === null) return { error: "wrong_spot" };
  const seals = p.seals.includes(target.spot) ? p.seals : [...p.seals, target.spot];
  const retry = p.retry.filter((s) => s !== target.spot);
  return { progress: { ...p, seals, retry }, fragment: target.fragment };
}

/**
 * Esquece o selo de um capítulo já aberto (o atual ou um resolvido): o achado e
 * a ferramenta somem, e o selo volta ao lugar para ser achado de novo.
 */
export function forgetSeal(
  p: LendaProgress,
  n: number,
  chapters: ChapterContent[],
): { progress: LendaProgress } | { error: "no_seal" } {
  const c = n <= p.chapter ? chapterAt(chapters, n) : null;
  const spot = c?.spot;
  if (!spot || !p.seals.includes(spot)) return { error: "no_seal" };
  const seals = p.seals.filter((s) => s !== spot);
  const retry = n < p.chapter && !p.retry.includes(spot) ? [...p.retry, spot] : p.retry;
  return { progress: { ...p, seals, retry } };
}

export function applyAnswer(
  p: LendaProgress,
  answer: string,
  now: number,
  chapters: ChapterContent[],
): { progress: LendaProgress; correct: boolean } | { error: "cooldown" | "done" } {
  const current = chapterAt(chapters, p.chapter);
  if (p.chapter > chapters.length || !current) return { error: "done" };
  if (now - p.lastTryAt < ANSWER_COOLDOWN_MS) return { error: "cooldown" };

  const given = normalizeAnswer(answer);
  const correct = given !== "" && current.answers.some((a) => normalizeAnswer(a) === given);
  if (!correct) return { progress: { ...p, lastTryAt: now }, correct: false };

  const next = p.chapter + 1;
  return {
    progress: { ...p, chapter: next, spot: chapterAt(chapters, next)?.spot ?? null, chapterAt: now, lastTryAt: now },
    correct: true,
  };
}

export function checkEngrave(
  p: LendaProgress | null,
  adminIds: string[],
  knownAdminIds: string[],
  freeName: string | null,
): { ok: true } | { error: "not_ready" | "already" | "unknown_admin" | "empty" } {
  if (!p) return { error: "not_ready" };
  if (p.finishedAt !== null) return { error: "already" };
  if (p.chapter <= CHAPTER_COUNT) return { error: "not_ready" };
  if (adminIds.length === 0 && !(freeName ?? "").trim()) return { error: "empty" };
  if (adminIds.some((id) => !knownAdminIds.includes(id))) return { error: "unknown_admin" };
  return { ok: true };
}
