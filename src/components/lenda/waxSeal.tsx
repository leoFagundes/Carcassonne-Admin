"use client";

import { useId } from "react";
import { motion } from "framer-motion";
import { EASE, svgId, useReducedMotionSafe } from "./shared";

// Selo de cera bordô com uma torre ameiada em relevo dourado. Decorativo
// (aria-hidden): quem o usa como botão dá o aria-label no botão.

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

export default function WaxSeal({ size, lit = false, className }: { size: number; lit?: boolean; className?: string }) {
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
          <stop offset="0" stopColor="#a3333a" />
          <stop offset="0.55" stopColor="#7a1f24" />
          <stop offset="1" stopColor="#4a1015" />
        </radialGradient>
        <radialGradient id={`well${id}`} cx="58%" cy="62%" r="72%">
          <stop offset="0" stopColor="#84242b" />
          <stop offset="1" stopColor="#5a151a" />
        </radialGradient>
        <linearGradient id={`rim${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#36090d" stopOpacity="0.9" />
          <stop offset="1" stopColor="#c4545c" stopOpacity="0.65" />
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

      {/* torre em relevo: sombra, luz e o ouro */}
      <g opacity="0.85">
        <path d={TOWER} fillRule="evenodd" fill="#30080b" opacity="0.85" transform="translate(0.6 0.9)" />
        <path d={TOWER} fillRule="evenodd" fill="#fff0c4" opacity="0.3" transform="translate(-0.4 -0.5)" />
        <path d={TOWER} fillRule="evenodd" fill={ref("gold")} />
        <path d={GROUND} stroke="#30080b" strokeWidth="1.3" strokeLinecap="round" opacity="0.85" transform="translate(0.6 0.9)" />
        <path d={GROUND} stroke={ref("gold")} strokeWidth="1.3" strokeLinecap="round" />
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
