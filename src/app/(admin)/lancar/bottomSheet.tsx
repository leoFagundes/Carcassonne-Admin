"use client";

/**
 * Gaveta que sobe de baixo no celular (cartão no meio da tela no computador).
 * Esc, tocar fora ou arrastar para baixo (pela alça, pelo título ou pela lista
 * já no topo) fecha; o foco entra na gaveta e volta para onde estava.
 * Com o teclado do celular aberto, a gaveta sobe e encolhe para caber acima dele.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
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

  // Arrastar para baixo fecha (dedo; o mouse usa o X ou clica fora)
  const scroller = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState(0);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let start: { y: number; t: number; fromList: boolean } | null = null;
    let dragging = false;
    let dy = 0;
    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return (start = null);
      const target = e.target as Node;
      start = { y: e.touches[0].clientY, t: e.timeStamp, fromList: !!scroller.current?.contains(target) };
      dragging = false;
      dy = 0;
    };
    const onMove = (e: TouchEvent) => {
      if (!start) return;
      dy = e.touches[0].clientY - start.y;
      if (!dragging) {
        // Na lista, só puxa a gaveta se ela já estiver no topo (senão é rolagem)
        const listScrolled = start.fromList && (scroller.current?.scrollTop ?? 0) > 0;
        if (listScrolled || dy < -4) {
          start = null;
          return;
        }
        if (dy < 8) return;
        dragging = true;
        start.y += 8;
        dy -= 8;
      }
      e.preventDefault();
      setDrag(Math.max(0, dy));
    };
    const onEnd = (e: TouchEvent) => {
      if (start && dragging) {
        const speed = dy / Math.max(1, e.timeStamp - start.t);
        if (dy > 110 || (dy > 40 && speed > 0.5)) {
          setLeaving(true);
          setTimeout(() => close.current(), 180);
        } else setDrag(0);
      }
      start = null;
      dragging = false;
    };
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd);
    el.addEventListener("touchcancel", onEnd);
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onEnd);
    };
  }, []);
  const held = drag > 0 && !leaving;

  // Teclado do celular: a parte visível da tela encolhe (visualViewport), mas o
  // "fixed" continua no tamanho da tela inteira. Ocupa só a parte visível.
  const [visible, setVisible] = useState<{ top: number; height: number } | null>(null);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      const covered = window.innerHeight - vv.height - vv.offsetTop;
      // Menos que isso é a barra do navegador mexendo, não teclado
      const next = covered > 80 || vv.offsetTop > 0 ? { top: vv.offsetTop, height: vv.height } : null;
      setVisible((v) => (v?.top === next?.top && v?.height === next?.height ? v : next));
      // O campo em foco fica à vista dentro da gaveta
      const el = document.activeElement;
      if (next && el instanceof HTMLElement && box.current?.contains(el)) requestAnimationFrame(() => el.scrollIntoView({ block: "nearest" }));
    };
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, []);
  const fit = visible ? { maxHeight: "calc(100% - 0.5rem)", ...(tall ? { height: "calc(100% - 0.5rem)" } : {}) } : {};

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
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-6" style={visible ? { top: visible.top, height: visible.height, bottom: "auto" } : undefined}>
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-[2px] animate-[fadeIn_.15s_ease-out]"
        style={{ opacity: leaving ? 0 : 1 - Math.min(drag / 500, 0.6), transition: held ? "none" : "opacity .18s ease-out" }}
        onClick={() => close.current()}
        aria-hidden
      />
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        className={`relative flex w-full flex-col overflow-hidden rounded-t-2xl border border-primary-gold/25 bg-[#17130f] shadow-[0_-12px_40px_rgba(0,0,0,0.55)] outline-none sm:rounded-2xl ${wide ? "sm:max-w-3xl" : "sm:max-w-md"} ${
          tall ? "h-[88dvh] sm:h-auto sm:max-h-[85dvh]" : "max-h-[88dvh] sm:max-h-[85dvh]"
        }`}
        style={{
          ...fit,
          animation: "sheetUp .2s ease-out",
          transform: leaving ? "translateY(100%)" : drag ? `translateY(${drag}px)` : undefined,
          transition: held ? "none" : "transform .18s ease-out",
        }}
      >
        <style>{`@keyframes sheetUp{from{transform:translateY(24px);opacity:.4}to{transform:none;opacity:1}}@keyframes fadeIn{from{opacity:0}to{opacity:1}}`}</style>
        <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-primary-gold/20 sm:hidden" aria-hidden />
        <div className="flex shrink-0 items-start gap-3 border-b border-primary-gold/10 px-4 pb-3 pt-2.5 sm:pt-4">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <h2 className="text-base font-semibold leading-snug text-primary-gold">{title}</h2>
            {subtitle && <div className="text-xs text-primary-gold/70">{subtitle}</div>}
          </div>
          <button
            type="button"
            onClick={() => close.current()}
            aria-label="Fechar"
            className="-mr-1 flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-primary-gold/65 hover:bg-primary-gold/10 hover:text-primary-gold"
          >
            <LuX size={18} />
          </button>
        </div>
        <LayerContext.Provider value={layer}>
          <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3">
            {children}
          </div>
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
