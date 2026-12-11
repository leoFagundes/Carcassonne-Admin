"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type KeyboardEvent, type SyntheticEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  FloatingFocusManager,
  FloatingPortal,
  autoUpdate,
  flip,
  offset,
  shift,
  useDismiss,
  useFloating,
  useInteractions,
  useRole,
} from "@floating-ui/react";
import { sealSpotsOpen, type SealSpot } from "@/lenda/core";
import { useAlert } from "@/contexts/alertProvider";
import { useLenda } from "@/contexts/lendaProvider";
import { lendaApi } from "@/services/rentalApi";
import BurntPaper from "./burntPaper";
import WaxSeal from "./waxSeal";
import FragmentText from "./fragmentText";
import ItemSketch from "./itemSketch";
import { ScrollOrnament } from "./scroll";
import { DURATION, EASE, INK, INK_GOLD, LendaFont, useReducedMotionSafe } from "./shared";

// Selo escondido da Lenda: só aparece para quem está no capítulo que aponta
// para este lugar. Pequeno (12 px, área de toque de 32 px), com um reflexo
// que atravessa a cera a cada ~6 s. Ao clicar, a cera se ergue e racha, e um
// mini-pergaminho desenrola com o fragmento (que também fica no livro, em
// /lenda). Esc, clicar fora ou no selo de novo fecha.
//
// Quem posiciona é a página (className com `absolute ...`): o selo nunca
// empurra o layout. Cliques, toques e o espaço não sobem para quem está em
// volta (o tabuleiro da cobrinha pausaria o jogo).

const ROD = "linear-gradient(180deg, #b89a62 0%, #efe3c6 38%, #d9c59b 70%, #9c7d45 100%)";
const OPEN = "inset(0% 0% 0% 0%)";
const SHADOW = "drop-shadow(0 10px 12px rgba(0,0,0,0.42)) drop-shadow(0 2px 3px rgba(0,0,0,0.4))";

const stop = (e: SyntheticEvent) => e.stopPropagation();
const stopSpace = (e: KeyboardEvent) => {
  if (e.key === " ") e.stopPropagation();
};

export default function LendaSeal({
  spot,
  when,
  className,
  onOpenChange,
  openSignal = 0,
}: {
  spot: SealSpot;
  when?: boolean;
  className?: string;
  /** Avisa quando o pergaminho abre e fecha (a cobrinha congela enquanto se lê). */
  onOpenChange?: (open: boolean) => void;
  /** Cada valor novo (> 0) abre o pergaminho (a cobrinha acabou de comer o selo). */
  openSignal?: number;
}) {
  const { progress } = useLenda();
  if (!sealSpotsOpen(progress).includes(spot) || when === false) return null;
  return <HiddenSeal spot={spot} className={className} onOpenChange={onOpenChange} openSignal={openSignal} />;
}

function HiddenSeal({
  spot,
  className = "",
  onOpenChange,
  openSignal = 0,
}: {
  spot: SealSpot;
  className?: string;
  onOpenChange?: (open: boolean) => void;
  openSignal?: number;
}) {
  const reduce = useReducedMotionSafe();
  const { addAlert } = useAlert();
  const [fragment, setFragment] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  // Depois de aberto uma vez, a rachadura fica; `burst` reacende o anel dourado
  const [cracked, setCracked] = useState(false);
  const [burst, setBurst] = useState(0);
  const paperRef = useRef<HTMLDivElement>(null);

  // Quem está em volta sabe se o papel está aberto; o selo sumindo conta como fechado
  const onOpenChangeRef = useRef(onOpenChange);
  useEffect(() => {
    onOpenChangeRef.current = onOpenChange;
  }, [onOpenChange]);
  useEffect(() => {
    onOpenChangeRef.current?.(open);
  }, [open]);
  useEffect(() => () => onOpenChangeRef.current?.(false), []);

  const { refs, floatingStyles, context, placement, isPositioned } = useFloating({
    open,
    onOpenChange: setOpen,
    placement: "bottom",
    transform: false,
    whileElementsMounted: autoUpdate,
    middleware: [offset(6), flip({ padding: 12 }), shift({ padding: 12 })],
  });
  const dismiss = useDismiss(context);
  const role = useRole(context, { role: "dialog" });
  const { getReferenceProps, getFloatingProps } = useInteractions([dismiss, role]);

  const reveal = () => {
    setCracked(true);
    setBurst((n) => n + 1);
    setOpen(true);
  };

  async function press() {
    if (busy) return;
    if (open) return setOpen(false);
    if (fragment) return reveal();
    setBusy(true);
    const result = await lendaApi.seal(spot);
    setBusy(false);
    if (!result.ok) {
      addAlert("O selo não abriu. Tente de novo em instantes.");
      return;
    }
    setFragment(result.data.fragment);
    reveal();
  }

  // Recém-comido pela cobrinha: abre sozinho (se já estiver aberto, fica)
  const lastSignal = useRef(0);
  useEffect(() => {
    if (!openSignal || openSignal === lastSignal.current) return;
    lastSignal.current = openSignal;
    if (!open) press();
  }, [openSignal]);

  // O papel desenrola a partir do selo: para baixo, ou para cima se não couber.
  // A primeira medida sai antes de saber o lado; virando, o papel recomeça (key)
  const up = placement.startsWith("top");
  const closed = up ? "inset(100% 0% 0% 0%)" : "inset(0% 0% 100% 0%)";
  const lift = open ? { y: -2, rotate: -9, scale: 1.12 } : busy ? { y: -1.5, rotate: -3, scale: 1.08 } : { y: 0, rotate: 0, scale: 1 };

  return (
    <span className={`inline-flex ${className}`} onClick={stop} onTouchStart={stop} onTouchEnd={stop} onKeyDown={stopSpace}>
      <button
        ref={refs.setReference}
        type="button"
        aria-label="Selo de cera"
        aria-busy={busy || undefined}
        className="relative grid size-8 cursor-pointer place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary-gold"
        {...getReferenceProps({ onClick: press })}
      >
        <motion.span
          className="relative block size-3"
          initial={false}
          animate={reduce ? { y: 0, rotate: 0, scale: 1 } : lift}
          whileHover={reduce || open ? undefined : { scale: 1.18 }}
          transition={{ duration: DURATION.base, ease: EASE }}
        >
          {!reduce && burst > 0 && (
            <motion.span
              key={burst}
              aria-hidden="true"
              className="pointer-events-none absolute -inset-px rounded-full border border-primary-gold/80"
              style={{ boxShadow: "0 0 8px rgba(230,197,107,0.5)" }}
              initial={{ scale: 1, opacity: 0.6 }}
              animate={{ scale: 2.6, opacity: 0 }}
              transition={{ duration: 0.6, ease: EASE }}
            />
          )}
          <WaxSeal size={12} lit className="relative block" />
          {cracked && <Crack reduce={reduce} />}
        </motion.span>
      </button>

      <FloatingPortal>
        <AnimatePresence>
          {open && fragment && (
            <FloatingFocusManager key="paper" context={context} modal={false} initialFocus={paperRef}>
              <motion.div
                ref={refs.setFloating}
                style={{ ...floatingStyles, filter: SHADOW, visibility: isPositioned ? "visible" : "hidden" }}
                className="z-[9000]"
                aria-label="Selo aberto"
                {...getFloatingProps()}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1, transition: { duration: DURATION.micro, ease: EASE } }}
                exit={{ opacity: 0, transition: { duration: DURATION.micro, ease: EASE } }}
              >
                <LendaFont />
                <div className={`flex w-[216px] max-w-[calc(100vw-24px)] ${up ? "flex-col-reverse" : "flex-col"}`}>
                  {/* o rolo de onde o papel desce, preso ao selo */}
                  <div aria-hidden="true" className="relative z-10 mx-[-4px] h-[7px] rounded-full" style={{ background: ROD }} />
                  <motion.div
                    key={up ? "up" : "down"}
                    ref={paperRef}
                    tabIndex={-1}
                    className="relative overflow-hidden px-6 pb-6 pt-5 text-center outline-none"
                    style={{ color: INK }}
                    initial={reduce ? { opacity: 0, clipPath: OPEN } : { opacity: 1, clipPath: closed }}
                    animate={{ opacity: 1, clipPath: OPEN }}
                    transition={reduce ? { duration: DURATION.reduced } : { duration: DURATION.scene, ease: EASE }}
                  >
                    <BurntPaper seed={31} edge={3} ragged={9} />
                    <motion.div
                      className="relative flex flex-col items-center gap-2.5"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={reduce ? { duration: DURATION.reduced } : { duration: DURATION.base, delay: DURATION.micro, ease: EASE }}
                    >
                      <span className="font-cinzel text-[10px] font-semibold uppercase tracking-[0.3em]" style={{ color: INK_GOLD }}>
                        Sob o selo
                      </span>
                      <ScrollOrnament />
                      <ItemSketch spot={spot} className="h-[72px]" />
                      <p
                        className={
                          fragment.length > 16
                            ? "lenda-serif break-words text-center text-[16px] font-semibold leading-snug"
                            : "font-cinzel break-words text-[21px] font-semibold uppercase leading-tight tracking-[0.16em]"
                        }
                      >
                        <FragmentText text={fragment} />
                      </p>
                      <p className="lenda-serif text-[12.5px] italic leading-snug" style={{ color: INK }}>
                        Guardado no{" "}
                        <Link
                          href="/lenda"
                          className="underline decoration-1 underline-offset-2 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[#7d5408]"
                          style={{ color: INK_GOLD }}
                          onClick={() => setOpen(false)}
                        >
                          livro da lenda
                        </Link>
                        .
                      </p>
                    </motion.div>
                  </motion.div>
                </div>
              </motion.div>
            </FloatingFocusManager>
          )}
        </AnimatePresence>
      </FloatingPortal>
    </span>
  );
}

/** Rachadura fina na cera: escura com um fio de luz, riscada em 240 ms. */
function Crack({ reduce }: { reduce: boolean }) {
  const d = "M3.4 3.6 L5.4 5.5 L4.9 6.9 L7.9 8.5";
  const draw = reduce ? { initial: false as const } : { initial: { pathLength: 0 }, animate: { pathLength: 1 }, transition: { duration: DURATION.micro, ease: EASE } };
  return (
    <svg aria-hidden="true" viewBox="0 0 12 12" className="pointer-events-none absolute inset-0 size-3 overflow-visible">
      <motion.path d={d} fill="none" stroke="#f4de98" strokeOpacity="0.4" strokeWidth="0.35" strokeLinecap="round" strokeLinejoin="round" transform="translate(0.3 0.3)" {...draw} />
      <motion.path d={d} fill="none" stroke="#2a070a" strokeWidth="0.6" strokeLinecap="round" strokeLinejoin="round" {...draw} />
    </svg>
  );
}
