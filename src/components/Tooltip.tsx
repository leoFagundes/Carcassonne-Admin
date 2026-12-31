"use client";

import {
  FloatingArrow,
  FloatingDelayGroup,
  FloatingPortal,
  arrow,
  autoUpdate,
  flip,
  hide,
  offset,
  shift,
  useDelayGroup,
  useDismiss,
  useFloating,
  useFocus,
  useHover,
  useInteractions,
  useRole,
  useTransitionStyles,
  type Placement,
} from "@floating-ui/react";
import { useEffect, useRef, useState, useSyncExternalStore, type PointerEvent, type ReactNode } from "react";

/*
 * Balão de dica do site.
 *
 * - Sempre por cima de tudo: é desenhado no fim da página (portal), então
 *   nenhum card, rolagem ou modal corta ou cobre o balão.
 * - Nunca sai da tela: troca de lado quando não cabe e desliza para dentro
 *   da borda; some se o elemento sair de vista.
 * - Computador: aparece ao passar o mouse (com uma pequena espera; passando
 *   de um botão para o vizinho, já aparece na hora) e ao navegar pelo
 *   teclado. Some ao clicar.
 * - Celular: um toque faz a ação do botão normalmente, sem balão. Segurar o
 *   dedo mostra a dica. Em ícones que só servem de dica (ex.: "?"), um toque
 *   abre e outro toque (ou tocar fora) fecha.
 */

type Direction = "top" | "right" | "left" | "bottom";

type TooltipProps = {
  children: ReactNode;
  content?: ReactNode;
  /** Mesmo papel de `content` (nome antigo, para conteúdo com marcação). */
  contentNode?: ReactNode;
  /** Lado preferido; troca sozinho quando não cabe. */
  direction?: Direction;
  /** Texto longo: balão mais largo, alinhado à esquerda. */
  textWrap?: boolean;
  /** Não mostra o balão (ex.: botão escondido). */
  disabled?: boolean;
  /** Toque/clique abre e fecha (em vez de passar o mouse). */
  clickToStay?: boolean;
  /** Sem efeito: o balão já é sempre desenhado por cima da página. */
  portal?: boolean;
  /** Classes extras da caixa que envolve o elemento. */
  className?: string;
};

const LONG_PRESS_MS = 450;
const TOUCH_HIDE_MS = 1600;
const INTERACTIVE = "button, a[href], input, select, textarea, label, summary, [role='button'], [role='link'], [role='switch'], [role='checkbox'], [role='tab'], [role='menuitem']";

/** Espera para abrir e fechar; entre balões vizinhos o próximo abre na hora. */
export function TooltipProvider({ children }: { children: ReactNode }) {
  return <FloatingDelayGroup delay={{ open: 380, close: 120 }} timeoutMs={350}>{children}</FloatingDelayGroup>;
}

function subscribeReducedMotion(callback: () => void) {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}
export const useReducedMotion = () =>
  useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );

/** Marca o elemento que já tem este balão: o title de dentro dele não abre outro (titleTips.tsx). */
export const TOOLTIP_HOST = "data-tooltip-host";

/** Visual do balão, o mesmo nas dicas de title (titleTips.tsx). */
export const TIP_BOX =
  "relative w-max rounded-lg border border-primary-gold/20 bg-[#1b1916] text-[#f4ecd6] shadow-[0_10px_28px_-8px_rgba(0,0,0,0.75),0_2px_6px_rgba(0,0,0,0.45)] font-medium text-[12.5px] leading-snug tracking-[0.01em]";
export const TIP_ARROW = { width: 11, height: 5, tipRadius: 1.5, fill: "#1b1916", stroke: "rgba(230, 197, 107, 0.2)", strokeWidth: 1 };

export const TIP_NUDGE: Record<string, string> = {
  top: "translateY(3px)",
  bottom: "translateY(-3px)",
  left: "translateX(3px)",
  right: "translateX(-3px)",
};

export default function Tooltip({
  children,
  content,
  contentNode,
  direction = "top",
  textWrap = false,
  disabled = false,
  clickToStay = false,
  className = "",
}: TooltipProps) {
  const body = contentNode ?? content;
  const [open, setOpen] = useState(false);
  const shown = open && !disabled && body !== undefined && body !== null && body !== "";
  const arrowRef = useRef<SVGSVGElement>(null);
  const reduced = useReducedMotion();

  const { refs, floatingStyles, context, middlewareData } = useFloating({
    open: shown,
    onOpenChange: setOpen,
    placement: direction as Placement,
    whileElementsMounted: autoUpdate,
    middleware: [
      offset(8),
      flip({ padding: 8, crossAxis: false, fallbackAxisSideDirection: "start" }),
      shift({ padding: 8 }),
      arrow({ element: arrowRef, padding: 8 }),
      hide({ strategy: "referenceHidden" }),
    ],
  });

  const { delay } = useDelayGroup(context);
  const hover = useHover(context, { enabled: !clickToStay, mouseOnly: true, delay, move: false });
  const focus = useFocus(context, { visibleOnly: true });
  const dismiss = useDismiss(context, { ancestorScroll: true, referencePress: false });
  const role = useRole(context, { role: "tooltip" });
  const { getReferenceProps, getFloatingProps } = useInteractions([hover, focus, dismiss, role]);

  const { isMounted, styles } = useTransitionStyles(context, {
    duration: reduced ? 0 : { open: 140, close: 90 },
    initial: ({ side }) => ({ opacity: 0, transform: `${TIP_NUDGE[side]} scale(0.97)` }),
    open: { opacity: 1, transform: "none" },
  });

  // Toque no celular: segurar mostra; em ícone de dica, tocar alterna
  const press = useRef<{ timer?: number; x: number; y: number; long: boolean }>({ x: 0, y: 0, long: false });
  const hideTimer = useRef<number | undefined>(undefined);
  useEffect(
    () => () => {
      window.clearTimeout(press.current.timer);
      window.clearTimeout(hideTimer.current);
    },
    [],
  );

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse") {
      // Clicou: a dica já cumpriu o papel
      if (clickToStay) setOpen((value) => !value);
      else setOpen(false);
      return;
    }
    window.clearTimeout(hideTimer.current);
    const target = (event.target as Element).closest(INTERACTIVE);
    const interactive = !!target && event.currentTarget.contains(target);
    if (!interactive || clickToStay) {
      setOpen((value) => !value);
      return;
    }
    press.current = { x: event.clientX, y: event.clientY, long: false };
    press.current.timer = window.setTimeout(() => {
      press.current.long = true;
      setOpen(true);
    }, LONG_PRESS_MS);
  };

  const endPress = () => {
    window.clearTimeout(press.current.timer);
    if (press.current.long) hideTimer.current = window.setTimeout(() => setOpen(false), TOUCH_HIDE_MS);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" || press.current.long) return;
    if (Math.hypot(event.clientX - press.current.x, event.clientY - press.current.y) > 10) {
      window.clearTimeout(press.current.timer);
    }
  };

  const referenceHidden = middlewareData.hide?.referenceHidden;

  return (
    <>
      <div
        ref={refs.setReference}
        className={`relative flex items-center justify-center ${className}`}
        {...(!disabled && body ? { [TOOLTIP_HOST]: "" } : {})}
        {...getReferenceProps({
          onPointerDown,
          onPointerMove,
          onPointerUp: endPress,
          onPointerCancel: endPress,
          // Depois de segurar para ver a dica, soltar não aciona o botão nem abre o menu do navegador
          onClickCapture: (event) => {
            if (press.current.long) {
              event.preventDefault();
              event.stopPropagation();
              press.current.long = false;
            }
          },
          onContextMenu: (event) => {
            if (press.current.long || press.current.timer) event.preventDefault();
          },
        })}
      >
        {children}
      </div>
      {isMounted && (
        <FloatingPortal>
          <div
            ref={refs.setFloating}
            style={{ ...floatingStyles, visibility: referenceHidden ? "hidden" : "visible" }}
            className="z-[10000] pointer-events-none"
            {...getFloatingProps()}
          >
            <div
              style={styles}
              className={`${TIP_BOX} ${
                textWrap
                  ? "max-w-[min(18rem,calc(100vw-1rem))] px-3 py-2 text-left"
                  : "max-w-[min(16rem,calc(100vw-1rem))] px-2.5 py-1.5 text-center"
              }`}
            >
              {body}
              <FloatingArrow ref={arrowRef} context={context} {...TIP_ARROW} />
            </div>
          </div>
        </FloatingPortal>
      )}
    </>
  );
}
