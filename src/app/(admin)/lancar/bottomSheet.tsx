"use client";

/**
 * Gaveta que sobe de baixo no celular (cartão no meio da tela no computador).
 * Esc, tocar fora, arrastar para baixo ou o "voltar" do celular fecha; o foco entra na gaveta e volta
 * para onde estava. Arrastar: pela alça ou pelo título sempre; pelo conteúdo, só
 * se ele couber inteiro (onde há rolagem, o dedo só rola, mesmo já no topo).
 * Com o teclado do celular aberto, a gaveta sobe e encolhe para caber acima dele.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { LayerContext, useLayerKeys, useNewLayer } from "./layers";
import { LuX } from "react-icons/lu";
import { useBackToClose } from "@/components/useBackToClose";

type Props = {
  title: ReactNode;
  subtitle?: ReactNode;
  onClose: () => void;
  /** "Voltar" do celular, quando é diferente de fechar (devolver `false` = continua aberta). */
  onBack?: () => unknown;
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

/** O toque começou em algo que rola para cima e para baixo (o conteúdo, uma lista dentro dele, um campo de texto). */
function insideScroll(target: EventTarget | null, box: HTMLElement): boolean {
  for (let el = target instanceof Element ? target : null; el && el !== box; el = el.parentElement)
    if (el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return true;
  return false;
}

export default function BottomSheet({ title, subtitle, onClose, onBack, children, footer, tall, autoFocus, wide }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  // Camada própria: Esc fecha e Tab fica aqui com o foco em qualquer lugar; atalhos de trás param
  const layer = useNewLayer();
  useLayerKeys(layer, box, () => close.current());
  useBackToClose(true, onBack ?? (() => close.current()), { esc: false });

  // Arrastar para baixo fecha (dedo; o mouse usa o X ou clica fora)
  const [drag, setDrag] = useState(0);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let start: { x: number; y: number; t: number } | null = null;
    let dragging = false;
    let dy = 0;
    const onStart = (e: TouchEvent) => {
      // Segundo dedo no meio do arrasto: a gaveta volta para o lugar
      if (dragging) setDrag(0);
      dragging = false;
      dy = 0;
      const one = e.touches.length === 1 && !insideScroll(e.target, el);
      start = one ? { x: e.touches[0].clientX, y: e.touches[0].clientY, t: e.timeStamp } : null;
    };
    const onMove = (e: TouchEvent) => {
      if (!start) return;
      dy = e.touches[0].clientY - start.y;
      if (!dragging) {
        // Para cima ou de lado: não é para fechar
        if (dy < -4 || Math.abs(e.touches[0].clientX - start.x) > Math.max(8, dy)) {
          start = null;
          return;
        }
        // Desde o começo o gesto é da gaveta (senão o navegador rola a página de trás)
        if (e.cancelable) e.preventDefault();
        if (dy < 8) return;
        dragging = true;
        start.y += 8;
        dy -= 8;
      }
      if (e.cancelable) e.preventDefault();
      setDrag(Math.max(0, dy));
    };
    const onEnd = (e: TouchEvent) => {
      if (start && dragging) {
        const speed = dy / Math.max(1, e.timeStamp - start.t);
        // Interrompido pelo sistema (ligação, gesto do celular): não fecha
        if (e.type === "touchend" && (dy > 110 || (dy > 40 && speed > 0.5))) {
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
        className="absolute inset-0 bg-black/60 backdrop-blur-[2px] animate-[sheetFade_.15s_ease-out]"
        style={{ opacity: leaving ? 0 : 1 - Math.min(drag / 500, 0.6), transition: held ? "none" : "opacity .18s ease-out" }}
        onClick={() => close.current()}
        aria-hidden
      />
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        className={`modal-skin relative flex w-full flex-col overflow-hidden rounded-t-2xl border border-primary-gold/25 bg-[#17130f] shadow-[0_-12px_40px_rgba(0,0,0,0.55)] outline-none sm:rounded-2xl ${wide ? "sm:max-w-3xl" : "sm:max-w-md"} ${
          tall ? "h-[88dvh] sm:h-auto sm:max-h-[85dvh]" : "max-h-[88dvh] sm:max-h-[85dvh]"
        }`}
        style={{
          ...fit,
          animation: "sheetUp .2s ease-out",
          transform: leaving ? "translateY(100%)" : drag ? `translateY(${drag}px)` : undefined,
          transition: held ? "none" : "transform .18s ease-out",
        }}
      >
        <div className="flex shrink-0 touch-none justify-center pt-2 sm:hidden" aria-hidden>
          <span className="h-1.5 w-12 rounded-full bg-primary-gold/35" />
        </div>
        <div className="flex shrink-0 touch-none items-start gap-3 border-b border-primary-gold/10 px-4 pb-3 pt-2.5 sm:pt-4">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <h2 className="text-base font-semibold leading-snug text-primary-gold">{title}</h2>
            {subtitle && <div className="text-[13px] text-primary-gold/80">{subtitle}</div>}
          </div>
          <button
            type="button"
            onClick={() => close.current()}
            aria-label="Fechar"
            className="-mr-1 flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-primary-gold/80 hover:bg-primary-gold/10 hover:text-primary-gold"
          >
            <LuX size={18} />
          </button>
        </div>
        <LayerContext.Provider value={layer}>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3">
            {children}
          </div>
          {footer && (
            <div className="shrink-0 border-t border-primary-gold/10 bg-[var(--modal-bg,#17130f)] px-4 pt-3" style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}>
              {footer}
            </div>
          )}
        </LayerContext.Provider>
      </div>
    </div>
  );
}
