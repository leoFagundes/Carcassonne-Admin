"use client";

/**
 * A muralha da entrada começa escondida: no pé da tela fica só uma pedrinha
 * meio enterrada, com um brilho de vez em quando. Passar o mouse (ou focar)
 * pergunta "O que será isso?"; clicar faz a muralha subir do chão. Quando
 * termina de subir, o foco vai para a pedra solta da muralha (prólogo).
 */
import { useRef, useState, type ReactNode } from "react";
import { motion } from "framer-motion";
import Tooltip from "@/components/Tooltip";
import { useReducedMotionSafe } from "./shared";

const RISE_S = 1.1;
const EASE_RISE: [number, number, number, number] = [0.22, 1, 0.36, 1];

/** Pedrinha no chão: a mesma pedra escura e quente da muralha, com o sol na quina. */
function Pebble() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 34 18"
      width={34}
      height={18}
      className="overflow-visible"
    >
      <defs>
        <linearGradient id="hidden-stone-face" x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0" stopColor="#4a3c30" />
          <stop offset="0.45" stopColor="#332a22" />
          <stop offset="1" stopColor="#1c1713" />
        </linearGradient>
      </defs>
      {/* sombra no chão */}
      <ellipse cx="17" cy="16.6" rx="15" ry="1.6" fill="rgba(0,0,0,0.55)" />
      <path
        d="M3 16 C2 12 4 8 8 6 C11 4 15 3 19 4 C24 4 29 6 31 10 C32 13 31 15 30 16 Z"
        fill="url(#hidden-stone-face)"
      />
      {/* sol na quina de cima */}
      <path
        d="M8 6.4 C11 4.4 15 3.5 19 4.4 C23 4.5 27 5.8 29.5 8.6"
        fill="none"
        stroke="rgba(255,214,150,0.28)"
        strokeWidth="0.9"
        strokeLinecap="round"
      />
      {/* fenda gravada: alguém marcou essa pedra */}
      <path
        d="M15 8.5 L17.2 11 L16.2 13.4"
        fill="none"
        stroke="rgba(230,197,107,0.45)"
        strokeWidth="0.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* brilho que passa de vez em quando */}
      <circle
        className="hidden-stone-glint"
        cx="22"
        cy="6.2"
        r="1.4"
        fill="#f6dc93"
      />
    </svg>
  );
}

export default function WallReveal({
  children,
  wallRef,
  className = "",
}: {
  children: ReactNode;
  wallRef: React.RefObject<HTMLDivElement | null>;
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
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ")
                viaKeyboard.current = true;
            }}
            onClick={() => setUp(true)}
            className="hidden-stone group flex h-10 w-14 cursor-pointer items-end justify-center rounded-lg pb-1 opacity-60 outline-none transition duration-300 hover:-translate-y-0.5 hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-primary-gold/60"
          >
            <Pebble />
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
