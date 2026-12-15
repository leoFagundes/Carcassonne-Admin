// Conquistas do admin: a lista, os textos e as regras de quem ganha.
// Ficam em admins/{uid}.achievements ([{ id, at }]); só o servidor grava.
// A da lenda sai quando a muralha é gravada (lenda/store); as outras pelo
// pedido em /api/achievements, conferido por parseClaim.

import type { Achievement } from "@/lenda/core";
import type { SnakeMode } from "@/types";

export type AchievementId =
  | "muralha"
  | "cobra-normal"
  | "cobra-obstaculos"
  | "selo-perdido";
/** Desenho no selo de cera (e a cor da cera). */
export type AchievementEmblem = "torre" | "cobra" | "muro" | "boia";

export type AchievementInfo = {
  id: AchievementId;
  name: string;
  /** O que foi feito (com a conquista). */
  done: string;
  /** Sem a conquista: a pista. */
  bait: string;
  emblem: AchievementEmblem;
};

export const SNAKE_ACHIEVEMENT_SCORE = 25;
/** Acima disso é pedido forjado (ninguém chega lá jogando). */
const SNAKE_SCORE_CAP = 5000;

export const ACHIEVEMENTS: AchievementInfo[] = [
  {
    id: "muralha",
    name: "Guardião da Muralha",
    done: "Desvendou a lenda",
    bait: "Tudo começa onde se entra.",
    emblem: "torre",
  },
  {
    id: "cobra-normal",
    name: "Encantador de Serpentes",
    done: `Fez ${SNAKE_ACHIEVEMENT_SCORE} pontos na cobrinha (Normal)`,
    bait: `${SNAKE_ACHIEVEMENT_SCORE} pontos na cobrinha, modo Normal.`,
    emblem: "cobra",
  },
  {
    id: "cobra-obstaculos",
    name: "Serpente entre Muros",
    done: `Fez ${SNAKE_ACHIEVEMENT_SCORE} pontos na cobrinha (Obstáculos)`,
    bait: `${SNAKE_ACHIEVEMENT_SCORE} pontos na cobrinha, modo Obstáculos.`,
    emblem: "muro",
  },
  {
    id: "selo-perdido",
    name: "Selo Perdido",
    done: "Achou o selo perdido",
    bait: "Quem se perde na Ajuda acha.",
    emblem: "boia",
  },
];

const BY_ID = new Map(ACHIEVEMENTS.map((a) => [a.id as string, a]));

export function achievementInfo(id: string): AchievementInfo | null {
  return BY_ID.get(id) ?? null;
}

export function snakeAchievementFor(
  mode: SnakeMode,
  score: number,
): AchievementId | null {
  if (score < SNAKE_ACHIEVEMENT_SCORE) return null;
  return mode === "obstacles" ? "cobra-obstaculos" : "cobra-normal";
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null;

/** Conquistas conhecidas de alguém, na ordem da lista (a primeira vez de cada). */
export function earnedAchievements(raw: unknown): Achievement[] {
  if (!Array.isArray(raw)) return [];
  const first = new Map<string, number>();
  for (const it of raw) {
    if (
      !isObj(it) ||
      typeof it.id !== "string" ||
      !BY_ID.has(it.id) ||
      first.has(it.id)
    )
      continue;
    first.set(
      it.id,
      typeof it.at === "number" && Number.isFinite(it.at) ? it.at : 0,
    );
  }
  return ACHIEVEMENTS.flatMap((a) =>
    first.has(a.id) ? [{ id: a.id, at: first.get(a.id)! }] : [],
  );
}

/** Lista nova com a conquista; null se já tinha (nada a gravar). */
export function withAchievement(
  raw: unknown,
  id: AchievementId,
  at: number,
): unknown[] | null {
  const prev = Array.isArray(raw) ? raw : [];
  if (prev.some((it) => isObj(it) && it.id === id)) return null;
  return [...prev, { id, at }];
}

/** Pedido do navegador: qual conquista dar, ou null se não vale. A da lenda nunca. */
export function parseClaim(body: unknown): AchievementId | null {
  if (!isObj(body)) return null;
  if (body.id === "selo-perdido") return "selo-perdido";
  if (body.id !== "cobra-normal" && body.id !== "cobra-obstaculos") return null;
  const { mode, score } = body;
  if (mode !== "normal" && mode !== "obstacles") return null;
  if (
    typeof score !== "number" ||
    !Number.isInteger(score) ||
    score > SNAKE_SCORE_CAP
  )
    return null;
  return snakeAchievementFor(mode, score) === body.id ? body.id : null;
}
