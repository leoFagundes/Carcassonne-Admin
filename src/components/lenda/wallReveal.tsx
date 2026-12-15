"use client";

/**
 * A muralha da entrada começa escondida: no pé da tela fica só uma pedra
 * talhada, meio enterrada, com a marca de uma torre e um brilho de vez em
 * quando. Passar o mouse (ou focar) pergunta "O que será isso?"; clicar faz a
 * muralha subir do chão. Quando termina de subir, aparece a legenda (se houver
 * nomes) e, pelo teclado, o foco vai para a pedra solta da muralha (prólogo).
 */
import { useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import Tooltip from "@/components/Tooltip";
import { useReducedMotionSafe } from "./shared";

const RISE_S = 1.1;
const EASE_RISE: [number, number, number, number] = [0.22, 1, 0.36, 1];

/** Pedra talhada no chão: um bloco da muralha que ficou para trás, com a marca de uma torre. */
function CarvedStone() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 48 30"
      width={48}
      height={30}
      className="overflow-visible"
    >
      <defs>
        <linearGradient id="hidden-stone-face" x1="0" y1="0" x2="0.35" y2="1">
          <stop offset="0" stopColor="#5c4b3b" />
          <stop offset="0.5" stopColor="#3b3027" />
          <stop offset="1" stopColor="#211a15" />
        </linearGradient>
        <linearGradient id="hidden-stone-top" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7a654f" />
          <stop offset="1" stopColor="#5a4a3b" />
        </linearGradient>
      </defs>
      {/* sombra no chão */}
      <ellipse cx="24" cy="27.6" rx="22" ry="2.2" fill="rgba(0,0,0,0.55)" />
      {/* frente do bloco, um pouco torta, com uma quina lascada */}
      <path
        d="M5 27 L4.2 11.5 L7 9.6 L40.6 8.4 L43.6 10.6 L44.2 27 Z"
        fill="url(#hidden-stone-face)"
        stroke="rgba(0,0,0,0.45)"
        strokeWidth="0.6"
        strokeLinejoin="round"
      />
      {/* face de cima, pegando luz */}
      <path
        d="M4.2 11.5 L8.6 6.4 L42.2 5.4 L43.6 10.6 L40.6 8.4 L7 9.6 Z"
        fill="url(#hidden-stone-top)"
      />
      <path
        d="M8.6 6.4 L42.2 5.4"
        fill="none"
        stroke="rgba(255,214,150,0.35)"
        strokeWidth="0.8"
        strokeLinecap="round"
      />
      {/* lasca na quina e marcas de cinzel */}
      <path
        d="M40.6 8.4 L43.6 10.6 L41.4 12.4 Z"
        fill="#2a211a"
        opacity="0.8"
      />
      <path
        d="M9 15 l2.2 -0.6 M10.4 21.5 l2.4 0.4 M36.5 22.6 l2.6 -0.5 M38.6 14.2 l1.8 0.8"
        stroke="rgba(0,0,0,0.35)"
        strokeWidth="0.6"
        strokeLinecap="round"
      />
      {/* a marca: uma torre com ameias e porta, gravada em dourado (acende no foco) */}
      <path
        className="opacity-45 transition-[opacity,filter] duration-300 group-hover:opacity-100 group-hover:[filter:drop-shadow(0_0_2px_rgba(230,197,107,0.85))] group-focus-visible:opacity-100"
        d="M19.6 23.6 L19.6 16.4 L21 16.4 L21 14.6 L22.6 14.6 L22.6 16.4 L25.4 16.4 L25.4 14.6 L27 14.6 L27 16.4 L28.4 16.4 L28.4 23.6 M22.6 23.6 L22.6 20.4 Q24 18.8 25.4 20.4 L25.4 23.6"
        fill="none"
        stroke="#e6c56b"
        strokeWidth="0.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* tufos de mato encostados na pedra */}
      <path
        d="M3 27.4 q-0.6 -2.6 -2 -4 M4.4 27.4 q0.2 -2.8 1.2 -4.2 M44.6 27.4 q0.4 -2.4 2 -3.6 M43.2 27.4 q-0.4 -2 -1.4 -3"
        fill="none"
        stroke="#5f7038"
        strokeWidth="0.8"
        strokeLinecap="round"
        opacity="0.8"
      />
      {/* brilho que passa de vez em quando */}
      <circle
        className="hidden-stone-glint"
        cx="34"
        cy="6"
        r="1.5"
        fill="#f6dc93"
      />
    </svg>
  );
}

export default function WallReveal({
  children,
  wallRef,
  caption,
  onIntent,
  className = "",
}: {
  children: ReactNode;
  wallRef: React.RefObject<HTMLDivElement | null>;
  /** Legenda curta, mostrada sobre a muralha depois que ela termina de subir. */
  caption?: ReactNode;
  /** Chegou perto da pedra (mouse, foco ou toque): dá para adiantar o que a muralha precisa. */
  onIntent?: () => void;
  className?: string;
}) {
  const [up, setUp] = useState(false);
  const [settled, setSettled] = useState(false);
  const reduceMotion = useReducedMotionSafe();
  const viaKeyboard = useRef(false);

  if (!up) {
    return (
      <div className="flex w-full justify-end pb-3 pt-6">
        <Tooltip content="O que será isso?">
          <button
            type="button"
            aria-label="O que será isso?"
            aria-expanded={false}
            onPointerEnter={onIntent}
            onFocus={onIntent}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ")
                viaKeyboard.current = true;
            }}
            onClick={() => {
              onIntent?.();
              setUp(true);
            }}
            className="hidden-stone group flex h-11 w-16 cursor-pointer items-end justify-center rounded-lg pb-1 opacity-30 outline-none transition duration-300 hover:-translate-y-0.5 hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-primary-gold/60"
          >
            <CarvedStone />
          </button>
        </Tooltip>
      </div>
    );
  }

  return (
    <motion.div
      ref={wallRef}
      className={`auth-wall auth-wall-rise ${settled ? "is-settled" : "overflow-hidden"} ${className}`}
      initial={reduceMotion ? false : { height: 0 }}
      animate={{ height: "auto" }}
      transition={{ duration: reduceMotion ? 0 : RISE_S, ease: EASE_RISE }}
      onAnimationComplete={() => {
        setSettled(true);
        // Pelo teclado, o foco segue para a pedra solta (abre o prólogo)
        if (viaKeyboard.current)
          wallRef.current
            ?.querySelector("button")
            ?.focus({ preventScroll: true });
      }}
    >
      <AnimatePresence>
        {settled && caption && (
          <motion.p
            key="caption"
            className="font-cinzel pointer-events-none absolute inset-x-0 bottom-full z-10 mb-1 px-4 text-center text-[10.5px] uppercase tracking-[0.22em] text-primary-gold/65 [text-shadow:0_1px_6px_rgba(0,0,0,0.9)]"
            initial={reduceMotion ? false : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.6, ease: EASE_RISE }}
          >
            {caption}
          </motion.p>
        )}
      </AnimatePresence>
      <motion.div
        initial={reduceMotion ? false : { y: "70%" }}
        animate={{ y: 0 }}
        transition={{ duration: reduceMotion ? 0 : RISE_S, ease: EASE_RISE }}
      >
        {children}
      </motion.div>
    </motion.div>
  );
}
