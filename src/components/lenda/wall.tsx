"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { motion } from "framer-motion";
import type { WallStone } from "@/lenda/core";
import { layoutWall, unitsFor, type WallPiece, type WallVariant } from "@/lenda/wallLayout";
import { DURATION, EASE, ENGRAVED, formatDay, grain, LendaFont, SETTLE, useReducedMotionSafe } from "./shared";

// A Muralha: fiadas de pedra com juntas desencontradas, ameias no alto.
// Fica em primeiro plano, contra a luz da cena: pedra escura e quente, com o
// sol (do alto, à esquerda) só na quina de cima de cada pedra; ameias altas
// com vãos por onde a paisagem aparece; tufos de musgo no parapeito.
// Pedras gravadas (mais novas primeiro) com o nome em Cinzel dourado baixo;
// vazias completam a fiada. "login" = uma faixa de 2 fiadas; "full" = a
// muralha inteira. A pedra solta (opcional) é um botão levemente torto que
// desliza ao ser aberto. Pedra nova chegando ao vivo assenta com mola.

const TONES = ["#2e2620", "#332a22", "#2a231d", "#362c24", "#30271f"];
const JOINT = "linear-gradient(rgba(230,197,107,0.07), rgba(230,197,107,0.07)), #120f0c";
const GRIT = grain(0.9, 2, [255, 240, 215]);
// Sol na quina de cima (e um fio na esquerda); a base afunda na sombra
const FACE_SHADOW = "inset 0 1px 0 rgba(255,214,150,0.13), inset 1px 0 0 rgba(255,220,170,0.04), inset 0 -2px 3px rgba(0,0,0,0.4)";
// Pedra das ameias e do parapeito: a luz bate mais forte em cima
const LIT_TOP = "linear-gradient(180deg, rgba(255,210,140,0.16), rgba(255,210,140,0.05) 4px, rgba(0,0,0,0) 45%, rgba(0,0,0,0.32))";
const LIT_SIDE = "linear-gradient(90deg, rgba(255,220,170,0.07), rgba(0,0,0,0) 45%, rgba(0,0,0,0.28))";

/** Tufo de mato/musgo (folhas finas, ponta acesa pelo sol). */
function Tuft({ size, flip, className }: { size: number; flip?: boolean; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 14" width={size} height={(size * 14) / 24} className={className} style={flip ? { transform: "scaleX(-1)" } : undefined}>
      <defs>
        <linearGradient id="lenda-tuft" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#2c3518" />
          <stop offset="0.65" stopColor="#56652c" />
          <stop offset="1" stopColor="#8f9b4c" />
        </linearGradient>
      </defs>
      <path
        fill="url(#lenda-tuft)"
        d="M1 14 C3 9 4 6 3 2 C6 6 7 9 7 14 Z M5 14 C7 8 9 5 11 0 C11 5 11 9 10 14 Z M9 14 C11 9 13 6 17 3 C15 7 14 10 14 14 Z M13 14 C15 10 18 8 22 7 C19 10 18 12 18 14 Z M16 14 C18 11 20 10 23 11 C21 12 20 13 20 14 Z"
      />
    </svg>
  );
}

/** Hera pendurada do parapeito: caule que serpenteia e folhas de três pontas, acesas na borda. */
const IVY_LEAVES: [number, number, number, number][] = [
  // x, y, tamanho, giro
  [7, 6, 5.5, -30], [13, 11, 4.5, 25], [5, 17, 6, -50], [12, 24, 5, 15], [6, 31, 4.5, -20], [11, 38, 5.5, 35], [5, 45, 4, -40], [10, 52, 4.5, 10], [7, 59, 3.5, -15],
];
function Ivy({ length, flip, className }: { length: number; flip?: boolean; className?: string }) {
  const leaves = IVY_LEAVES.filter(([, y]) => y <= length - 2);
  return (
    <svg aria-hidden="true" viewBox={`0 0 18 ${length}`} width={18 * 1.6} height={length * 1.6} className={className} style={flip ? { transform: "scaleX(-1)" } : undefined}>
      <defs>
        <linearGradient id="lenda-ivy" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6b7d36" />
          <stop offset="0.5" stopColor="#40501f" />
          <stop offset="1" stopColor="#263015" />
        </linearGradient>
      </defs>
      <path d={`M9 0 C5 ${length * 0.15} 13 ${length * 0.3} 8 ${length * 0.48} S11 ${length * 0.8} 8 ${length - 1}`} fill="none" stroke="#3a3420" strokeWidth="0.8" strokeLinecap="round" />
      {leaves.map(([x, y, size, rot], i) => (
        <path
          key={i}
          transform={`translate(${x} ${y}) rotate(${rot}) scale(${size / 6})`}
          d="M0 3 C-2 2 -4 1 -3.5 -1 C-2.5 -0.5 -1.5 -1 -1 -3 C0 -2 1 -2 1.2 -3.2 C1.8 -1.2 3 -0.6 3.8 -1 C4 1 2 2 0 3 Z"
          fill="url(#lenda-ivy)"
          stroke="rgba(176,186,96,0.35)"
          strokeWidth="0.35"
        />
      ))}
    </svg>
  );
}

/** Ameias: blocos altos com vãos (a cena aparece entre eles) e o parapeito embaixo. */
function Battlements({ width }: { width: number }) {
  const n = Math.max(5, Math.round(width / 84));
  return (
    <div aria-hidden="true" className="relative">
      <div className="grid h-7 items-end sm:h-9" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
        {Array.from({ length: n }, (_, i) => (
          <div key={i} className="relative flex h-full items-end justify-center">
            <div
              className="relative h-full w-[58%]"
              style={{
                background: `${LIT_TOP}, ${LIT_SIDE}, ${TONES[(i * 3) % TONES.length]}`,
                borderRadius: "1px 2px 0 0",
                boxShadow: "inset 0 -6px 8px -4px rgba(0,0,0,0.45), 2px 0 3px -1px rgba(0,0,0,0.5)",
              }}
            >
              {/* capa: laje um pouco mais larga, com a quina no sol */}
              <span
                className="absolute -inset-x-[2px] top-0 h-[5px] rounded-[1px]"
                style={{ background: `linear-gradient(180deg, rgba(255,214,150,0.28), rgba(255,214,150,0.06) 2px, rgba(0,0,0,0.3)), ${TONES[3]}`, boxShadow: "0 2px 2px -1px rgba(0,0,0,0.6)" }}
              />
              {/* juntas: uma fiada no meio e uma vertical desencontrada */}
              <span className="absolute inset-x-0 top-[52%] h-px bg-black/50" />
              <span className="absolute top-[52%] bottom-0 w-px bg-black/40" style={{ left: `${30 + ((i * 37) % 40)}%` }} />
              {/* seteira em algumas ameias */}
              {i % 3 === 0 && (
                <span
                  className="absolute left-1/2 top-[22%] h-[46%] w-[3px] -translate-x-1/2 rounded-full"
                  style={{ background: "linear-gradient(180deg, #050403, #0d0a08)", boxShadow: "1px 0 0 rgba(255,214,150,0.1), -1px 0 0 rgba(0,0,0,0.4)" }}
                />
              )}
              {i % 3 === 1 && <Tuft size={16} className="absolute -top-[9px] left-0.5" />}
            </div>
            {i % 4 === 2 && i < n - 1 && <Tuft size={20} flip className="absolute bottom-0 right-0 translate-x-1/2" />}
          </div>
        ))}
      </div>
      {/* parapeito: a quina que pega o sol */}
      <div
        className="relative z-[2] h-[6px]"
        style={{
          background: `linear-gradient(180deg, rgba(255,210,140,0.22), rgba(255,210,140,0.06) 2px, rgba(0,0,0,0.35)), ${TONES[1]}`,
          boxShadow: "0 2px 3px rgba(0,0,0,0.55)",
        }}
      />
    </div>
  );
}

const svg = (body: string) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 20' preserveAspectRatio='none'>${body}</svg>`)}")`;
// Trinca: o risco escuro e, logo abaixo, o fio que pega luz
const CRACKS = [
  svg("<path d='M1 5 L9 8 L13 7 L18 12 L25 11 L29 15' fill='none' stroke='rgba(0,0,0,0.6)' stroke-width='0.7'/><path d='M1 5.8 L9 8.8 L13 7.8 L18 12.8 L25 11.8' fill='none' stroke='rgba(255,214,150,0.09)' stroke-width='0.5'/><path d='M13 7 L15 3' fill='none' stroke='rgba(0,0,0,0.5)' stroke-width='0.5'/>"),
  svg("<path d='M39 3 L32 6 L30 10 L24 12 L22 17' fill='none' stroke='rgba(0,0,0,0.6)' stroke-width='0.7'/><path d='M39 3.8 L32 6.8 L30 10.8 L24 12.8' fill='none' stroke='rgba(255,214,150,0.08)' stroke-width='0.5'/>"),
];

/** Marcas do tempo nas pedras vazias (as gravadas ficam limpas, para o nome): musgo na base, escorrido, trinca, lasca. */
function weather(seed: number): string[] {
  const out: string[] = [];
  const x = 15 + ((seed >>> 3) % 70);
  if (seed % 4 === 0) out.push(`radial-gradient(ellipse 55% 38% at ${x}% 104%, rgba(92,108,46,0.32), rgba(70,84,34,0.12) 55%, rgba(0,0,0,0) 72%)`);
  if (seed % 5 === 1) out.push(`radial-gradient(ellipse 22% 30% at ${100 - x}% -6%, rgba(104,120,52,0.28), rgba(0,0,0,0) 70%)`);
  if (seed % 6 === 2) out.push(`linear-gradient(90deg, rgba(0,0,0,0) ${x}%, rgba(0,0,0,0.16) ${x + 2}%, rgba(0,0,0,0.05) ${x + 5}%, rgba(0,0,0,0) ${x + 8}%)`);
  if (seed % 7 === 3) out.push(`${CRACKS[(seed >>> 9) % CRACKS.length]} no-repeat ${x}% 40% / 58% 80%`);
  if (seed % 9 === 5) out.push(`radial-gradient(circle at ${x}% 0%, rgba(0,0,0,0.45) 0 5px, rgba(0,0,0,0) 6px)`);
  return out;
}

/** Cara da pedra a partir da semente: tom, cantos e assentamento um pouco irregulares. */
function face(seed: number, uneven = true, weathered = false): CSSProperties {
  const r = (shift: number) => 2 + ((seed >>> shift) % 5);
  return {
    background: [...(weathered ? weather(seed) : []), `linear-gradient(${172 + (seed % 14)}deg, rgba(255,240,215,0.045), rgba(0,0,0,0) 42%, rgba(0,0,0,0.24))`, TONES[seed % TONES.length]].join(", "),
    borderRadius: `${r(2)}px ${r(5)}px ${r(8)}px ${r(11)}px / ${r(14)}px ${r(17)}px ${r(20)}px ${r(23)}px`,
    marginTop: uneven ? (seed >>> 26) % 2 : 0,
    marginBottom: uneven ? (seed >>> 28) % 2 : 0,
    boxShadow: FACE_SHADOW,
  };
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1200);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

// Luz quente que vaza do vão: com a pedra torta, só um fio aparece nos cantos;
// com a pedra deslizada, a fresta inteira.
const SEAM = "radial-gradient(ellipse 120% 140% at 50% 50%, rgba(255,212,140,0.3), rgba(255,200,120,0.14) 70%)";

function LooseStone({
  piece,
  label,
  onOpen,
  open,
  reduce,
}: {
  piece: WallPiece;
  label: string;
  onOpen: () => void;
  open?: boolean;
  reduce: boolean;
}) {
  const [slidLocal, setSlid] = useState(false);
  // Com `open`, quem chama decide (a pedra volta ao lugar quando o que ela abriu fecha)
  const slid = open ?? slidLocal;
  return (
    <div className="relative" style={{ gridColumn: `span ${piece.span}` }}>
      {/* o vão atrás da pedra */}
      <div aria-hidden="true" className="absolute inset-0 overflow-hidden rounded-[3px] bg-[#0b0908] shadow-[inset_0_2px_6px_rgba(0,0,0,0.9)]">
        <motion.div
          className="absolute inset-0"
          style={{ background: SEAM }}
          initial={false}
          animate={{ opacity: slid ? 1 : 0.9 }}
          transition={reduce ? { duration: DURATION.reduced } : { duration: DURATION.base, ease: EASE }}
        />
      </div>
      <motion.button
        type="button"
        aria-label={label}
        onClick={() => {
          setSlid(true);
          onOpen();
        }}
        className="absolute inset-0 z-[1] cursor-pointer outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-gold"
        style={{ ...face(piece.seed, false), boxShadow: `${FACE_SHADOW}, 0 3px 6px -2px rgba(0,0,0,0.7)` }}
        initial={false}
        animate={slid && !reduce ? { x: 7, y: -1, rotate: 0.6 } : { x: 0, y: 0, rotate: 2.5 }}
        whileHover={slid || reduce ? undefined : { rotate: 3.4, y: -1 }}
        transition={reduce ? { duration: 0 } : SETTLE}
      />
    </div>
  );
}

export default function Wall({
  stones,
  variant,
  looseStone,
}: {
  /** null = ainda carregando: fiadas vazias, sem animação. */
  stones: WallStone[] | null;
  variant: WallVariant;
  /** `open` (opcional) controla a pedra: aberta = deslizada; sem ele, fica deslizada depois do clique. */
  looseStone?: { label: string; onOpen: () => void; open?: boolean };
}) {
  const reduce = useReducedMotionSafe();
  const [ref, width] = useWidth();
  const units = unitsFor(width);
  const hasLoose = !!looseStone;
  const courses = useMemo(() => layoutWall(stones ?? [], units, variant, hasLoose), [stones, units, variant, hasLoose]);

  // A primeira lista que chega é a base (nada anima); só as pedras que
  // aparecem depois dela assentam com mola.
  const known = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (stones) known.current = new Set(stones.map((s) => s.id));
  }, [stones]);
  const isNew = (id: string) => known.current !== null && !known.current.has(id);

  return (
    <section aria-label="Muralha" className="relative w-full select-none overflow-x-clip">
      <LendaFont />

      <Battlements width={width} />

      <div
        ref={ref}
        className="relative flex flex-col gap-[3px] p-[3px]"
        style={{ background: JOINT, boxShadow: "inset 0 0 40px rgba(0,0,0,0.5)" }}
      >
        {courses.map((course) => (
          <div
            key={course.key}
            className="grid gap-[3px]"
            style={{ gridTemplateColumns: `repeat(${units}, minmax(0, 1fr))`, height: course.height }}
          >
            {course.pieces.map((piece) => {
              if (piece.kind === "loose") {
                return looseStone ? <LooseStone key="loose" piece={piece} label={looseStone.label} onOpen={looseStone.onOpen} open={looseStone.open} reduce={reduce} /> : null;
              }
              if (piece.kind === "empty") {
                return <div key={piece.key} aria-hidden="true" style={{ ...face(piece.seed, true, true), gridColumn: `span ${piece.span}` }} />;
              }
              const { stone } = piece;
              const day = formatDay(stone.solvedAt);
              const fresh = isNew(stone.id);
              return (
                <motion.div
                  key={stone.id}
                  title={day ? `${stone.name} · ${day}` : stone.name}
                  className="flex min-w-0 items-center justify-center overflow-hidden px-2"
                  style={{ ...face(piece.seed), gridColumn: `span ${piece.span}`, boxShadow: `${FACE_SHADOW}, inset 0 0 18px rgba(230,197,107,0.035)` }}
                  initial={fresh ? (reduce ? { opacity: 0 } : { opacity: 0, y: -14, scale: 1.04 }) : false}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={reduce ? { duration: DURATION.reduced } : SETTLE}
                >
                  <span
                    className="font-cinzel line-clamp-2 break-words text-center text-[10px] font-semibold uppercase leading-[1.25] tracking-[0.12em] sm:text-[11px]"
                    style={ENGRAVED}
                  >
                    {stone.name}
                  </span>
                  {day && <span className="sr-only">, gravado em {day}</span>}
                </motion.div>
              );
            })}
          </div>
        ))}

        {/* grão da pedra */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ backgroundImage: GRIT, opacity: 0.07 }} />
        {/* hera nas pontas (longe do meio, onde ficam os nomes) */}
        <Ivy length={44} className="pointer-events-none absolute left-[3%] top-0 z-[2] opacity-90" />
        {width > 900 && <Ivy length={34} flip className="pointer-events-none absolute right-[2.5%] top-0 z-[2] opacity-90" />}
        {/* luz da cena: mais quente no alto e à esquerda, a base afunda na sombra */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{ background: "linear-gradient(180deg, rgba(255,200,130,0.05), rgba(0,0,0,0) 40%, rgba(0,0,0,0.3)), linear-gradient(100deg, rgba(255,215,160,0.045), rgba(0,0,0,0) 45%)" }}
        />
      </div>
    </section>
  );
}
