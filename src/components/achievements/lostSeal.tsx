"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { LuLifeBuoy } from "react-icons/lu";
import { useAlert } from "@/contexts/alertProvider";
import { achievementInfo } from "@/achievements/catalog";
import { hasAchievement } from "@/lenda/core";
import { usePermissions } from "@/permissions/PermissionsProvider";
import { achievementsApi } from "@/services/rentalApi";
import WaxSeal from "@/components/lenda/waxSeal";
import { EASE, useReducedMotionSafe } from "@/components/lenda/shared";

// Conquista Selo Perdido: a boia da busca sem resultado (Ajuda) boia de leve.
// Tocada, ela rola para o lado e mostra o selo que estava embaixo; tocar no
// selo dá a conquista. Quem já tem acha o selo aceso.

const INFO = achievementInfo("selo-perdido")!;

export default function LostSeal() {
  const { me } = usePermissions();
  const { addAlert } = useAlert();
  const reduce = useReducedMotionSafe();
  const [moved, setMoved] = useState(false);
  const [busy, setBusy] = useState(false);
  const have = !!hasAchievement(me.achievements, "selo-perdido");

  async function claim() {
    if (have || busy) return;
    setBusy(true);
    const res = await achievementsApi.claim({ id: "selo-perdido" });
    setBusy(false);
    if (!res.ok) return addAlert("Não foi possível guardar o selo. Tente de novo.");
    if (res.data.granted) addAlert(`Conquista: ${INFO.name}! Está em Minha conta.`);
  }

  return (
    <span className="relative grid h-9 w-9 place-items-center">
      {/* o selo, escondido embaixo da boia */}
      <button
        type="button"
        onClick={() => void claim()}
        tabIndex={moved ? 0 : -1}
        aria-hidden={!moved}
        aria-label={have ? `${INFO.name}: já achado` : `${INFO.name}: guardar`}
        title={have ? `${INFO.name} · já achado` : INFO.name}
        className={`absolute inset-0 grid cursor-pointer place-items-center rounded-full outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary-gold ${busy ? "animate-pulse" : ""}`}
      >
        <WaxSeal size={26} emblem="boia" lit={have} />
      </button>
      <motion.button
        type="button"
        onClick={() => setMoved((m) => !m)}
        aria-label="Boia"
        aria-expanded={moved}
        className="relative z-10 grid h-9 w-9 cursor-pointer place-items-center rounded-full bg-[#141210] text-primary-gold/35 outline-hidden transition-colors hover:text-primary-gold/60 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary-gold"
        animate={moved ? { x: 40, rotate: 220, y: 0 } : reduce ? { x: 0, rotate: 0, y: 0 } : { x: 0, rotate: [0, -6, 0, 6, 0], y: [0, -2, 0, -1, 0] }}
        transition={moved ? { duration: 0.7, ease: EASE } : reduce ? { duration: 0.4 } : { duration: 5, repeat: Infinity, ease: "easeInOut" }}
      >
        <LuLifeBuoy size={26} />
      </motion.button>
    </span>
  );
}
