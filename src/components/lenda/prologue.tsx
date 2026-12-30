"use client";

import { useEffect, useRef } from "react";
import { useBackToClose } from "@/components/useBackToClose";
import { AnimatePresence, motion } from "framer-motion";
import { STARTED_KEY } from "@/lenda/core";
import RichText from "./richText";
import Scroll, { ScrollOrnament } from "./scroll";
import { DURATION, EASE, INK_GOLD, LendaFont, useReducedMotionSafe } from "./shared";

// Prólogo da Lenda, aberto pela pedra solta do login. É o único capítulo que
// mora no cliente: conta a lenda da Dama Carcas e aponta a porta. Ao abrir,
// marca a lenda como começada neste navegador.

const TITLE = "O último grão";

const STORY = [
  "Por cinco anos, o exército de Carlos Magno cercou a cidade no alto da colina. Dentro das muralhas, a Dama Carcas governava o que restava: torres firmes e celeiros vazios. Quando sobraram apenas um porco e uma última medida de trigo, ela mandou dar ao animal todo aquele grão e lançá-lo do alto da muralha, aos pés dos sitiantes.",
  "O porco caiu e se abriu no chão, farto de trigo. Do lado de fora, Carlos Magno concluiu que uma cidade capaz de engordar porcos com grão ainda tinha comida para anos, e levantou o cerco. Enquanto as tropas partiam, os sinos tocaram de torre em torre, e o grito correu os muros: [[Carcas sonne]], Carcas faz soar os sinos. Daí, conta a lenda, nasceu o nome: Carcassonne.",
];

const DOOR = "A porta está atrás do seu nome. Entre, e procure o selo.";

export default function Prologue({ open, onClose }: { open: boolean; onClose: () => void }) {
  const reduce = useReducedMotionSafe();
  useBackToClose(open, onClose, { esc: false });
  const closeRef = useRef<HTMLButtonElement>(null);
  const paperRef = useRef<HTMLDivElement>(null);
  // O efeito de abrir roda uma vez por abertura, mesmo que a página recrie o onClose
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    try {
      localStorage.setItem(STARTED_KEY, "1");
    } catch {
      // armazenamento bloqueado: a lenda segue, só não fica marcada
    }

    closeRef.current?.focus({ preventScroll: true });

    // Esc fecha; Tab fica dentro do diálogo (o único alvo é "Fechar")
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCloseRef.current();
      } else if (e.key === "Tab") {
        e.preventDefault();
        closeRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);

    // A página atrás não rola enquanto o pergaminho está aberto
    const root = document.documentElement;
    const overflow = root.style.overflow;
    root.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", onKey);
      root.style.overflow = overflow;
    };
  }, [open]);

  const fade = reduce ? { duration: DURATION.reduced } : { duration: DURATION.base, ease: EASE };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="prologue"
          role="dialog"
          aria-modal="true"
          aria-label={`Prólogo: ${TITLE}`}
          className="fixed inset-0 z-[10000] overflow-y-auto overscroll-contain bg-[#0a0807]/75 backdrop-blur-[3px]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: reduce ? { duration: DURATION.reduced } : { duration: DURATION.micro, ease: EASE } }}
          transition={fade}
          // Clique fora do papel fecha
          onClick={(e) => {
            if (!paperRef.current?.contains(e.target as Node)) onClose();
          }}
        >
          <LendaFont />
          <div className="flex min-h-full items-center justify-center px-4 py-12 sm:py-16">
            <motion.div
              ref={paperRef}
              className="w-full max-w-[540px]"
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, y: 6 }}
              transition={fade}
            >
              <p className="mb-4 flex items-center justify-center gap-3 text-[10px] font-semibold uppercase tracking-[0.3em] text-primary-gold/55">
                <span aria-hidden="true" className="h-px w-8 bg-gradient-to-r from-transparent to-primary-gold/40" />
                <span className="font-cinzel">Prólogo</span>
                <span aria-hidden="true" className="h-px w-8 bg-gradient-to-l from-transparent to-primary-gold/40" />
              </p>

              <Scroll title={TITLE}>
                <div className="flex flex-col gap-4">
                  {STORY.map((p, i) => (
                    <p key={i} className={i === 0 ? "first-letter:float-left first-letter:mr-2 first-letter:mt-1 first-letter:font-[Cinzel,serif] first-letter:text-[42px] first-letter:text-[#7d5408] first-letter:font-semibold first-letter:leading-[0.8]" : ""}>
                      <RichText text={p} />
                    </p>
                  ))}
                </div>

                <ScrollOrnament className="mt-7 mb-5" />
                <p className="text-center italic" style={{ color: INK_GOLD }}>
                  {DOOR}
                </p>

                <div className="mt-8 flex justify-center">
                  <button
                    ref={closeRef}
                    type="button"
                    onClick={onClose}
                    className="font-cinzel h-10 min-w-[120px] cursor-pointer rounded-[3px] border border-[#7d5408]/45 px-5 text-[12px] font-semibold uppercase tracking-[0.2em] text-[#2b2116] outline-hidden transition-colors hover:border-[#7d5408]/80 hover:bg-[#7d5408]/[0.07] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[#7d5408]"
                  >
                    Fechar
                  </button>
                </div>
              </Scroll>
            </motion.div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
