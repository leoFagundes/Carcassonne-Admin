"use client";

import "./siteNotice.css";
import { useEffect, useRef, useState } from "react";
import { LuInfo, LuPartyPopper, LuTriangleAlert, LuX } from "react-icons/lu";
import type { SiteNotice } from "@/types";

const ICON = { info: LuInfo, warning: LuTriangleAlert, celebration: LuPartyPopper } as const;

/** Chave por texto: um aviso novo aparece mesmo para quem fechou o anterior. */
const dismissKey = (text: string) => `carcassonne-notice-dismissed:${text.trim().slice(0, 120)}`;

/** O visual da faixa (também usado como prévia no admin). */
export function NoticeBarView({ notice, onClose }: { notice: SiteNotice; onClose?: VoidFunction }) {
  const tone = notice.tone in ICON ? notice.tone : "info";
  const Icon = ICON[tone];
  return (
    <div role="status" data-tone={tone} className="site-notice w-full">
      <div className="mx-auto flex max-w-5xl items-center gap-2.5 py-2 pl-4 pr-2 sm:gap-3 sm:pl-5 sm:pr-3">
        <span className="site-notice-icon">
          <Icon size={14} />
        </span>
        <p className="min-w-0 flex-1 text-[13px] leading-snug sm:text-sm">
          {notice.text}
          {notice.linkUrl && (
            <>
              {" "}
              <a
                href={notice.linkUrl}
                target={notice.linkUrl.startsWith("/") ? undefined : "_blank"}
                rel="noopener noreferrer"
                className="site-notice-link whitespace-nowrap"
              >
                {notice.linkLabel?.trim() || "Saiba mais"}
              </a>
            </>
          )}
        </p>
        {onClose && (
          <button type="button" onClick={onClose} aria-label="Fechar aviso" className="site-notice-close">
            <LuX size={15} />
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Faixa de aviso no topo do site (Configurações → Geral → Aviso no site).
 * Fica presa no alto da tela e informa a altura em --notice-h: a decoração do
 * tema, os cabeçalhos fixos e o começo das páginas descem esse tanto.
 */
export default function SiteNoticeBar({ notice }: { notice: SiteNotice }) {
  const [state, setState] = useState<"hidden" | "shown" | "leaving">("hidden");
  const dock = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let dismissed = false;
    try {
      dismissed = sessionStorage.getItem(dismissKey(notice.text)) === "1";
    } catch {
      // sem armazenamento: mostra
    }
    setState(dismissed ? "hidden" : "shown");
  }, [notice.text]);

  // Altura da faixa → --notice-h (some ao fechar, e as páginas sobem junto)
  useEffect(() => {
    const element = dock.current;
    if (state !== "shown" || !element) return;
    const root = document.documentElement;
    const update = () => root.style.setProperty("--notice-h", `${element.offsetHeight}px`);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--notice-h");
    };
  }, [state]);

  useEffect(() => {
    if (state !== "leaving") return;
    const timer = window.setTimeout(() => setState("hidden"), 320);
    return () => window.clearTimeout(timer);
  }, [state]);

  if (state === "hidden") return null;

  const close = () => {
    setState("leaving");
    try {
      sessionStorage.setItem(dismissKey(notice.text), "1");
    } catch {
      // fecha só nesta visita
    }
  };

  return (
    <div ref={dock} className={`site-notice-dock ${state === "leaving" ? "is-leaving" : ""}`}>
      <NoticeBarView notice={notice} onClose={close} />
    </div>
  );
}
