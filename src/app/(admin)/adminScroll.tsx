"use client";

/**
 * Área rolável do admin, com a seta de voltar ao topo.
 * Quem rola pode ser este div ou a própria página (quase todas têm um
 * `section h-full overflow-y-auto`): a seta segue a última área grande que
 * rolou (listas pequenas por dentro não contam). Aparece depois de ~400px e
 * sobe sozinha quando há uma barra fixa embaixo (Salvar, total do caixa...),
 * para não ficar em cima dela. Trocar de tela some com a seta (a área
 * que rolou era da tela anterior) até a nova tela rolar.
 */
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { LuArrowUp } from "react-icons/lu";

const SHOW_AFTER = 400;
const GAP = 16;

/** Quanto a seta precisa subir para não cobrir barra fixa/grudada embaixo. */
function barHeight(button: HTMLElement): number {
  const vh = window.innerHeight;
  const rect = button.getBoundingClientRect();
  const x = Math.round(rect.left + rect.width / 2);
  let lift = 0;
  // Olha alguns pontos acima da base da tela, na coluna da seta
  for (const y of [vh - 8, vh - 40, vh - 72]) {
    for (const el of document.elementsFromPoint(x, y)) {
      if (button.contains(el)) continue;
      for (let node: HTMLElement | null = el as HTMLElement; node && node !== document.body; node = node.parentElement) {
        const pos = getComputedStyle(node).position;
        if (pos !== "fixed" && pos !== "sticky") continue;
        const r = node.getBoundingClientRect();
        // Tela cheia (modal, fundo) não conta: só barra presa embaixo
        if (r.height > vh * 0.5 || r.bottom < vh - 32) break;
        lift = Math.max(lift, vh - r.top);
        break;
      }
    }
  }
  return lift;
}

export default function AdminScroll({ children }: { children: React.ReactNode }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const [show, setShow] = useState(false);
  const [lift, setLift] = useState(0);
  // Quem está rolando (o div do layout ou a área da página)
  const scrollerRef = useRef<HTMLElement | null>(null);

  const measure = useCallback(() => {
    // A área que rolou saiu da tela (outra página): volta a olhar o div do layout
    if (scrollerRef.current && !scrollerRef.current.isConnected) scrollerRef.current = null;
    const box = scrollerRef.current ?? boxRef.current;
    if (!box || !box.isConnected) return setShow(false);
    const on = box.scrollTop > SHOW_AFTER;
    setShow(on);
    if (on && btnRef.current) setLift(barHeight(btnRef.current));
  }, []);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    let frame = 0;
    const onScroll = (e: Event) => {
      const el = e.target;
      // Só área grande (a página); lista pequena com rolagem própria não conta
      if (el instanceof HTMLElement && el.clientHeight >= window.innerHeight * 0.5) scrollerRef.current = el;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    // scroll não sobe para o pai: escuta na captura para pegar o das páginas
    box.addEventListener("scroll", onScroll, { passive: true, capture: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      box.removeEventListener("scroll", onScroll, { capture: true });
      window.removeEventListener("resize", onScroll);
    };
  }, [measure]);

  // Outra tela: a seta era da anterior; mede de novo quando a nova aparecer
  const pathname = usePathname();
  useEffect(() => {
    scrollerRef.current = null;
    const frame = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(frame);
  }, [pathname, measure]);

  const toTop = () => {
    const box = boxRef.current;
    const scroller = scrollerRef.current ?? box;
    if (!box || !scroller) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    scroller.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
    // Teclado: o foco volta para o começo da página
    box.focus({ preventScroll: true });
  };

  return (
    <div ref={boxRef} tabIndex={-1} className="admin-scroll relative flex-1 p-4 sm:p-6 h-full w-full overflow-y-auto outline-none">
      {children}
      <button
        ref={btnRef}
        type="button"
        onClick={toTop}
        aria-label="Voltar ao topo"
        title="Voltar ao topo"
        tabIndex={show ? 0 : -1}
        aria-hidden={!show}
        style={{ bottom: `calc(${lift + GAP}px + env(safe-area-inset-bottom))` }}
        className={`fixed right-4 z-30 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-primary-gold/40 bg-secondary-black/90 text-primary-gold shadow-lg shadow-black/40 backdrop-blur transition-all duration-200 hover:border-primary-gold hover:bg-primary-gold hover:text-primary-black focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-gold sm:right-6 ${
          show ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-3 opacity-0"
        }`}
      >
        <LuArrowUp size={20} />
      </button>
    </div>
  );
}
