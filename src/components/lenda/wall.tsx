"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { motion } from "framer-motion";
import type { WallStone } from "@/lenda/core";
import { layoutWall, unitsFor, type WallPiece, type WallVariant } from "@/lenda/wallLayout";
import { DURATION, ENGRAVED, formatDay, grain, LendaFont, SETTLE, useReducedMotionSafe } from "./shared";

// A Muralha: fiadas de pedra com juntas desencontradas, ameias no alto.
// Pedras gravadas (mais novas primeiro) com o nome em Cinzel dourado baixo;
// vazias completam a fiada. "login" = uma faixa de 2 fiadas; "full" = a
// muralha inteira. A pedra solta (opcional) é um botão levemente torto que
// desliza ao ser aberto. Pedra nova chegando ao vivo assenta com mola.

const TONES = ["#2a2420", "#2e2823", "#27211d", "#302a25", "#2b2521"];
const JOINT = "linear-gradient(rgba(230,197,107,0.08), rgba(230,197,107,0.08)), #14110e";
const MERLONS = "repeating-linear-gradient(90deg, #000 0 30px, transparent 30px 46px)";
const GRIT = grain(0.9, 2, [255, 240, 215]);
const FACE_SHADOW = "inset 0 1px 0 rgba(255,240,215,0.06), inset 0 -2px 3px rgba(0,0,0,0.35)";

/** Cara da pedra a partir da semente: tom, cantos e assentamento um pouco irregulares. */
function face(seed: number, uneven = true): CSSProperties {
  const r = (shift: number) => 2 + ((seed >>> shift) % 5);
  return {
    background: `linear-gradient(${172 + (seed % 14)}deg, rgba(255,240,215,0.045), rgba(0,0,0,0) 42%, rgba(0,0,0,0.24)), ${TONES[seed % TONES.length]}`,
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

function LooseStone({ piece, label, onOpen, reduce }: { piece: WallPiece; label: string; onOpen: () => void; reduce: boolean }) {
  const [slid, setSlid] = useState(false);
  return (
    <div className="relative" style={{ gridColumn: `span ${piece.span}` }}>
      {/* o vão atrás da pedra */}
      <div aria-hidden="true" className="absolute inset-0 rounded-[3px] bg-[#0b0908] shadow-[inset_0_2px_6px_rgba(0,0,0,0.9)]" />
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
  looseStone?: { label: string; onOpen: () => void };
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
    <section aria-label="Muralha" className="relative w-full select-none">
      <LendaFont />

      {/* ameias */}
      <div
        aria-hidden="true"
        className="h-3 sm:h-3.5"
        style={{
          background: `linear-gradient(180deg, rgba(255,240,215,0.05), rgba(0,0,0,0.2)), ${TONES[0]}`,
          boxShadow: "inset 0 1px 0 rgba(230,197,107,0.14)",
          WebkitMaskImage: MERLONS,
          maskImage: MERLONS,
        }}
      />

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
                return looseStone ? <LooseStone key="loose" piece={piece} label={looseStone.label} onOpen={looseStone.onOpen} reduce={reduce} /> : null;
              }
              if (piece.kind === "empty") {
                return <div key={piece.key} aria-hidden="true" style={{ ...face(piece.seed), gridColumn: `span ${piece.span}` }} />;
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
      </div>
    </section>
  );
}
