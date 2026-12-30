"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { LuCheck, LuCircleCheck, LuEye, LuRotateCcw, LuX } from "react-icons/lu";
import { useBackToClose } from "@/components/useBackToClose";
import type { SiteThemeId, SiteThemeStyle } from "@/types";
import { SITE_THEMES, SITE_THEME_STYLE_LABELS, type SiteThemeParts } from "@/utils/siteThemes";
import type { DraftChange } from "@/utils/siteThemeDraft";
import { DeviceFrame, DeviceToggle, type PreviewDevice } from "./preview";

/**
 * Barra presa embaixo da aba: diz se há mudanças não aplicadas (e quais) e
 * tem os botões Descartar e Aplicar no site. No celular, abre a prévia.
 */
export function ApplyBar({
  changes,
  liveTheme,
  liveStyle,
  applying,
  justApplied,
  onApply,
  onDiscard,
  onPreview,
}: {
  changes: DraftChange[];
  liveTheme: SiteThemeId;
  liveStyle: SiteThemeStyle;
  applying: boolean;
  justApplied: boolean;
  onApply: () => void;
  onDiscard: () => void;
  /** Abre a prévia em tela cheia (no celular, onde ela não cabe ao lado). */
  onPreview: () => void;
}) {
  const dirty = changes.length > 0 && !justApplied;
  const live = SITE_THEMES[liveTheme];
  return (
    <div className="sticky bottom-0 z-20 pt-2">
      <div
        className={`flex flex-col gap-2.5 rounded-2xl border px-3 py-3 shadow-[0_-10px_30px_rgba(0,0,0,0.55)] backdrop-blur-md sm:flex-row sm:items-center sm:gap-4 sm:px-4 ${
          dirty ? "border-[#ff9a3c]/40 bg-[#1b140e]/95" : "border-primary-gold/15 bg-[#151313]/95"
        }`}
        role="status"
        aria-live="polite"
      >
        <div className="flex min-w-0 flex-1 items-start gap-2.5">
          {dirty ? (
            <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-[#ffb36b] animate-pulse" />
          ) : (
            <LuCircleCheck size={18} className="mt-0.5 shrink-0 text-green-400" />
          )}
          <div className="flex min-w-0 flex-col">
            <span className={`text-[13px] font-semibold ${dirty ? "text-[#ffc590]" : justApplied ? "text-green-400" : "text-primary-gold/80"}`}>
              {dirty
                ? `${changes.length} ${changes.length === 1 ? "mudança ainda não aplicada" : "mudanças ainda não aplicadas"}`
                : justApplied
                  ? "Aplicado no site!"
                  : "Tudo aplicado"}
            </span>
            <span className="line-clamp-2 text-[11px] leading-snug text-primary-gold/50">
              {dirty
                ? changes.map((change) => change.label).join(" · ")
                : `No ar: ${live.name}${liveTheme !== "default" ? ` · versão ${SITE_THEME_STYLE_LABELS[liveStyle].toLowerCase()}` : ""}`}
            </span>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onPreview}
            className="lg:hidden flex h-10 items-center gap-1.5 rounded-xl border border-primary-gold/25 px-2.5 text-xs font-medium text-primary-gold/80 hover:border-primary-gold/50 hover:text-primary-gold cursor-pointer"
          >
            <LuEye size={15} /> Prévia
          </button>
          {dirty && (
            <button
              type="button"
              onClick={onDiscard}
              disabled={applying}
              title="Volta tudo para o que está no ar"
              className="flex h-10 items-center gap-1.5 rounded-xl border border-primary-gold/20 px-2.5 text-xs font-medium text-primary-gold/65 hover:border-primary-gold/45 hover:text-primary-gold cursor-pointer disabled:opacity-40"
            >
              <LuRotateCcw size={14} /> Descartar
            </button>
          )}
          <button
            type="button"
            onClick={onApply}
            disabled={!dirty || applying}
            className="flex h-10 flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-xl bg-primary-gold px-4 text-[13px] font-bold text-primary-black shadow-[0_6px_18px_rgba(230,197,107,0.25)] transition-all hover:bg-primary-gold/90 cursor-pointer disabled:cursor-not-allowed disabled:bg-primary-gold/20 disabled:text-primary-gold/45 disabled:shadow-none"
          >
            {applying ? (
              <span className="animate-pulse">Aplicando…</span>
            ) : (
              <>
                <LuCheck size={15} strokeWidth={3} />
                <span className="whitespace-nowrap">
                  Aplicar<span className="hidden min-[400px]:inline"> no site</span>
                </span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Prévia em tela cheia (celular e tablet). */
export function PreviewOverlay({
  theme,
  parts,
  dirty,
  device,
  onDevice,
  onClose,
}: {
  theme: SiteThemeId;
  parts: SiteThemeParts;
  dirty: boolean;
  device: PreviewDevice;
  onDevice: (device: PreviewDevice) => void;
  onClose: () => void;
}) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  useBackToClose(true, onClose, { esc: false });
  useEffect(() => {
    const measure = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    measure();
    window.addEventListener("resize", measure);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Prévia do tema" className="fixed inset-0 z-[80] flex flex-col items-center gap-3 bg-black/90 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="flex w-full max-w-md items-center justify-between gap-2" onClick={(e) => e.stopPropagation()}>
        <DeviceToggle device={device} onChange={onDevice} />
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar a prévia"
          className="flex h-9 w-9 items-center justify-center rounded-full border border-primary-gold/30 text-primary-gold/80 hover:text-primary-gold cursor-pointer"
        >
          <LuX size={17} />
        </button>
      </div>
      <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${dirty ? "bg-[#ff9a3c]/15 text-[#ffb36b]" : "bg-green-500/15 text-green-400"}`}>
        {dirty ? "Prévia — ainda não aplicada no site" : "Igual ao site agora"}
      </span>
      <div onClick={(e) => e.stopPropagation()}>
        {size.w > 0 && <DeviceFrame theme={theme} parts={parts} device={device} maxWidth={size.w - 32} maxHeight={size.h - 130} />}
      </div>
    </div>,
    document.body,
  );
}
