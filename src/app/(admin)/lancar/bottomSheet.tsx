"use client";

/**
 * Gaveta que sobe de baixo no celular (cartão no meio da tela no computador).
 * Esc ou tocar fora fecha; o foco entra na gaveta e volta para onde estava.
 */
import { useEffect, useRef, type ReactNode } from "react";
import { LayerContext, useLayerKeys, useNewLayer } from "./layers";
import { LuX } from "react-icons/lu";

type Props = {
  title: ReactNode;
  subtitle?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  /** Botões fixos no pé (sempre à mão, mesmo com a gaveta rolando). */
  footer?: ReactNode;
  /** Gaveta alta (comanda inteira). */
  tall?: boolean;
  /** Seletor do campo que recebe o foco ao abrir. */
  autoFocus?: string;
  /** Cartão largo no computador (listas com colunas). */
  wide?: boolean;
};

export default function BottomSheet({ title, subtitle, onClose, children, footer, tall, autoFocus, wide }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  // Camada própria: Esc fecha e Tab fica aqui com o foco em qualquer lugar; atalhos de trás param
  const layer = useNewLayer();
  useLayerKeys(layer, box, () => close.current());

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const el = box.current;
    const target = (autoFocus && el?.querySelector<HTMLElement>(autoFocus)) || el;
    target?.focus({ preventScroll: true });
    return () => {
      // Volta o foco só se ele ainda estiver dentro da gaveta (senão quem fechou já decidiu)
      if (!document.activeElement || document.activeElement === document.body || el?.contains(document.activeElement)) before?.focus?.({ preventScroll: true });
    };
  }, [autoFocus]);

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-6">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-[2px] animate-[fadeIn_.15s_ease-out]" onClick={() => close.current()} aria-hidden />
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        className={`relative flex w-full flex-col overflow-hidden rounded-t-2xl border border-primary-gold/25 bg-[#17130f] shadow-[0_-12px_40px_rgba(0,0,0,0.55)] outline-none sm:rounded-2xl ${wide ? "sm:max-w-3xl" : "sm:max-w-md"} ${
          tall ? "h-[88dvh] sm:h-auto sm:max-h-[85dvh]" : "max-h-[88dvh] sm:max-h-[85dvh]"
        }`}
        style={{ animation: "sheetUp .2s ease-out" }}
      >
        <style>{`@keyframes sheetUp{from{transform:translateY(24px);opacity:.4}to{transform:none;opacity:1}}@keyframes fadeIn{from{opacity:0}to{opacity:1}}`}</style>
        <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-primary-gold/20 sm:hidden" aria-hidden />
        <div className="flex shrink-0 items-start gap-3 border-b border-primary-gold/10 px-4 pb-3 pt-2.5 sm:pt-4">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <h2 className="text-base font-semibold leading-snug text-primary-gold">{title}</h2>
            {subtitle && <div className="text-xs text-primary-gold/55">{subtitle}</div>}
          </div>
          <button
            type="button"
            onClick={() => close.current()}
            aria-label="Fechar"
            className="-mr-1 flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-primary-gold/50 hover:bg-primary-gold/10 hover:text-primary-gold"
          >
            <LuX size={18} />
          </button>
        </div>
        <LayerContext.Provider value={layer}>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3">{children}</div>
          {footer && (
            <div className="shrink-0 border-t border-primary-gold/10 bg-[#17130f] px-4 pt-3" style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}>
              {footer}
            </div>
          )}
        </LayerContext.Provider>
      </div>
    </div>
  );
}
