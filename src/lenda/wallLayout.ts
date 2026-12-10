// Assentamento da Muralha: em que fiada e com que largura cada pedra entra.
// Puro e determinístico (a mesma pedra tem sempre o mesmo tamanho), para o
// desenho não "pular" a cada render nem mudar entre servidor e navegador.

import type { WallStone } from "./core";

export type WallPiece =
  | { kind: "stone"; stone: WallStone; span: number; seed: number }
  | { kind: "empty"; key: string; span: number; seed: number }
  | { kind: "loose"; span: number; seed: number };

export type WallCourse = { key: string; height: number; pieces: WallPiece[] };

export type WallVariant = "login" | "full";

/** FNV-1a 32 bits: semente estável a partir de um texto. */
export function hashSeed(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Quantas colunas de assentamento cabem na largura (cada uma ~26 px). */
export function unitsFor(width: number): number {
  return Math.min(64, Math.max(8, Math.round(width / 26)));
}

const LOGIN_COURSES = 2;
const FULL_MIN_COURSES = 4;
const LOOSE_SPAN = 4;
// Pedra com nome precisa de largura para uma palavra inteira em Cinzel
const MIN_NAMED = 4;

function stoneSpan(stone: WallStone): number {
  return 4 + (hashSeed(stone.id) % 3) + ([...stone.name].length > 16 ? 1 : 0);
}

/** Largura que cabe no que falta, sem deixar lasca menor que 2. */
function take(want: number, left: number): number {
  if (want >= left || left - want < 2) return left;
  return want;
}

/**
 * Monta as fiadas: pedras gravadas primeiro (mais novas antes), vazias
 * completando a fiada. Fiadas ímpares começam com meia pedra (junta
 * desencontrada, como alvenaria de verdade). "login" = 2 fiadas (o que não
 * cabe fica de fora); "full" = quantas forem precisas, no mínimo 4.
 * Com `withLoose`, a pedra solta entra na primeira fiada, da metade para a direita.
 */
export function layoutWall(stones: WallStone[], units: number, variant: WallVariant, withLoose: boolean): WallCourse[] {
  const queue = [...stones].sort((a, b) => b.solvedAt - a.solvedAt);
  const courses: WallCourse[] = [];
  let loosePlaced = !withLoose;

  for (let r = 0; ; r++) {
    if (variant === "login" && r >= LOGIN_COURSES) break;
    if (variant === "full" && r >= FULL_MIN_COURSES && queue.length === 0) break;

    const pieces: WallPiece[] = [];
    let cursor = 0;
    let i = 0;
    const push = (p: WallPiece) => {
      pieces.push(p);
      cursor += p.span;
      i++;
    };

    if (r % 2 === 1) push({ kind: "empty", key: `${r}-h`, span: 2, seed: hashSeed(`h${r}`) });

    while (cursor < units) {
      const left = units - cursor;
      if (left < 2) {
        pieces[pieces.length - 1].span += left;
        break;
      }
      const next = queue[0];
      const emptySeed = hashSeed(`e${r}-${i}`);
      const want = next && left >= MIN_NAMED ? stoneSpan(next) : 3 + (emptySeed % 3);

      // Pedra solta: da metade para a direita, ou já, se a próxima não deixaria espaço para ela
      if (!loosePlaced && r === 0 && (cursor >= units * 0.55 || left - want < 3)) {
        push({ kind: "loose", span: take(LOOSE_SPAN, left), seed: hashSeed("loose") });
        loosePlaced = true;
        continue;
      }

      if (next && left >= MIN_NAMED) {
        push({ kind: "stone", stone: next, span: take(want, left), seed: hashSeed(next.id) });
        queue.shift();
      } else {
        push({ kind: "empty", key: `${r}-${i}`, span: take(want, left), seed: emptySeed });
      }
    }

    courses.push({ key: `c${r}`, height: 40 + (hashSeed(`c${r}`) % 4) * 2, pieces });
  }
  return courses;
}
