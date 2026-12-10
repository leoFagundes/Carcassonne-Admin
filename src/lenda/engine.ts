// Regras puras da Lenda da Muralha. Os capítulos chegam por parâmetro: este
// arquivo não importa o conteúdo, então não carrega resposta nenhuma.

import {
  ANSWER_COOLDOWN_MS,
  CHAPTER_COUNT,
  LENDA_SEASON,
  normalizeAnswer,
  type LendaProgress,
  type LendaState,
  type SealSpot,
} from "./core";

export type ChapterContent = {
  n: number;
  title: string;
  story: string[];
  riddle: string;
  image: string | null;
  // "solved": a imagem entrega a resposta, então só vai depois do capítulo resolvido
  imageWhen?: "solved";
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
    startedAt: now,
    lastTryAt: 0,
    finishedAt: null,
  };
}

// Só os capítulos liberados; respostas e lugares dos selos nunca saem daqui
export function viewFor(progress: LendaProgress | null, chapters: ChapterContent[]): LendaState {
  if (!progress) return { progress: null, chapters: [] };
  const open = Math.min(progress.chapter, chapters.length, CHAPTER_COUNT);
  return {
    progress,
    chapters: chapters
      .filter((c) => c.n <= open)
      .map((c) => ({
        n: c.n,
        title: c.title,
        story: c.story,
        riddle: c.riddle,
        image: c.imageWhen === "solved" && c.n >= progress.chapter ? null : c.image,
        solved: c.n < progress.chapter,
        fragment: c.spot && progress.seals.includes(c.spot) ? c.fragment : null,
      })),
  };
}

export function applySeal(
  p: LendaProgress,
  spot: string,
  chapters: ChapterContent[],
): { progress: LendaProgress; fragment: string } | { error: "wrong_spot" } {
  const current = chapterAt(chapters, p.chapter);
  if (!current || !current.spot || current.spot !== spot || current.fragment === null) {
    return { error: "wrong_spot" };
  }
  const seals = p.seals.includes(current.spot) ? p.seals : [...p.seals, current.spot];
  return { progress: { ...p, seals }, fragment: current.fragment };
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
    progress: { ...p, chapter: next, spot: chapterAt(chapters, next)?.spot ?? null, lastTryAt: now },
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
