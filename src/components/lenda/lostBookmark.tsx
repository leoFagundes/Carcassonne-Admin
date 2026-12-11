"use client";

import { motion } from "framer-motion";
import { useLenda, LendaProvider } from "@/contexts/lendaProvider";
import { sealSpotsOpen } from "@/lenda/core";
import { PermissionsProvider } from "@/permissions/PermissionsProvider";
import LendaSeal from "./lendaSeal";
import { useReducedMotionSafe } from "./shared";

// Lenda da Muralha, capítulo 4: o marcador que se perdeu foi parar na página
// que não existe (404). Uma fita de seda vermelha pende da linha da página,
// balançando de leve, com o selo de cera na ponta de cima. A 404 fica fora do
// layout do admin, então este pedaço traz os próprios providers; para quem
// não está logado (ou ainda não chegou ao capítulo), não aparece nada.

function Ribbon({ className = "" }: { className?: string }) {
  const reduce = useReducedMotionSafe();
  const { progress } = useLenda();
  if (!sealSpotsOpen(progress).includes("perdida")) return null;

  return (
    <motion.div
      className={`pointer-events-none ${className}`}
      style={{ transformOrigin: "50% 0%" }}
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: -6 }}
      animate={reduce ? { opacity: 1 } : { opacity: 1, y: 0, rotate: [-2.5, 2.5, -2.5] }}
      transition={
        reduce
          ? { duration: 0.2 }
          : { opacity: { duration: 0.6 }, y: { duration: 0.6 }, rotate: { duration: 6, repeat: Infinity, ease: "easeInOut" } }
      }
    >
      <svg width="16" height="74" viewBox="0 0 16 74" aria-hidden="true" className="block">
        <defs>
          <linearGradient id="lenda-fita" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#5e1410" />
            <stop offset="0.35" stopColor="#a3241c" />
            <stop offset="0.55" stopColor="#c8443a" />
            <stop offset="0.75" stopColor="#8d1d16" />
            <stop offset="1" stopColor="#4e100c" />
          </linearGradient>
          <linearGradient id="lenda-fita-sombra" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#000" stopOpacity="0.45" />
            <stop offset="0.18" stopColor="#000" stopOpacity="0" />
          </linearGradient>
        </defs>
        {/* fita com leve ondulação e rabo em V */}
        <path d="M2 0 H14 C14.6 22 13.4 40 14.2 62 L14.4 73 L8 66.5 L1.6 73 L1.8 62 C2.6 40 1.4 22 2 0 Z" fill="url(#lenda-fita)" />
        <path d="M2 0 H14 C14.6 22 13.4 40 14.2 62 L14.4 73 L8 66.5 L1.6 73 L1.8 62 C2.6 40 1.4 22 2 0 Z" fill="url(#lenda-fita-sombra)" />
        {/* brilho da seda */}
        <path d="M9.6 4 C10 24 9.2 42 9.8 62" stroke="#f0a59c" strokeOpacity="0.35" strokeWidth="0.8" fill="none" />
      </svg>
      <LendaSeal spot="perdida" className="pointer-events-auto absolute left-1/2 top-[12px] -translate-x-1/2" />
    </motion.div>
  );
}

/** A fita do marcador perdido, com o selo (posicionada pela página: className com `absolute ...`). */
export default function LostBookmark({ className }: { className?: string }) {
  return (
    <PermissionsProvider>
      <LendaProvider>
        <Ribbon className={className} />
      </LendaProvider>
    </PermissionsProvider>
  );
}
