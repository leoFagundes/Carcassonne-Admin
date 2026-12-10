"use client";

import { useCallback, useSyncExternalStore } from "react";

// Vocabulário comum da Lenda da Muralha: uma curva, três durações, as cores
// fixas e a fonte Cinzel. Tudo que se move ou se pinta nas peças sai daqui.

export const EASE = [0.22, 1, 0.36, 1] as const;
export const DURATION = { micro: 0.24, base: 0.42, scene: 0.72, reduced: 0.2 } as const;
export const SETTLE = { type: "spring", stiffness: 260, damping: 24 } as const;

export const INK = "#2b2116";
/**
 * Dourado da tinta no pergaminho. O #9a6b12 da direção visual fica abaixo de
 * 3:1 sobre o papel; este tom mais fundo passa de 4,5:1 no miolo do papel.
 */
export const INK_GOLD = "#7d5408";
/** Filetes e ornamentos no papel (decorativos, sem exigência de contraste). */
export const ORNAMENT_GOLD = "#9a6b12";

/** Nome gravado na pedra: dourado baixo, efeito entalhado. */
export const ENGRAVED = {
  color: "rgba(230,197,107,0.55)",
  textShadow: "0 1px 0 rgba(0,0,0,0.6), 0 -1px 0 rgba(255,255,255,0.04)",
} as const;

/**
 * Cinzel e a serif do pergaminho; o React junta as cópias numa só no <head>.
 * O admin põe a Saira em todo elemento (`* {}`), então a serif precisa
 * descer para os filhos (menos o que for Cinzel).
 */
export function LendaFont() {
  return (
    <style href="lenda-fonts" precedence="default">{`@import url('https://fonts.googleapis.com/css2?family=Cinzel:wght@400;600;700&display=swap');
.font-cinzel { font-family: 'Cinzel', serif; }
.lenda-serif, .lenda-serif :where(:not(.font-cinzel)) { font-family: Georgia, 'Times New Roman', serif; }`}</style>
  );
}

/** Grão (feTurbulence) como fundo CSS; a cor é fixa e a força vem da opacidade da camada. */
export function grain(frequency: number, octaves: number, rgb: [number, number, number]): string {
  const [r, g, b] = rgb.map((v) => (v / 255).toFixed(3));
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='220' height='220'>` +
    `<filter id='n'><feTurbulence type='fractalNoise' baseFrequency='${frequency}' numOctaves='${octaves}' stitchTiles='stitch'/>` +
    `<feColorMatrix values='0 0 0 0 ${r} 0 0 0 0 ${g} 0 0 0 0 ${b} 0 0 0 1 0'/></filter>` +
    `<rect width='100%' height='100%' filter='url(#n)'/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/** Media query ao vivo (falso no servidor). */
export function useMedia(query: string): boolean {
  const subscribe = useCallback(
    (cb: () => void) => {
      const m = window.matchMedia(query);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false);
}

/** dd/mm/aaaa (vazio se não houver data). */
export function formatDay(ms: number): string {
  if (!ms) return "";
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/** Id seguro para url(#...) dentro de SVG. */
export const svgId = (reactId: string) => reactId.replace(/[^a-zA-Z0-9_-]/g, "");

/**
 * Mesmo papel do useReducedMotion do framer-motion, mas sem quebrar a
 * hidratação: no servidor e na hidratação vale "falso"; logo depois, o valor
 * real. Peças montadas depois da carga (o normal aqui) já nascem com ele.
 */
export function useReducedMotionSafe(): boolean {
  return useMedia("(prefers-reduced-motion: reduce)");
}
