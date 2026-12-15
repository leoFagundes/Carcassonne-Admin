/**
 * Vibração do celular no Lançar (regra "Vibração", ligada por padrão): confirma
 * sem olhar a tela. Só o Android vibra; o iPhone e o computador ignoram.
 */
const PATTERNS = { add: 15, send: [20, 60, 20], error: 120 } as const;

export type BuzzKind = keyof typeof PATTERNS;

export function buzz(kind: BuzzKind, on: boolean): void {
  if (!on || typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  try {
    navigator.vibrate(PATTERNS[kind] as number | number[]);
  } catch {
    // Navegador recusou (sem toque recente na tela): só não vibra
  }
}
