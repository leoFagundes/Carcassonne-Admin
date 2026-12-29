"use client";

import type { ReactNode } from "react";
import {
  FloatingPortal,
  autoUpdate,
  flip,
  offset,
  shift,
  size,
  useDismiss,
  useFloating,
  useInteractions,
  type Placement,
} from "@floating-ui/react";

/** Margem mínima entre o menu e a borda da tela. */
const EDGE = 8;

/**
 * Menu que abre junto de um botão e nunca sai da tela: troca de lado quando
 * não cabe, desliza para dentro e, se faltar espaço, encolhe e rola.
 * Fica fora da página (portal), então nenhuma caixa com corte o esconde.
 * Fecha ao tocar fora ou com Esc; quem usa fecha ao escolher.
 */
export default function PopoverMenu({
  open,
  onOpenChange,
  label,
  anchor,
  children,
  placement = "bottom-end",
  width = 288,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  label: string;
  /** O botão que abre o menu (pode estar dentro de um Tooltip). */
  anchor: ReactNode;
  children: ReactNode;
  placement?: Placement;
  /** Largura desejada (px); em tela estreita, encolhe até caber. */
  width?: number;
}) {
  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange,
    placement,
    whileElementsMounted: autoUpdate,
    middleware: [
      offset(8),
      flip({ padding: EDGE }),
      shift({ padding: EDGE }),
      size({
        padding: EDGE,
        apply({ availableWidth, availableHeight, elements }) {
          Object.assign(elements.floating.style, {
            maxWidth: `${Math.max(160, availableWidth)}px`,
            maxHeight: `${Math.max(160, availableHeight)}px`,
          });
        },
      }),
    ],
  });
  const dismiss = useDismiss(context);
  const { getReferenceProps, getFloatingProps } = useInteractions([dismiss]);

  return (
    <>
      <div ref={refs.setReference} {...getReferenceProps()} className="relative flex">
        {anchor}
      </div>
      {open && (
        <FloatingPortal>
          <div
            ref={refs.setFloating}
            role="menu"
            aria-label={label}
            style={{ ...floatingStyles, width: `min(${width}px, calc(100vw - ${EDGE * 2}px))` }}
            {...getFloatingProps()}
            className="z-[60] flex flex-col gap-0.5 overflow-y-auto overscroll-contain rounded-xl border border-primary-gold/20 bg-secondary-black p-1.5 text-left shadow-card"
          >
            {children}
          </div>
        </FloatingPortal>
      )}
    </>
  );
}
