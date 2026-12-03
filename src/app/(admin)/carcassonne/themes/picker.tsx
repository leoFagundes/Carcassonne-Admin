"use client";

import { LuCheck, LuFeather, LuSlidersHorizontal } from "react-icons/lu";
import type { SiteThemeId, SiteThemeReminder, SiteThemeStyle } from "@/types";
import { SITE_THEMES, SITE_THEME_IDS, SITE_THEME_STYLE_LABELS } from "@/utils/siteThemes";
import ThemeThumbnail from "@/components/siteTheme/ThemeThumbnail";
import { Ink } from "@/components/siteTheme/ink";
import { ReminderChip } from "./reminders";
import { CARD, SECTION_HINT, SECTION_TITLE, THEME_ICONS, TITLE_FONT } from "./shared";

/** Passo 1: os cards dos temas (o escolhido vai para a prévia). */
export function ThemePicker({
  selected,
  liveTheme,
  styleOf,
  changed,
  reminders,
  today,
  onSelect,
}: {
  selected: SiteThemeId;
  liveTheme: SiteThemeId;
  /** Versão de cada tema (contando o que ainda não foi aplicado). */
  styleOf: (theme: SiteThemeId) => SiteThemeStyle;
  /** Temas com mudança ainda não aplicada. */
  changed: ReadonlySet<SiteThemeId>;
  reminders: Partial<Record<SiteThemeId, SiteThemeReminder>>;
  today: string;
  onSelect: (theme: SiteThemeId) => void;
}) {
  return (
    <section className={`${CARD} flex flex-col gap-3 p-4`}>
      <div className="flex flex-col gap-0.5">
        <h3 className={SECTION_TITLE} style={TITLE_FONT}>
          <span className="mr-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary-gold text-[11px] font-bold text-primary-black">1</span>
          Escolha o tema
        </h3>
        <p className={SECTION_HINT}>Toque num tema para ver na prévia. Nada muda no site até você aplicar.</p>
      </div>
      <div role="radiogroup" aria-label="Tema do site" className="grid grid-cols-2 sm:grid-cols-3 2xl:grid-cols-4 gap-2.5">
        {SITE_THEME_IDS.map((id) => {
          const info = SITE_THEMES[id];
          const isSelected = selected === id;
          const isLive = liveTheme === id;
          const reminder = reminders[id];
          const style = styleOf(id);
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={isSelected}
              onClick={() => onSelect(id)}
              className={`group relative flex flex-col overflow-hidden rounded-xl border text-left transition-all duration-200 cursor-pointer ${
                isSelected
                  ? "border-primary-gold shadow-[0_0_0_1px_rgba(230,197,107,0.5),0_10px_28px_rgba(0,0,0,0.4)]"
                  : "border-primary-gold/15 hover:border-primary-gold/45 hover:-translate-y-0.5"
              }`}
            >
              <div className="relative h-[72px] sm:h-[84px] w-full overflow-hidden">
                <ThemeThumbnail theme={id} />
                <div className="absolute inset-x-1.5 top-1.5 flex items-start justify-between gap-1">
                  {isLive ? (
                    <span className="flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-black/70 backdrop-blur-sm border border-green-500/40 text-[10px] font-semibold text-green-400">
                      <span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse" />
                      No ar
                    </span>
                  ) : (
                    <span />
                  )}
                  {isSelected && (
                    <span className="flex items-center justify-center w-5 h-5 rounded-full bg-primary-gold text-primary-black shadow-card">
                      <LuCheck size={12} strokeWidth={3} />
                    </span>
                  )}
                </div>
                {reminder && (
                  <span className="absolute bottom-1.5 right-1.5">
                    <ReminderChip reminder={reminder} isLive={isLive} today={today} />
                  </span>
                )}
              </div>
              <div className={`flex flex-1 flex-col gap-1 p-2.5 ${isSelected ? "bg-primary-gold/[0.08]" : "bg-primary-black/40"}`}>
                <span className="flex items-center gap-1.5 text-[13px] font-semibold leading-tight text-primary-gold">
                  <span className="w-4 shrink-0">
                    <Ink icon={THEME_ICONS[id]} coarse />
                  </span>
                  <span className="truncate">{info.name}</span>
                </span>
                <span className="truncate text-[10.5px] text-primary-gold/40">{info.season}</span>
                {(style !== "full" || changed.has(id)) && (
                  <span className="flex flex-wrap items-center gap-1">
                    {style !== "full" && (
                      <span className="flex items-center gap-1 px-1.5 py-px rounded-full border border-primary-gold/25 text-[9.5px] font-semibold uppercase tracking-wider text-primary-gold/65">
                        {style === "minimal" ? <LuFeather size={9} /> : <LuSlidersHorizontal size={9} />}
                        {SITE_THEME_STYLE_LABELS[style]}
                      </span>
                    )}
                    {changed.has(id) && (
                      <span className="flex items-center gap-1 px-1.5 py-px rounded-full bg-[#ff9a3c]/15 text-[9.5px] font-semibold text-[#ffb36b]">
                        <span className="w-1 h-1 rounded-full bg-[#ffb36b]" /> não aplicado
                      </span>
                    )}
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
