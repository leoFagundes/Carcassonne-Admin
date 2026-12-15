"use client";

import { useId } from "react";
import { motion } from "framer-motion";
import { EASE, svgId, useReducedMotionSafe } from "./shared";
import type { AchievementEmblem } from "@/achievements/catalog";

// Selo de cera bordô com uma torre ameiada em relevo dourado. Decorativo
// (aria-hidden): quem o usa como botão dá o aria-label no botão.
// As outras conquistas usam a mesma cera com outro emblema e outra cor.

/** Borda irregular da cera: círculo com ondulações fixas, suavizado. */
function waxEdge(): string {
  const n = 30;
  const pts = Array.from({ length: n }, (_, i) => {
    const t = (i / n) * Math.PI * 2;
    const r = 43 + 1.9 * Math.sin(3 * t + 0.5) + 1.2 * Math.sin(7 * t + 1.3) + 0.7 * Math.sin(13 * t + 2.1);
    return [50 + r * Math.cos(t), 50 + r * Math.sin(t)];
  });
  const mid = (a: number[], b: number[]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const f = (p: number[]) => `${p[0].toFixed(2)} ${p[1].toFixed(2)}`;
  let d = `M${f(mid(pts[n - 1], pts[0]))}`;
  for (let i = 0; i < n; i++) d += `Q${f(pts[i])} ${f(mid(pts[i], pts[(i + 1) % n]))}`;
  return `${d}Z`;
}

const EDGE = waxEdge();
// Torre: ameias, corpo levemente aberto para baixo, porta em arco e seteira (furos por evenodd)
const TOWER =
  "M36 38V31H40V35H42V31H46V35H48V31H52V35H54V31H58V35H60V31H64V38H61.5L63 68H54.5V61A4.5 4.5 0 0 0 45.5 61V68H37L38.5 38Z" +
  "M48.8 51V46A1.2 1.2 0 0 1 51.2 46V51Z";
const GROUND = "M36 70.5H64";
// Cobra em S: cauda embaixo à esquerda, cabeça em cima
const SNAKE_BODY = "M37 64C33 58 38 53 45 52C53 51 60 49 60 43C60 38 56 35.5 52 36.5";
const BRICKS = "M35 58H44.5V63.5H35ZM45.5 58H54.5V63.5H45.5ZM55.5 58H65V63.5H55.5ZM35 64.5H39.5V70H35ZM40.5 64.5H49.5V70H40.5ZM50.5 64.5H59.5V70H50.5ZM60.5 64.5H65V70H60.5Z";

/** Cores da cera: [claro, meio, escuro], poço [claro, escuro], borda [escura, clara]. */
const WAX: Record<AchievementEmblem, { wax: [string, string, string]; well: [string, string]; rim: [string, string]; shade: string }> = {
  torre: { wax: ["#a3333a", "#7a1f24", "#4a1015"], well: ["#84242b", "#5a151a"], rim: ["#36090d", "#c4545c"], shade: "#30080b" },
  cobra: { wax: ["#3f7d4c", "#265431", "#12301a"], well: ["#2d6139", "#1a3d22"], rim: ["#0b2010", "#62a86f"], shade: "#0b2010" },
  muro: { wax: ["#55658a", "#334063", "#1a2137"], well: ["#3b496b", "#242e47"], rim: ["#0e1322", "#7a8bb4"], shade: "#0e1322" },
  boia: { wax: ["#7a5296", "#4f3470", "#28183f"], well: ["#583c7e", "#372252"], rim: ["#1a0f2c", "#a283cc"], shade: "#1a0f2c" },
};

/** O desenho do emblema numa cor (pintado 3 vezes: sombra, luz e ouro). */
function Emblem({ kind, paint, shade }: { kind: AchievementEmblem; paint: string; shade: string }) {
  if (kind === "torre")
    return (
      <>
        <path d={TOWER} fillRule="evenodd" fill={paint} />
        <path d={GROUND} stroke={paint} strokeWidth="1.3" strokeLinecap="round" />
      </>
    );
  const snake = (
    <>
      <path d={SNAKE_BODY} fill="none" stroke={paint} strokeWidth="5.5" strokeLinecap="round" />
      <ellipse cx="49.5" cy="37" rx="5.2" ry="4.1" fill={paint} />
      <path d="M44.6 37H40.4M40.4 37L38.6 35.4M40.4 37L38.6 38.6" fill="none" stroke={paint} strokeWidth="1.1" strokeLinecap="round" />
      {paint !== shade && <circle cx="50.6" cy="35.7" r="0.95" fill={shade} />}
    </>
  );
  if (kind === "cobra") return snake;
  if (kind === "muro")
    return (
      <>
        <g transform="translate(50 45) scale(0.74) translate(-50 -50)">{snake}</g>
        <path d={BRICKS} fill={paint} />
      </>
    );
  // boia: anel com quatro faixas cortadas e a corda em volta
  return (
    <>
      <circle cx="50" cy="50" r="12.5" fill="none" stroke={paint} strokeWidth="7" />
      {paint !== shade && (
        <circle cx="50" cy="50" r="12.5" fill="none" stroke={shade} strokeOpacity="0.75" strokeWidth="7.4" strokeDasharray="6.6 13.03" strokeDashoffset="-6.5" />
      )}
      <circle cx="50" cy="50" r="20" fill="none" stroke={paint} strokeWidth="1.2" strokeDasharray="2.6 2" strokeLinecap="round" opacity="0.8" />
    </>
  );
}

export default function WaxSeal({ size, lit = false, className, emblem = "torre" }: { size: number; lit?: boolean; className?: string; emblem?: AchievementEmblem }) {
  const c = WAX[emblem];
  const reduce = useReducedMotionSafe();
  const id = svgId(useId());
  const ref = (name: string) => `url(#${name}${id})`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      aria-hidden="true"
      focusable="false"
      className={className}
      style={{
        overflow: "visible",
        filter: lit ? `drop-shadow(0 0 ${Math.max(2, size * 0.09).toFixed(1)}px rgba(230,197,107,0.5))` : undefined,
        transition: "filter 420ms cubic-bezier(0.22,1,0.36,1)",
      }}
    >
      <defs>
        <radialGradient id={`wax${id}`} cx="36%" cy="30%" r="78%">
          <stop offset="0" stopColor={c.wax[0]} />
          <stop offset="0.55" stopColor={c.wax[1]} />
          <stop offset="1" stopColor={c.wax[2]} />
        </radialGradient>
        <radialGradient id={`well${id}`} cx="58%" cy="62%" r="72%">
          <stop offset="0" stopColor={c.well[0]} />
          <stop offset="1" stopColor={c.well[1]} />
        </radialGradient>
        <linearGradient id={`rim${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={c.rim[0]} stopOpacity="0.9" />
          <stop offset="1" stopColor={c.rim[1]} stopOpacity="0.65" />
        </linearGradient>
        <linearGradient id={`gold${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f4de98" />
          <stop offset="0.5" stopColor="#e6c56b" />
          <stop offset="1" stopColor="#b48c39" />
        </linearGradient>
        <linearGradient id={`sheen${id}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff3cf" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fff3cf" stopOpacity="0.42" />
          <stop offset="1" stopColor="#fff3cf" stopOpacity="0" />
        </linearGradient>
        <clipPath id={`clip${id}`}>
          <path d={EDGE} />
        </clipPath>
      </defs>

      {/* espessura da cera */}
      <path d={EDGE} transform="translate(1.2 2.2)" fill="rgba(0,0,0,0.38)" />
      <path d={EDGE} fill={ref("wax")} />
      {/* poço prensado pelo sinete */}
      <circle cx="50" cy="50" r="31" fill={ref("well")} />
      <circle cx="50" cy="50" r="31" fill="none" stroke={ref("rim")} strokeWidth="2.4" />
      <circle cx="50" cy="50" r="27" fill="none" stroke="#e6c56b" strokeOpacity="0.32" strokeWidth="1" strokeDasharray="0.01 2.45" strokeLinecap="round" />

      {/* emblema em relevo: sombra, luz e o ouro */}
      <g opacity="0.85">
        <g opacity="0.85" transform="translate(0.6 0.9)">
          <Emblem kind={emblem} paint={c.shade} shade={c.shade} />
        </g>
        <g opacity="0.3" transform="translate(-0.4 -0.5)">
          <Emblem kind={emblem} paint="#fff0c4" shade={c.shade} />
        </g>
        <Emblem kind={emblem} paint={ref("gold")} shade={c.shade} />
      </g>

      {/* brilho da cera */}
      <ellipse cx="34" cy="26" rx="13" ry="5.5" transform="rotate(-32 34 26)" fill="#fff" opacity="0.08" />

      {/* aceso: um reflexo diagonal atravessa o selo a cada ~6 s */}
      {lit && !reduce && (
        <g clipPath={ref("clip")}>
          <g transform="rotate(24 50 50)">
            <motion.rect
              y="-30"
              width="26"
              height="160"
              fill={ref("sheen")}
              initial={{ x: -70 }}
              animate={{ x: 150 }}
              transition={{ duration: 1.4, ease: EASE, repeat: Infinity, repeatDelay: 4.6, delay: 1.2 }}
            />
          </g>
        </g>
      )}
    </svg>
  );
}
