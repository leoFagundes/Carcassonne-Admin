"use client";

import { useEffect, useId, useState, type KeyboardEvent } from "react";
import { AnimatePresence, animate, motion, useMotionValue } from "framer-motion";
import { DURATION, EASE, INK, INK_GOLD, SETTLE, svgId, useMedia, useReducedMotionSafe } from "./shared";

// Página de letras do caderno (capítulo 4). Com o selo achado, vem junto um
// marcador de couro furado: arrasta-se por cima da página e encaixa nas casas;
// pelos furos, só algumas letras aparecem. Setas do teclado também o movem.

const MARK = 5;

function Bookmark({
  holes,
  cell,
  rows,
  cols,
}: {
  holes: [number, number][];
  cell: number;
  rows: number;
  cols: number;
}) {
  const reduce = useReducedMotionSafe();
  const maxR = Math.max(0, rows - MARK);
  const maxC = Math.max(0, cols - MARK);
  const [pos, setPos] = useState({ r: 0, c: 0 });
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const id = svgId(useId());

  // Mudou o tamanho da casa (girou o celular): reposiciona sem animar
  useEffect(() => {
    x.jump(pos.c * cell);
    y.jump(pos.r * cell);
  }, [cell]);

  const snapTo = (r: number, c: number) => {
    const next = { r: Math.min(maxR, Math.max(0, r)), c: Math.min(maxC, Math.max(0, c)) };
    setPos(next);
    const t = reduce ? { duration: 0 } : SETTLE;
    animate(x, next.c * cell, t);
    animate(y, next.r * cell, t);
  };

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const d: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    const step = d[e.key];
    if (!step) return;
    e.preventDefault();
    snapTo(pos.r + step[0], pos.c + step[1]);
  };

  const isHole = (r: number, c: number) => holes.some(([hr, hc]) => hr === r && hc === c);

  return (
    <motion.div
      role="slider"
      tabIndex={0}
      aria-label="Marcador furado"
      aria-valuetext={`Linha ${pos.r + 1}, coluna ${pos.c + 1}`}
      aria-valuenow={pos.r * (maxC + 1) + pos.c}
      aria-valuemin={0}
      aria-valuemax={(maxR + 1) * (maxC + 1) - 1}
      onKeyDown={onKey}
      className="absolute left-0 top-0 cursor-grab touch-none outline-hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-[#7d5408] active:cursor-grabbing"
      style={{ x, y, width: MARK * cell, height: MARK * cell }}
      initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 1.08, rotate: -3 }}
      animate={{ opacity: 1, scale: 1, rotate: 0 }}
      exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 1.05, rotate: 2 }}
      transition={reduce ? { duration: DURATION.reduced } : { duration: DURATION.base, ease: EASE }}
      whileDrag={reduce ? undefined : { scale: 1.03, filter: "drop-shadow(0 14px 14px rgba(0,0,0,0.45))" }}
      drag
      dragMomentum={false}
      dragElastic={0.08}
      dragConstraints={{ left: 0, top: 0, right: maxC * cell, bottom: maxR * cell }}
      onDragEnd={() => snapTo(Math.round(y.get() / cell), Math.round(x.get() / cell))}
    >
      {/* couro: casas cheias tapam as letras, os furos deixam ver */}
      <svg width={MARK * cell} height={MARK * cell} className="block" style={{ filter: "drop-shadow(0 6px 8px rgba(0,0,0,0.35))" }}>
        <defs>
          <mask id={`${id}m`}>
            <rect width="100%" height="100%" rx={6} fill="white" />
            {holes.map(([r, c]) => (
              <rect
                key={`${r},${c}`}
                x={c * cell + cell * 0.12}
                y={r * cell + cell * 0.12}
                width={cell * 0.76}
                height={cell * 0.76}
                rx={cell * 0.2}
                fill="black"
              />
            ))}
          </mask>
          <linearGradient id={`${id}c`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#7a2a1e" />
            <stop offset="0.55" stopColor="#5c1d15" />
            <stop offset="1" stopColor="#3f130e" />
          </linearGradient>
          <filter id={`${id}g`}>
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="4" />
            <feColorMatrix values="0 0 0 0 0.2  0 0 0 0 0.08  0 0 0 0 0.04  0 0 0 0.35 0" />
            <feComposite in2="SourceGraphic" operator="in" />
          </filter>
        </defs>
        <g mask={`url(#${id}m)`}>
          <rect width="100%" height="100%" rx={6} fill={`url(#${id}c)`} />
          <rect width="100%" height="100%" rx={6} fill="#000" filter={`url(#${id}g)`} />
          {/* costura dourada a 4 px da borda */}
          <rect x={4} y={4} width={MARK * cell - 8} height={MARK * cell - 8} rx={4} fill="none" stroke="#c9a85c" strokeOpacity={0.55} strokeWidth={1} strokeDasharray="3 3" />
        </g>
        {/* borda dos furos: o couro tem espessura */}
        {Array.from({ length: MARK * MARK }, (_, i) => {
          const r = Math.floor(i / MARK);
          const c = i % MARK;
          if (!isHole(r, c)) return null;
          return (
            <rect
              key={i}
              x={c * cell + cell * 0.12}
              y={r * cell + cell * 0.12}
              width={cell * 0.76}
              height={cell * 0.76}
              rx={cell * 0.2}
              fill="none"
              stroke="#2a0c08"
              strokeOpacity={0.7}
              strokeWidth={1.5}
            />
          );
        })}
      </svg>
    </motion.div>
  );
}

export default function LetterGrid({ rows, holes }: { rows: string[]; holes: [number, number][] | null }) {
  const wide = useMedia("(min-width: 640px)");
  const cell = wide ? 40 : 31;
  const cols = Math.max(...rows.map((r) => [...r].length));
  const [placed, setPlaced] = useState(true);

  return (
    <div className="my-2 flex flex-col items-center gap-3">
      <div
        className="relative rounded-[3px] p-2"
        style={{ boxShadow: "inset 0 0 0 1px rgba(122,84,24,0.35)", background: "rgba(122,84,24,0.05)" }}
      >
        <div className="relative" style={{ width: cols * cell, height: rows.length * cell }}>
          {rows.map((row, r) =>
            [...row].map((ch, c) => (
              <span
                key={`${r},${c}`}
                aria-hidden="true"
                className="font-cinzel absolute flex items-center justify-center font-semibold"
                style={{
                  left: c * cell,
                  top: r * cell,
                  width: cell,
                  height: cell,
                  fontSize: cell * 0.5,
                  color: INK,
                  // linhas finas do caderno
                  boxShadow: "inset -0.5px -0.5px 0 rgba(122,84,24,0.18)",
                }}
              >
                {ch}
              </span>
            )),
          )}
          <p className="sr-only">{rows.join(" / ")}</p>
          <AnimatePresence>
            {holes && placed && <Bookmark key="marcador" holes={holes} cell={cell} rows={rows.length} cols={cols} />}
          </AnimatePresence>
        </div>
      </div>
      {holes && (
        <button
          type="button"
          onClick={() => setPlaced((p) => !p)}
          className="lenda-serif cursor-pointer text-[12.5px] italic underline decoration-1 underline-offset-2 opacity-80 hover:opacity-100 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[#7d5408]"
          style={{ color: INK_GOLD }}
        >
          {placed ? "Tirar o marcador da página" : "Pôr o marcador na página"}
        </button>
      )}
    </div>
  );
}
