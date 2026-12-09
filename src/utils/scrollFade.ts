"use client";

import { useEffect, type RefObject } from "react";

/** Folga para arredondamento de pixel no fim da rolagem. */
const SLACK = 2;

/** Quais bordas de uma fileira que rola de lado escondem conteúdo. */
export function fadeEdges(scrollLeft: number, clientWidth: number, scrollWidth: number): { left: boolean; right: boolean } {
  return {
    left: scrollLeft > SLACK,
    right: scrollLeft + clientWidth < scrollWidth - SLACK,
  };
}

/**
 * Liga o degradê das bordas (classe `scroll-fade` no globals.css) numa fileira
 * que rola de lado: aparece só do lado em que ainda há conteúdo escondido.
 * `shown`: para fileiras que só aparecem depois (liga quando ela existe).
 */
export function useScrollFade(ref: RefObject<HTMLElement | null>, shown = true) {
  useEffect(() => {
    if (!shown) return;
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const { left, right } = fadeEdges(el.scrollLeft, el.clientWidth, el.scrollWidth);
      el.toggleAttribute("data-more-left", left);
      el.toggleAttribute("data-more-right", right);
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    const resize = new ResizeObserver(update);
    resize.observe(el);
    // Os itens chegam depois (carregamento): recalcula quando mudam
    const mutation = new MutationObserver(update);
    mutation.observe(el, { childList: true, subtree: true });
    return () => {
      el.removeEventListener("scroll", update);
      resize.disconnect();
      mutation.disconnect();
    };
  }, [ref, shown]);
}
