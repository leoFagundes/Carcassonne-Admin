"use client";

import { Fragment, useId } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { DURATION, EASE, LendaFont, svgId, useReducedMotionSafe } from "./shared";

// Fileira de torres ligadas por trechos de muralha, uma por capítulo. Torre
// acesa: chama dourada no alto, seteira iluminada e um halo fraco atrás. A
// chama acende quando `lit` aumenta (as que já chegam acesas aparecem prontas)
// e depois oscila devagar; cada torre num compasso, para não piscarem juntas.

const PARAPET = "M7 22V14H10V17H12.75V14H15.75V17H18.5V14H21.5V17H24.25V14H27.25V17H30V14H33V22Z";
const BODY = "M9.5 22L8 60H32L30.5 22Z";
const DOOR = "M16.5 60V54A3.5 3.5 0 0 1 23.5 54V60Z";
const SLIT = "M18.8 40V33.5A1.2 1.2 0 0 1 21.2 33.5V40Z";
const FLAME = "M20 13C15.6 11.4 15.8 7.2 18.6 4.4C18.8 6.4 19.9 7.3 20.6 7.4C20.2 4.6 21.3 2.6 22.4 1.4C22.6 4.6 25 6.6 24.4 10C24 12 22.2 13 20 13Z";
const CORE = "M20 13C18.4 12.3 18.3 10.4 19.6 8.6C19.9 9.9 20.9 10.2 21.3 9.8C21.9 11 21.6 12.6 20 13Z";

const ROMAN: [number, string][] = [[10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
function roman(n: number): string {
  let out = "";
  for (const [v, s] of ROMAN) {
    while (n >= v) {
      out += s;
      n -= v;
    }
  }
  return out;
}

function Tower({ index, lit, reduce }: { index: number; lit: boolean; reduce: boolean }) {
  const id = svgId(useId());
  const gold = (a: number) => `rgba(230,197,107,${a})`;
  const tone = { transition: "fill 420ms cubic-bezier(0.22,1,0.36,1), stroke-opacity 420ms cubic-bezier(0.22,1,0.36,1)" };

  return (
    <div className="relative flex w-[35px] flex-col items-center sm:w-10">
      <AnimatePresence initial={false}>
        {lit && (
          <motion.span
            key="halo"
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 top-0 size-24 -translate-x-1/2 -translate-y-[38%] rounded-full sm:size-28"
            style={{ background: "radial-gradient(circle, rgba(230,197,107,0.3), rgba(230,197,107,0.09) 42%, transparent 70%)" }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={reduce ? { duration: DURATION.reduced } : { duration: DURATION.scene, ease: EASE }}
          />
        )}
      </AnimatePresence>

      <svg viewBox="0 0 40 64" className="relative h-14 w-[35px] overflow-visible drop-shadow-[0_3px_4px_rgba(0,0,0,0.6)] sm:h-16 sm:w-10" aria-hidden="true" focusable="false">
        <defs>
          {/* acesa: pedra quente, iluminada pela chama */}
          <linearGradient id={`stone${id}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#7a6248" />
            <stop offset="0.5" stopColor="#5a4734" />
            <stop offset="1" stopColor="#3b2f24" />
          </linearGradient>
          {/* apagada: pedra fria, ainda legível sobre o céu escuro */}
          <linearGradient id={`cold${id}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#4d4640" />
            <stop offset="0.55" stopColor="#3a342f" />
            <stop offset="1" stopColor="#2a2622" />
          </linearGradient>
          <linearGradient id={`flame${id}`} x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor="#b47a22" />
            <stop offset="0.45" stopColor="#e6c56b" />
            <stop offset="1" stopColor="#fff1c4" />
          </linearGradient>
          <radialGradient id={`flare${id}`}>
            <stop offset="0" stopColor="#ffe7a6" stopOpacity="0.85" />
            <stop offset="1" stopColor="#e6c56b" stopOpacity="0" />
          </radialGradient>
        </defs>

        <g stroke="#e6c56b" strokeWidth="0.9" strokeLinejoin="round" strokeOpacity={lit ? 0.85 : 0.45} style={tone}>
          <path d={BODY} fill={lit ? `url(#stone${id})` : `url(#cold${id})`} />
          <path d={PARAPET} fill={lit ? `url(#stone${id})` : `url(#cold${id})`} />
        </g>
        {/* fiadas de pedra e a quina que pega luz */}
        <path d="M9.2 30H30.8M8.9 38H31.1M8.6 46H31.4M8.3 54H31.7" stroke="#000" strokeOpacity="0.28" strokeWidth="0.6" />
        <path d="M10.2 22.5L8.8 59.5" stroke={lit ? "#ffd98a" : "#c9c2b8"} strokeOpacity={lit ? 0.45 : 0.25} strokeWidth="0.8" style={tone} />
        <path d={DOOR} fill="#0d0b09" stroke={gold(lit ? 0.55 : 0.3)} strokeWidth="0.6" />
        <path d={SLIT} fill={lit ? gold(0.95) : "#0d0b09"} stroke={gold(lit ? 0 : 0.3)} strokeWidth="0.6" style={tone} />

        <AnimatePresence initial={false}>
          {lit && (
            <motion.g
              key="flame"
              initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.55 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={reduce ? { duration: DURATION.reduced } : { duration: DURATION.base, ease: EASE }}
              style={{ transformBox: "fill-box", transformOrigin: "50% 100%" }}
            >
              {/* clarão do acender, que assenta num brilho fraco */}
              <motion.circle
                cx="20"
                cy="8"
                r="9"
                fill={`url(#flare${id})`}
                initial={{ opacity: 0 }}
                animate={{ opacity: reduce ? 0.4 : [0, 0.95, 0.4] }}
                transition={reduce ? { duration: DURATION.reduced } : { duration: DURATION.scene, times: [0, 0.4, 1], ease: EASE }}
              />
              <motion.g
                style={{ transformBox: "fill-box", transformOrigin: "50% 100%" }}
                animate={reduce ? undefined : { scaleY: [0.96, 1.04] }}
                transition={{ duration: 2.4, ease: "easeInOut", repeat: Infinity, repeatType: "mirror", delay: index * 0.37 }}
              >
                <path d={FLAME} fill={`url(#flame${id})`} />
                <path d={CORE} fill="#fff6d8" opacity="0.85" />
              </motion.g>
            </motion.g>
          )}
        </AnimatePresence>
      </svg>

      <span
        aria-hidden="true"
        className="font-cinzel absolute top-full mt-1.5 text-[12px] font-semibold tracking-[0.18em] [text-shadow:0_1px_3px_rgba(0,0,0,0.8)]"
        style={{ color: gold(lit ? 1 : 0.6), transition: "color 420ms cubic-bezier(0.22,1,0.36,1)" }}
      >
        {roman(index + 1)}
      </span>
    </div>
  );
}

/** Trecho de muralha entre duas torres; ganha o filete dourado quando as duas estão acesas. */
function Curtain({ lit }: { lit: boolean }) {
  const ease = "420ms cubic-bezier(0.22,1,0.36,1)";
  return (
    <div aria-hidden="true" className="relative -mx-px h-[15px] w-5 sm:h-[17px] sm:w-9">
      <div
        className="absolute inset-x-0 top-0 h-[4px]"
        style={{ backgroundImage: `repeating-linear-gradient(90deg, ${lit ? "#5a4734" : "#3a342f"} 0 4px, transparent 4px 7px)` }}
      />
      <div
        className="absolute inset-x-0 bottom-0 top-[4px]"
        style={{
          background: lit ? "linear-gradient(180deg, #6a5440, #3b2f24)" : "linear-gradient(180deg, #45403a, #2a2622)",
          borderTop: `1px solid rgba(230,197,107,${lit ? 0.75 : 0.4})`,
          boxShadow: "0 3px 4px rgba(0,0,0,0.5)",
          transition: `background ${ease}, border-color ${ease}`,
        }}
      />
    </div>
  );
}

export default function Towers({ total, lit }: { total: number; lit: number }) {
  const reduce = useReducedMotionSafe();
  const count = Math.max(0, Math.floor(total));
  const on = Math.min(count, Math.max(0, Math.floor(lit)));

  return (
    <div role="img" aria-label={`Torres acesas: ${on} de ${count}`} className="flex items-end justify-center pb-6">
      <LendaFont />
      {Array.from({ length: count }, (_, i) => (
        <Fragment key={i}>
          {i > 0 && <Curtain lit={i < on} />}
          <Tower index={i} lit={i < on} reduce={reduce} />
        </Fragment>
      ))}
    </div>
  );
}
