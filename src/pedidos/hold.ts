/**
 * "Segurar" um item no Lançar: depois de HOLD_MS parado, chama onHold. Mexer o
 * dedo mais que HOLD_SLOP (rolando a lista) cancela. Quando abriu, o toque que
 * vem em seguida (o click do botão) é engolido para não lançar o item.
 */
export const HOLD_MS = 450;
export const HOLD_SLOP = 10;

export function createHold(onHold: () => void) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let start: { x: number; y: number } | null = null;
  let fired = false;

  const stop = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    start = null;
  };

  return {
    down(x: number, y: number) {
      stop();
      fired = false;
      start = { x, y };
      timer = setTimeout(() => {
        timer = null;
        start = null;
        fired = true;
        onHold();
      }, HOLD_MS);
    },
    move(x: number, y: number) {
      if (start && Math.hypot(x - start.x, y - start.y) > HOLD_SLOP) stop();
    },
    /** Dedo levantou: true se o detalhe abriu (o toque não lança). */
    up(): boolean {
      stop();
      return fired;
    },
    cancel() {
      stop();
    },
    /** No click: true (uma vez) se ele deve ser ignorado. */
    takeClick(): boolean {
      const was = fired;
      fired = false;
      return was;
    },
  };
}

export type Hold = ReturnType<typeof createHold>;
