"use client";

import Tooltip from "@/components/Tooltip";
import { hasAchievement } from "@/lenda/core";
import WaxSeal from "./waxSeal";

// Conquista Guardião da Muralha: selo de cera aceso com balão do mês em que a
// lenda foi desvendada. Sem a conquista (e `showLocked`), o selo apagado com a
// isca da lenda, sem contar nada além dela.

export const ACHIEVEMENT_NAME = "Guardião da Muralha";
export const ACHIEVEMENT_BAIT = "Tudo começa onde se entra.";

/** "dez/2026" */
export function achievementMonth(ms: number): string {
  if (!ms) return "";
  const d = new Date(ms);
  const month = d.toLocaleDateString("pt-BR", { month: "short" }).replace(".", "");
  return `${month}/${d.getFullYear()}`;
}

export default function AchievementSeal({
  achievements,
  size = 16,
  showLocked = false,
}: {
  achievements: unknown;
  size?: number;
  showLocked?: boolean;
}) {
  const got = hasAchievement(achievements);
  if (!got && !showLocked) return null;

  const month = got ? achievementMonth(got.at) : "";
  const label = got
    ? `${ACHIEVEMENT_NAME} · desvendou a lenda${month ? ` em ${month}` : ""}`
    : `${ACHIEVEMENT_NAME} · ${ACHIEVEMENT_BAIT}`;

  return (
    <Tooltip content={label} className="shrink-0">
      <span
        role="img"
        tabIndex={0}
        aria-label={label}
        className="grid shrink-0 cursor-default place-items-center rounded-full outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-1 focus-visible:outline-primary-gold"
        style={{ width: Math.max(size, 20), height: Math.max(size, 20) }}
      >
        <span className="block" style={got ? undefined : { filter: "grayscale(1)", opacity: 0.35 }}>
          <WaxSeal size={size} lit={!!got} className="block" />
        </span>
      </span>
    </Tooltip>
  );
}
