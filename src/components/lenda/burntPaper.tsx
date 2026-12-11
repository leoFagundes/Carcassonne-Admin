"use client";

import { useId, type CSSProperties } from "react";
import { grain } from "./shared";

// Papel antigo de borda queimada, por trás do conteúdo (que fica nítido):
// a forma do papel passa por um ruído que rasga a borda; a queimadura
// (escura na beirada, tostada logo dentro) acompanha esse contorno. Por
// dentro: fibra, manchas, pontos de mofo e cantos chamuscados. Cada `seed`
// dá uma borda diferente.

const BASE = "linear-gradient(180deg, #efe3c6 0%, #e7d8b6 55%, #dcc89f 100%)";
const FIBER = grain(0.85, 3, [90, 60, 20]);
const MOTTLE = grain(0.012, 3, [120, 74, 24]);

/** Manchas e chamuscados por dentro do papel (posições variam com a semente). */
function stains(seed: number): string {
  const p = (shift: number, min: number, span: number) => min + ((seed >>> shift) % span);
  return [
    // cantos chamuscados
    `radial-gradient(ellipse 34% 26% at 0% 0%, rgba(60,30,8,0.42), rgba(120,70,20,0.18) 45%, rgba(0,0,0,0) 72%)`,
    `radial-gradient(ellipse 30% 22% at 100% ${p(3, 0, 12)}%, rgba(60,30,8,0.36), rgba(120,70,20,0.15) 45%, rgba(0,0,0,0) 72%)`,
    `radial-gradient(ellipse 26% 20% at ${p(5, 0, 10)}% 100%, rgba(60,30,8,0.4), rgba(120,70,20,0.16) 45%, rgba(0,0,0,0) 72%)`,
    `radial-gradient(ellipse 36% 24% at 100% 100%, rgba(60,30,8,0.46), rgba(120,70,20,0.2) 45%, rgba(0,0,0,0) 72%)`,
    // água que secou e deixou a borda da mancha
    `radial-gradient(circle at ${p(7, 62, 26)}% ${p(11, 18, 30)}%, rgba(0,0,0,0) 46px, rgba(130,84,30,0.12) 49px, rgba(130,84,30,0.04) 54px, rgba(0,0,0,0) 58px)`,
    `radial-gradient(ellipse 22% 14% at ${p(13, 12, 30)}% ${p(17, 55, 30)}%, rgba(150,100,40,0.1), rgba(0,0,0,0) 70%)`,
    // pontinhos de mofo
    `radial-gradient(circle at ${p(19, 20, 60)}% ${p(23, 10, 80)}%, rgba(120,72,22,0.22) 0 1.5px, rgba(0,0,0,0) 2.5px)`,
    `radial-gradient(circle at ${p(21, 10, 80)}% ${p(25, 30, 60)}%, rgba(120,72,22,0.18) 0 1px, rgba(0,0,0,0) 2px)`,
    `radial-gradient(circle at ${p(9, 40, 50)}% ${p(15, 60, 35)}%, rgba(120,72,22,0.2) 0 1.2px, rgba(0,0,0,0) 2.2px)`,
    BASE,
  ].join(", ");
}

export default function BurntPaper({
  seed = 7,
  edge = 10,
  ragged = 16,
  className = "",
  style,
}: {
  /** Muda o desenho da borda e das manchas. */
  seed?: number;
  /** Folga (px) entre a caixa e o papel: a borda rasgada cabe dentro dela. */
  edge?: number;
  /** Quanto a borda rasga (px). */
  ragged?: number;
  className?: string;
  style?: CSSProperties;
}) {
  const id = `lenda-burn-${useId().replace(/[^a-zA-Z0-9-]/g, "")}`;
  const burn = Math.max(4, ragged * 0.55);
  return (
    <div aria-hidden="true" className={`pointer-events-none absolute ${className}`} style={{ inset: edge, ...style }}>
      <svg width="0" height="0" className="absolute">
        <filter id={id} x="-4%" y="-4%" width="108%" height="108%" colorInterpolationFilters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency="0.022 0.03" numOctaves="4" seed={seed} result="noise" />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale={ragged} xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </svg>
      <div
        className="absolute inset-0"
        style={{
          filter: `url(#${id})`,
          background: stains(seed * 2654435761),
          // beirada carbonizada → tostado → papel
          boxShadow: [
            "inset 0 0 0 1.5px rgba(28,14,4,0.92)",
            `inset 0 0 ${burn * 0.6}px ${burn * 0.35}px rgba(40,20,5,0.85)`,
            `inset 0 0 ${burn * 2.2}px ${burn * 0.7}px rgba(96,52,14,0.5)`,
            `inset 0 0 ${burn * 6}px rgba(130,80,25,0.28)`,
          ].join(", "),
        }}
      >
        <div className="absolute inset-0" style={{ backgroundImage: FIBER, opacity: 0.09 }} />
        <div className="absolute inset-0" style={{ backgroundImage: MOTTLE, backgroundSize: "520px 520px", opacity: 0.1 }} />
      </div>
    </div>
  );
}
