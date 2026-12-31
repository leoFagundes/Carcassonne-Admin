"use client";

/**
 * Colunas iguais do Ao vivo (Blocos e Mesas): quantas cabem na largura que a
 * tela tem agora. A conta é feita aqui (e não só no CSS) porque uma conta junta
 * ocupa várias colunas e precisa saber quantas existem para não passar da tela.
 */
import { useCallback, useEffect, useRef, useState } from "react";

export const gridCols = (n: number) => ({ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` });
export const spanCols = (n: number) => ({ gridColumn: `span ${n} / span ${n}` });

/** `phone`: colunas fixas no celular (área com menos de 560 px). */
export function useColumns(min: number, gap: number, phone: number): [(el: HTMLElement | null) => void, number] {
  const [cols, setCols] = useState(phone);
  const seen = useRef<ResizeObserver | null>(null);
  const ref = useCallback(
    (el: HTMLElement | null) => {
      seen.current?.disconnect();
      if (!el) return;
      const measure = () => {
        const w = el.clientWidth;
        if (w) setCols(w < 560 ? phone : Math.max(phone, Math.floor((w + gap) / (min + gap))));
      };
      measure();
      seen.current = new ResizeObserver(measure);
      seen.current.observe(el);
    },
    [min, gap, phone],
  );
  useEffect(() => () => seen.current?.disconnect(), []);
  return [ref, cols];
}

/** Título de uma parte da tela, com a contagem. */
export function PartTitle({ children, count }: { children: string; count: number }) {
  return (
    <h3 className="flex items-baseline gap-2 px-0.5 text-sm font-semibold text-primary-gold/90">
      {children} <span className="font-normal text-primary-gold/60 tabular-nums">{count}</span>
    </h3>
  );
}
