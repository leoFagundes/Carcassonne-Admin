/** Folga que a lente pode passar da borda da gravura (o papel corta o resto). */
const SLACK = 8;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Onde fica o centro da lente, dado o ponto ampliado (x, y) dentro da gravura (w × h).
 * Mouse: em cima do ponteiro. Toque: acima do dedo quando cabe; senão, ao lado
 * dele (no celular a gravura é mais baixa que a lente), sempre dentro do papel.
 */
export function lensPlacement(
  at: { x: number; y: number; w: number; h: number; touch: boolean },
  size: number,
): { cx: number; cy: number } {
  const { x, y, w, h, touch } = at;
  if (!touch) return { cx: x, cy: y };
  const r = size / 2;
  const above = y - size * 0.8;
  if (above - r >= -SLACK) return { cx: clamp(x, r - SLACK, w - r + SLACK), cy: above };
  const cy = clamp(y, r - SLACK, h - r + SLACK);
  const right = x + size * 0.85;
  const left = x - size * 0.85;
  const fitsRight = right + r <= w + SLACK;
  const fitsLeft = left - r >= -SLACK;
  const cx = fitsRight && (!fitsLeft || x < w / 2) ? right : fitsLeft ? left : clamp(x < w / 2 ? right : left, r - SLACK, w - r + SLACK);
  return { cx, cy };
}
