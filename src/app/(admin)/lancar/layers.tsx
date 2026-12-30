"use client";

/**
 * Camadas da tela (gaveta, fechar conta, ajuda): o teclado age só na de cima,
 * esteja o foco onde estiver. Atalhos da página param enquanto algo está aberto;
 * Esc fecha a camada de cima; Tab fica dentro dela.
 *
 * Profundidade = camada de dentro + 1 (gaveta aberta dentro do fechar conta fica
 * por cima dele, mesmo montando junto); empate: a que abriu por último.
 */
import { createContext, useContext, useEffect, useId, useMemo, useRef, type ReactNode, type RefObject } from "react";

export type Layer = { id: string; depth: number };

const open: (Layer & { seq: number })[] = [];
let seq = 0;

/** Camada de quem está dentro (null = a página). */
export const LayerContext = createContext<Layer | null>(null);

function top(): Layer | null {
  let best: (Layer & { seq: number }) | null = null;
  for (const l of open) if (!best || l.depth > best.depth || (l.depth === best.depth && l.seq > best.seq)) best = l;
  return best;
}

/** Esta camada (null = a página) é a de cima agora? */
export function isTopLayer(layer: Layer | null): boolean {
  const t = top();
  return layer === null ? t === null : t?.id === layer.id;
}

/** Abre uma camada enquanto o componente existe. */
export function useNewLayer(): Layer {
  const parent = useContext(LayerContext);
  const id = useId();
  const layer = useMemo(() => ({ id, depth: (parent?.depth ?? 0) + 1 }), [id, parent]);
  useEffect(() => {
    const entry = { ...layer, seq: ++seq };
    open.push(entry);
    return () => {
      const i = open.indexOf(entry);
      if (i >= 0) open.splice(i, 1);
    };
  }, [layer]);
  return layer;
}

/** O que está dentro vira uma camada (os atalhos de dentro valem só com ela por cima). */
export function ShortcutLayer({ children }: { children: ReactNode }) {
  const layer = useNewLayer();
  return <LayerContext.Provider value={layer}>{children}</LayerContext.Provider>;
}

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/**
 * Teclado da camada de cima: Esc chama `onEscape` (se ninguém de dentro já tratou)
 * e Tab/Shift+Tab ficam dentro de `box` (foco fora dela: entra no primeiro/último).
 */
export function useLayerKeys(layer: Layer | null, box: RefObject<HTMLElement | null>, onEscape: () => void) {
  const esc = useRef(onEscape);
  esc.current = onEscape;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || !isTopLayer(layer)) return;
      if (e.key === "Escape") {
        e.preventDefault();
        esc.current();
        return;
      }
      if (e.key !== "Tab" || e.ctrlKey || e.altKey || e.metaKey) return;
      const el = box.current;
      if (!el) return;
      const items = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.getClientRects().length > 0);
      const active = document.activeElement as HTMLElement | null;
      if (!items.length) {
        e.preventDefault();
        el.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (!active || !el.contains(active)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && (active === first || active === el)) {
        e.preventDefault();
        last.focus();
      }
    };
    // Fase de bolha: campo de dentro que trata o próprio Esc (e para) vem antes
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [layer, box]);
}

/** Campo de texto em foco (as setas e os números são dele). */
export const isTypingTarget = (t: EventTarget | null) => t instanceof HTMLElement && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);

/**
 * Teclas da camada em que está (pôr dentro do conteúdo da gaveta): valem com o
 * foco em qualquer lugar (até depois de um botão sumir ou travar), e só com ela
 * por cima. Quem já tratou a tecla (preventDefault) vem antes.
 */
export function LayerKeydown({ onKey }: { onKey: (e: KeyboardEvent) => void }) {
  const layer = useContext(LayerContext);
  const fn = useRef(onKey);
  fn.current = onKey;
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || !isTopLayer(layer)) return;
      fn.current(e);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [layer]);
  return null;
}
