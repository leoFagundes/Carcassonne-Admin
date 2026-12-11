// Regras puras da Lenda da Muralha. Os capítulos chegam por parâmetro: este
// arquivo não importa o conteúdo, então não carrega resposta nenhuma.

import {
  ANSWER_COOLDOWN_MS,
  WALL_NAME_MAX,
  wallNameFor,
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
  /** Com o selo achado, a lente amplia esta no lugar da imagem (ex.: a gravura com as letras miúdas). Nunca fica à mostra. */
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
          image: solved && c.imageAfter ? c.imageAfter : c.image,
          // a versão com as letras só vai para dentro da lente: salvar a imagem e dar zoom não mostra nada
          lensImage: hasTool && c.imageWithTool && !(solved && c.imageAfter) ? c.imageWithTool : null,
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
  // Qualquer selo de capítulo já alcançado abre, quantas vezes for
  const target = chapters.find((c) => c.spot === spot && c.n <= p.chapter) ?? null;
  if (!target || !target.spot || target.fragment === null) return { error: "wrong_spot" };
  const seals = p.seals.includes(target.spot) ? p.seals : [...p.seals, target.spot];
  return { progress: { ...p, seals }, fragment: target.fragment };
}

/**
 * Recomeça a partir do capítulo n (já alcançado): ele vira o capítulo aberto,
 * como se nada dele em diante tivesse sido resolvido, e os selos dele em
 * diante somem. O relógio das dicas recomeça. O nome na muralha (finishedAt)
 * fica: ao terminar de novo, não há segunda gravação.
 */
export function rewindTo(
  p: LendaProgress,
  n: number,
  now: number,
  chapters: ChapterContent[],
): { progress: LendaProgress } | { error: "bad_chapter" } {
  const target = Number.isInteger(n) && n <= p.chapter ? chapterAt(chapters, n) : null;
  if (!target) return { error: "bad_chapter" };
  const later = new Set(chapters.filter((c) => c.n >= n && c.spot).map((c) => c.spot));
  return {
    progress: {
      ...p,
      chapter: n,
      spot: target.spot,
      seals: p.seals.filter((s) => !later.has(s)),
      chapterAt: now,
      lastTryAt: 0,
    },
  };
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

/**
 * Nome novo de uma pedra quando um admin dela muda de nome, ou null (fica como
 * está). Só pedras com os nomes do cadastro acompanham: nome escrito à mão
 * (custom) nunca muda. Pedra antiga, sem a marca, acompanha se o nome gravado
 * for exatamente o que os nomes davam antes da troca.
 */
export function renamedStone(
  stone: { name: string; adminIds: string[]; custom?: boolean },
  uid: string,
  previousName: string | null,
  names: Record<string, string | undefined>,
): string | null {
  if (!stone.adminIds.includes(uid) || stone.custom === true) return null;
  const current = stone.adminIds.map((id) => (names[id] ?? "").trim());
  if (current.some((n) => !n)) return null;
  if (stone.custom === undefined) {
    const before = (previousName ?? "").trim();
    const old = stone.adminIds.map((id, i) => (id === uid ? before : current[i]));
    if (!before || stone.name !== wallNameFor(null, old)) return null;
  }
  const next = wallNameFor(null, current);
  if ([...next].length > WALL_NAME_MAX || next === stone.name) return null;
  return next;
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
