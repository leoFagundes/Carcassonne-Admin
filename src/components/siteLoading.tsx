"use client";

import "./siteLoading.css";
import Image from "next/image";
import { useEffect, useState } from "react";

/**
 * Tela de carregamento das vitrines: a logo e uma barrinha dourada, cobrindo
 * a página até `done`. Aí some num esmaecer e sai da página. Já vem no HTML
 * do servidor, então nada da página aparece pela metade antes dela.
 */
export default function SiteLoading({ done, label }: { done: boolean; label: string }) {
  const [gone, setGone] = useState(false);

  useEffect(() => {
    if (!done) return;
    const timer = window.setTimeout(() => setGone(true), 380);
    return () => window.clearTimeout(timer);
  }, [done]);

  if (gone) return null;
  return (
    <div className="site-loading" role="status" aria-live="polite" data-leaving={done ? "" : undefined}>
      <Image className="site-loading-logo" src="/images/logo-gold-2.png" alt="" width={88} height={88} priority />
      <div className="site-loading-bar" aria-hidden="true">
        <span />
      </div>
      <span className="sr-only">{done ? "" : label}</span>
    </div>
  );
}
