"use client";

import { useMemo, type CSSProperties } from "react";
import { seededRandom } from "./ornaments";

/**
 * Acabamento da cena (por cima do cenário, atrás do conteúdo): cantos mais
 * escuros, um véu suave atrás da coluna de conteúdo — a decoração fica nas
 * bordas e a leitura no meio — e um granulado leve que tira o aspecto
 * "chapado" dos degradês.
 */
export function Atmosphere() {
  return (
    <>
      <div className="st-atmo st-atmo-veil" />
      <div className="st-atmo st-atmo-vignette" />
      <div className="st-atmo st-atmo-grain" />
    </>
  );
}

/**
 * Céu estrelado bem discreto (temas noturnos): estrelinhas fixas, algumas
 * cintilando devagar. `count` por 1000 px de largura.
 */
export function Starfield({ width, count = 60, color = "#fff6dc" }: { width: number; count?: number; color?: string }) {
  const stars = useMemo(() => {
    if (width <= 0) return [];
    const rnd = seededRandom(91 + Math.round(width / 60));
    const n = Math.round((width / 1000) * count);
    return Array.from({ length: n }, (_, i) => ({
      x: rnd() * 100,
      // Mais estrelas no alto do céu
      y: Math.pow(rnd(), 1.6) * 62,
      r: 0.5 + Math.pow(rnd(), 3) * 1.4,
      o: 0.25 + rnd() * 0.6,
      twinkle: rnd() < 0.3,
      delay: -(i % 9) * 0.8,
    }));
  }, [width, count]);
  return (
    <div className="st-stars" aria-hidden="true">
      {stars.map((s, i) => (
        <span
          key={i}
          className={s.twinkle ? "st-star-dot st-star-twinkle" : "st-star-dot"}
          style={
            {
              left: `${s.x}%`,
              top: `${s.y}%`,
              width: s.r * 2,
              height: s.r * 2,
              opacity: s.o,
              background: color,
              boxShadow: s.r > 1.2 ? `0 0 ${s.r * 4}px ${color}` : undefined,
              animationDelay: `${s.delay}s`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}

/**
 * Estrela brilhante (estrela-guia, estrela do Réveillon...): núcleo com halo
 * e raios finos em cruz, pulsando devagar.
 */
export function RadiantStar({ color = "#fff3c4", className = "", style }: { color?: string; className?: string; style?: CSSProperties }) {
  return (
    <div data-st-hero className={`st-radiant ${className}`} style={{ ...style, ["--st-radiant" as string]: color }} aria-hidden="true">
      <span className="st-radiant-halo" />
      <span className="st-radiant-ray st-radiant-ray-v" />
      <span className="st-radiant-ray st-radiant-ray-h" />
      <span className="st-radiant-ray st-radiant-ray-d1" />
      <span className="st-radiant-ray st-radiant-ray-d2" />
      <span className="st-radiant-core" />
    </div>
  );
}

/**
 * Lua cheia com halo e crateras suaves (Halloween, Namorados...). `cloud`:
 * uma nuvem macia passa devagar na frente.
 */
export function GlowMoon({
  tint = "#ffe6b0",
  glow = "rgba(255, 190, 110, 0.35)",
  cloud = true,
  className = "",
  style,
}: {
  tint?: string;
  glow?: string;
  cloud?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <div data-st-hero className={`st-glowmoon ${className}`} style={{ ...style, ["--st-moon" as string]: tint, ["--st-moon-glow" as string]: glow }} aria-hidden="true">
      <span className="st-glowmoon-halo" />
      <span className="st-glowmoon-disc" />
      {cloud && (
        <span className="st-glowmoon-cloud">
          <span />
          <span />
          <span />
        </span>
      )}
    </div>
  );
}
