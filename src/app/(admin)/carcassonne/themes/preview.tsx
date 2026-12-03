"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { LuBookOpen, LuCalendarDays, LuDices, LuEye, LuMonitor, LuSmartphone, LuTrophy } from "react-icons/lu";
import type { SiteThemeId, SiteThemeStyle } from "@/types";
import { SITE_THEMES, SITE_THEME_STYLE_LABELS, type SiteThemeParts } from "@/utils/siteThemes";
import ThemeLogoAccessory from "@/components/siteTheme/ThemeLogoAccessory";
import { CARD } from "./shared";

// Mesmo componente das páginas do cliente, só que preso à caixa da prévia
const ThemeScene = dynamic(() => import("@/components/siteTheme/ThemeScene"), { ssr: false });

export type PreviewDevice = "phone" | "desktop";

// A "tela" tem o tamanho de um aparelho de verdade e é reduzida com scale —
// assim as decorações aparecem na mesma proporção que o cliente vê.
const SCREENS: Record<PreviewDevice, { w: number; h: number; border: number; radius: number; bar: number }> = {
  phone: { w: 390, h: 780, border: 7, radius: 34, bar: 0 },
  desktop: { w: 1280, h: 800, border: 6, radius: 12, bar: 22 },
};

const LINKS = [
  { name: "Cardápio", description: "Drinks, petiscos e combos", Icon: LuBookOpen },
  { name: "Reserve uma mesa", description: "Garanta seu lugar na partida", Icon: LuCalendarDays },
  { name: "Ludoteca", description: "+200 jogos disponíveis", Icon: LuDices },
  { name: "Eventos", description: "Campeonatos e noites temáticas", Icon: LuTrophy },
];

/** A página de links do site, com o tema, num celular ou num computador. */
export function DeviceFrame({
  theme,
  parts,
  device,
  maxWidth,
  maxHeight,
}: {
  theme: SiteThemeId;
  parts: SiteThemeParts;
  device: PreviewDevice;
  maxWidth: number;
  maxHeight: number;
}) {
  const s = SCREENS[device];
  const scale = Math.max(0.1, Math.min((maxWidth - s.border * 2) / s.w, (maxHeight - s.border * 2 - s.bar) / s.h));
  const width = Math.round(s.w * scale);
  const height = Math.round(s.h * scale);

  return (
    <div
      className="relative shrink-0 overflow-hidden bg-[#232020] shadow-[0_20px_60px_rgba(0,0,0,0.6)]"
      style={{ width: width + s.border * 2, height: height + s.border * 2 + s.bar, borderRadius: s.radius * scale + s.border, padding: s.border }}
    >
      {device === "desktop" && (
        // Barra do navegador
        <div className="flex items-center gap-1.5 px-1" style={{ height: s.bar }}>
          <span className="h-2 w-2 rounded-full bg-[#ff5f57]/70" />
          <span className="h-2 w-2 rounded-full bg-[#febc2e]/70" />
          <span className="h-2 w-2 rounded-full bg-[#28c840]/70" />
          <span className="ml-2 flex-1 truncate rounded-full bg-black/40 px-2 py-0.5 text-[9px] text-primary-gold/40">carcassonnepub.com.br</span>
        </div>
      )}
      <div className="relative overflow-hidden bg-primary-black" style={{ width, height, borderRadius: s.radius * scale }}>
        <div data-site-theme={theme} className="absolute top-0 left-0 isolate origin-top-left" style={{ width: s.w, height: s.h, transform: `scale(${scale})` }}>
          <div className="absolute inset-0" style={{ background: "linear-gradient(135deg, #0a0a0a, #1a1a1a, #121111)" }} />
          {theme !== "default" && <ThemeScene key={`${theme}:${device}:${JSON.stringify(parts)}`} theme={theme} variant="preview" parts={parts} />}

          <div className="relative z-10 flex flex-col items-center justify-center gap-8 h-full px-4">
            <div className="flex flex-col items-center gap-4">
              <div className="relative isolate">
                <div className="w-24 h-24 rounded-full p-[2px]" style={{ background: "linear-gradient(135deg, #e6c56b 0%, #d4af37 50%, #8B6914 100%)" }}>
                  <div className="w-full h-full rounded-full bg-primary-black overflow-hidden flex items-center justify-center">
                    <img src="/images/logo-gold-2.png" alt="" />
                  </div>
                </div>
                {parts.logo && <ThemeLogoAccessory key={theme} theme={theme} />}
              </div>
              <div className="flex flex-col items-center">
                <span className="st-preview-title text-2xl font-semibold tracking-widest uppercase" style={{ fontFamily: "var(--font-pirata-one)" }}>
                  Carcassonne
                </span>
                <span className="text-xs tracking-[0.4em] uppercase text-primary-gold/50 mt-0.5">Pub &amp; Luderia</span>
              </div>
              <span className="text-primary-white/40 text-xs tracking-wide">Coma, jogue, repita</span>
            </div>
            <div className="flex flex-col gap-3 w-full max-w-sm">
              {LINKS.map(({ name, description, Icon }) => (
                <div key={name} className="flex items-center gap-4 w-full px-5 py-4 rounded-xl border border-primary-gold/20 bg-secondary-black/60 backdrop-blur-sm">
                  <span className="flex items-center justify-center w-10 h-10 rounded-lg border border-primary-gold/20 bg-primary-black/50 text-primary-gold/60 shrink-0">
                    <Icon size={18} />
                  </span>
                  <span className="flex flex-col gap-0.5 min-w-0">
                    <span className="text-sm font-medium tracking-wide text-primary-white">{name}</span>
                    <span className="text-xs text-primary-white/35 truncate">{description}</span>
                  </span>
                </div>
              ))}
            </div>
            <span className="text-primary-white/20 text-[10px] tracking-widest uppercase">© Carcassonne Pub</span>
          </div>
        </div>
        {/* Câmera do celular */}
        {device === "phone" && <div className="absolute left-1/2 -translate-x-1/2 rounded-full bg-[#232020] z-10" style={{ top: 8 * scale, width: 64 * scale, height: 16 * scale }} />}
      </div>
    </div>
  );
}

/** Escolha entre celular e computador. */
export function DeviceToggle({ device, onChange }: { device: PreviewDevice; onChange: (device: PreviewDevice) => void }) {
  return (
    <div role="radiogroup" aria-label="Aparelho da prévia" className="flex rounded-lg border border-primary-gold/15 bg-primary-black/50 p-0.5">
      {(
        [
          { id: "phone", label: "Celular", Icon: LuSmartphone },
          { id: "desktop", label: "Computador", Icon: LuMonitor },
        ] as const
      ).map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={device === id}
          onClick={() => onChange(id)}
          className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
            device === id ? "bg-primary-gold/15 text-primary-gold" : "text-primary-gold/45 hover:text-primary-gold/80"
          }`}
        >
          <Icon size={13} /> {label}
        </button>
      ))}
    </div>
  );
}

/** Largura disponível de um elemento (acompanha a tela). */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/**
 * Bloco da prévia (coluna da direita no computador): mostra como o site vai
 * ficar com o que está escolhido — aplicado ou não.
 */
export function PreviewPanel({
  theme,
  style,
  parts,
  dirty,
  device,
  onDevice,
  maxHeight,
}: {
  theme: SiteThemeId;
  style: SiteThemeStyle;
  parts: SiteThemeParts;
  dirty: boolean;
  device: PreviewDevice;
  onDevice: (device: PreviewDevice) => void;
  /** Altura máxima do aparelho (px). */
  maxHeight?: number;
}) {
  const [ref, width] = useWidth();
  const info = SITE_THEMES[theme];
  return (
    <div className={`${CARD} flex flex-col gap-3 p-4`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-[13px] font-semibold text-primary-gold">
          <LuEye size={15} /> Prévia
        </span>
        <DeviceToggle device={device} onChange={onDevice} />
      </div>
      <span
        className={`self-start flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10.5px] font-medium ${
          dirty ? "border-[#ff9a3c]/40 bg-[#ff9a3c]/10 text-[#ffb36b]" : "border-green-500/30 bg-green-500/10 text-green-400"
        }`}
      >
        <span className={`h-1.5 w-1.5 rounded-full ${dirty ? "bg-[#ffb36b] animate-pulse" : "bg-green-400"}`} />
        {dirty ? "Prévia — ainda não aplicada no site" : "Igual ao site agora"}
      </span>
      <div ref={ref} className="flex justify-center">
        {width > 0 && <DeviceFrame theme={theme} parts={parts} device={device} maxWidth={width} maxHeight={maxHeight ?? (device === "phone" ? 600 : 420)} />}
      </div>
      <span className="text-center text-[11px] text-primary-gold/50">
        {info.name}
        {theme !== "default" && ` · versão ${SITE_THEME_STYLE_LABELS[style].toLowerCase()}`}
      </span>
    </div>
  );
}
