"use client";

import Tooltip from "@/components/Tooltip";
import WaxSeal from "@/components/lenda/waxSeal";
import { ACHIEVEMENTS, earnedAchievements, type AchievementInfo } from "@/achievements/catalog";
import type { Achievement } from "@/lenda/core";

// Conquistas: selos de cera. Aceso com a conquista; sem ela, cinza e apagado,
// com a pista no balão.

/** "dez/2026" */
export function achievementMonth(ms: number): string {
  if (!ms) return "";
  const d = new Date(ms);
  const month = d.toLocaleDateString("pt-BR", { month: "short" }).replace(".", "");
  return `${month}/${d.getFullYear()}`;
}

function labelFor(info: AchievementInfo, got: Achievement | null): string {
  if (!got) return `${info.name} · ${info.bait}`;
  const month = achievementMonth(got.at);
  return `${info.name} · ${info.done}${month ? ` em ${month}` : ""}`;
}

/** Selo da conquista, apagado (cinza) quando ainda não foi conquistada. */
export function AchievementBadge({ info, got, size }: { info: AchievementInfo; got: Achievement | null; size: number }) {
  const label = labelFor(info, got);
  return (
    <Tooltip content={label} className="shrink-0">
      <span
        role="img"
        tabIndex={0}
        aria-label={label}
        className="grid shrink-0 cursor-default place-items-center rounded-full outline-hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-1 focus-visible:outline-primary-gold"
        style={{ width: Math.max(size, 20), height: Math.max(size, 20) }}
      >
        <span className="block" style={got ? undefined : { filter: "grayscale(1)", opacity: 0.32 }}>
          <WaxSeal size={size} lit={!!got} emblem={info.emblem} className="block" />
        </span>
      </span>
    </Tooltip>
  );
}

/** Lista de usuários: só as conquistadas, pequenas e juntas. Nada quando não há. */
export function EarnedBadges({ achievements, size = 15 }: { achievements: unknown; size?: number }) {
  const earned = earnedAchievements(achievements);
  if (!earned.length) return null;
  return (
    <span className="flex shrink-0 items-center gap-px" aria-label={`${earned.length} de ${ACHIEVEMENTS.length} conquistas`} role="group">
      {earned.map((a) => {
        const info = ACHIEVEMENTS.find((x) => x.id === a.id)!;
        return <AchievementBadge key={a.id} info={info} got={a} size={size} />;
      })}
    </span>
  );
}

/** Minha conta: as quatro, com nome e o que falta. */
export function AchievementsPanel({ achievements, formatDay }: { achievements: unknown; formatDay: (ms: number) => string }) {
  const earned = earnedAchievements(achievements);
  return (
    <div className="flex flex-col gap-3">
      <span className="text-xs text-primary-gold/45">
        {earned.length} de {ACHIEVEMENTS.length} conquistadas
      </span>
      <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {ACHIEVEMENTS.map((info) => {
          const got = earned.find((a) => a.id === info.id) ?? null;
          return (
            <li
              key={info.id}
              className={`flex flex-col items-center gap-2 rounded-xl border px-2 py-3 text-center ${got ? "border-primary-gold/25 bg-primary-gold/[0.04]" : "border-primary-gold/10"}`}
            >
              <AchievementBadge info={info} got={got} size={48} />
              <span className="flex flex-col gap-0.5">
                <span className={`text-[13px] font-semibold leading-tight ${got ? "text-primary-gold" : "text-primary-gold/40"}`}>{info.name}</span>
                <span className={`text-[11px] leading-snug ${got ? "text-primary-gold/55" : "italic text-primary-gold/35"}`}>
                  {got ? (got.at ? `${info.done} em ${formatDay(got.at)}.` : `${info.done}.`) : info.bait}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
