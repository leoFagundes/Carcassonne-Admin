"use client";

import type { IconType } from "react-icons";
import { LuCheck, LuFeather, LuMinus, LuSlidersHorizontal, LuSparkles } from "react-icons/lu";
import type { SiteThemeId, SiteThemeStyle } from "@/types";
import {
  FULL_PARTS,
  PARTICLE_LEVELS,
  PARTICLE_LEVEL_LABELS,
  SITE_THEMES,
  SITE_THEME_STYLE_LABELS,
  THEME_PART_LABELS,
  minimalParts,
  type SiteThemeParts,
  type ThemePartKey,
} from "@/utils/siteThemes";
import { Ink } from "@/components/siteTheme/ink";
import { CARD, SECTION_HINT, SECTION_TITLE, THEME_ICONS, TITLE_FONT } from "./shared";

const STYLE_OPTIONS: { style: SiteThemeStyle; Icon: IconType; description: string }[] = [
  { style: "full", Icon: LuSparkles, description: "Todas as decorações e animações" },
  { style: "minimal", Icon: LuFeather, description: "Só o topo, poucas partículas e o enfeite do logo" },
  { style: "custom", Icon: LuSlidersHorizontal, description: "Você escolhe cada parte" },
];

/** Interruptor (liga/desliga). */
function Switch({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`relative h-6 w-11 shrink-0 rounded-full border transition-colors ${on ? "border-primary-gold/60 bg-primary-gold/30" : "border-primary-gold/20 bg-primary-black/60"}`}
    >
      <span className={`absolute top-[3px] h-4 w-4 rounded-full shadow transition-all ${on ? "left-[22px] bg-primary-gold" : "left-[3px] bg-primary-gold/35"}`} />
    </span>
  );
}

/**
 * Passo 2: versão do tema e a lista do que vai aparecer. Na personalizada a
 * lista vira chaves; nas outras, mostra o que fica ligado e desligado.
 */
export function VersionPanel({
  theme,
  style,
  parts,
  onStyle,
  onParts,
}: {
  theme: SiteThemeId;
  style: SiteThemeStyle;
  parts: SiteThemeParts;
  onStyle: (style: SiteThemeStyle) => void;
  onParts: (parts: SiteThemeParts) => void;
}) {
  const info = SITE_THEMES[theme];
  const editable = style === "custom";

  if (theme === "default") {
    return (
      <section className={`${CARD} flex items-center gap-3 p-4`}>
        <span className="w-9 shrink-0">
          <Ink icon={THEME_ICONS.default} coarse />
        </span>
        <div className="flex flex-col gap-0.5">
          <h3 className={SECTION_TITLE} style={TITLE_FONT}>Visual padrão</h3>
          <p className={SECTION_HINT}>O preto e dourado de sempre do Carcassonne, sem decorações. Não tem versões para escolher.</p>
        </div>
      </section>
    );
  }

  const rows = THEME_PART_LABELS.filter(({ key }) => info.parts[key]);

  return (
    <section className={`${CARD} flex flex-col gap-4 p-4`}>
      <div className="flex items-start gap-3">
        <span className="mt-0.5 w-9 shrink-0">
          <Ink icon={THEME_ICONS[theme]} coarse />
        </span>
        <div className="flex min-w-0 flex-col gap-0.5">
          <h3 className={SECTION_TITLE} style={TITLE_FONT}>
            <span className="mr-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary-gold text-[11px] font-bold text-primary-black">2</span>
            Escolha a versão do {info.name}
          </h3>
          <p className={SECTION_HINT}>{info.tagline}</p>
        </div>
      </div>

      <div role="radiogroup" aria-label="Versão do tema" className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {STYLE_OPTIONS.map(({ style: option, Icon, description }) => {
          const active = style === option;
          return (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onStyle(option)}
              className={`flex items-start gap-2.5 sm:flex-col sm:gap-1.5 rounded-xl border p-3 text-left transition-all cursor-pointer ${
                active
                  ? "border-primary-gold bg-primary-gold/[0.12] shadow-[0_0_0_1px_rgba(230,197,107,0.35)]"
                  : "border-primary-gold/15 bg-primary-black/30 hover:border-primary-gold/40"
              }`}
            >
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                  active ? "border-primary-gold/50 bg-primary-gold text-primary-black" : "border-primary-gold/20 text-primary-gold/60"
                }`}
              >
                <Icon size={15} />
              </span>
              <span className="flex flex-col gap-0.5">
                <span className={`text-[13px] font-semibold ${active ? "text-primary-gold" : "text-primary-gold/75"}`}>{SITE_THEME_STYLE_LABELS[option]}</span>
                <span className="text-[11px] leading-snug text-primary-gold/45">{description}</span>
              </span>
            </button>
          );
        })}
      </div>

      {/* O que vai aparecer: chaves na personalizada, só leitura nas outras */}
      <div className="flex flex-col gap-2 rounded-xl border border-primary-gold/10 bg-primary-black/35 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-widest text-primary-gold/55">O que vai aparecer no site</span>
          {editable ? (
            <span className="flex gap-1.5">
              {[
                { label: "Ligar tudo", value: FULL_PARTS },
                { label: "Como a minimalista", value: minimalParts(theme) },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => onParts(preset.value)}
                  className="px-2.5 py-1 rounded-full border border-primary-gold/20 text-[10.5px] text-primary-gold/60 hover:text-primary-gold hover:border-primary-gold/50 transition-colors cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </span>
          ) : (
            <button
              type="button"
              onClick={() => onStyle("custom")}
              className="flex items-center gap-1 text-[11px] text-primary-gold/55 hover:text-primary-gold underline-offset-2 hover:underline cursor-pointer"
            >
              <LuSlidersHorizontal size={12} /> Quero escolher cada parte
            </button>
          )}
        </div>

        <ul className="grid grid-cols-1 md:grid-cols-2 gap-x-4">
          {rows.map(({ key, label }) => {
            const description = info.parts[key];
            if (key === "particles") {
              const on = parts.particles !== "off";
              return (
                <li key={key} className="flex flex-col gap-2 border-b border-primary-gold/10 py-2.5 md:col-span-2">
                  <span className="flex items-start gap-2.5">
                    {!editable && <StateIcon on={on} />}
                    <span className="flex flex-col">
                      <span className={`text-[13px] font-medium ${on ? "text-primary-gold/90" : "text-primary-gold/45"}`}>
                        {label}
                        {!editable && <span className="font-normal text-primary-gold/50"> · {PARTICLE_LEVEL_LABELS[parts.particles].toLowerCase()}</span>}
                      </span>
                      <span className="text-[11px] text-primary-gold/45">{description}</span>
                    </span>
                  </span>
                  {editable && (
                    <div role="radiogroup" aria-label={label} className={`grid grid-cols-4 gap-1 ${editable ? "" : "sm:ml-7"}`}>
                      {PARTICLE_LEVELS.map((level) => (
                        <button
                          key={level}
                          type="button"
                          role="radio"
                          aria-checked={parts.particles === level}
                          onClick={() => onParts({ ...parts, particles: level })}
                          className={`h-8 rounded-lg border text-[11.5px] font-medium transition-colors cursor-pointer ${
                            parts.particles === level
                              ? "border-primary-gold/60 bg-primary-gold/[0.16] text-primary-gold"
                              : "border-primary-gold/12 text-primary-gold/45 hover:text-primary-gold/80 hover:border-primary-gold/30"
                          }`}
                        >
                          {PARTICLE_LEVEL_LABELS[level]}
                        </button>
                      ))}
                    </div>
                  )}
                </li>
              );
            }
            const part = key as ThemePartKey;
            const on = parts[part];
            const content = (
              <>
                {!editable && <StateIcon on={on} />}
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className={`text-[13px] font-medium ${on ? "text-primary-gold/90" : "text-primary-gold/45"}`}>{label}</span>
                  <span className="text-[11px] leading-snug text-primary-gold/45">{description}</span>
                </span>
                {editable && <Switch on={on} />}
              </>
            );
            return (
              <li key={key} className="border-b border-primary-gold/10">
                {editable ? (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={on}
                    onClick={() => onParts({ ...parts, [part]: !on })}
                    className="flex w-full items-center gap-3 py-2.5 text-left cursor-pointer"
                  >
                    {content}
                  </button>
                ) : (
                  <div className="flex items-start gap-2.5 py-2.5">{content}</div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

function StateIcon({ on }: { on: boolean }) {
  return (
    <span
      className={`mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full ${
        on ? "bg-primary-gold/20 text-primary-gold" : "bg-primary-gold/5 text-primary-gold/30"
      }`}
      aria-label={on ? "Aparece" : "Não aparece"}
    >
      {on ? <LuCheck size={11} strokeWidth={3} /> : <LuMinus size={11} />}
    </span>
  );
}
