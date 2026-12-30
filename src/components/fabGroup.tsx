"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { LuLayoutGrid, LuX } from "react-icons/lu";
import { useBackToClose } from "@/components/useBackToClose";

export type FabItem = { key: string; label: string; icon: ReactNode; onClick: () => void };

const spring = { type: "spring", stiffness: 520, damping: 30, mass: 0.7 } as const;

/**
 * Botões flutuantes agrupados: um botão (grade de quadradinhos) que, tocado, abre os outros em
 * leque para cima, cada um com o nome ao lado (no celular não há dica ao
 * passar o dedo). Fundo escurece; tocar fora, Esc ou escolher fecha.
 * `items`: do mais perto do botão para o mais longe.
 * `contained`: dentro de uma caixa (prévia nas Configurações), sem cobrir a tela
 * e em tamanho menor.
 */
export default function FabGroup({
  items,
  contained = false,
  onOpenChange,
}: {
  items: FabItem[];
  contained?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [open, setOpenState] = useState(false);
  const [mounted, setMounted] = useState(false);
  const reduce = useReducedMotion();
  const listId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const box = contained ? "h-9 w-9 rounded-lg [&_svg]:size-3.5" : "h-12 w-12 rounded-xl";

  const setOpen = (next: boolean) => {
    setOpenState(next);
    onOpenChange?.(next);
  };

  // "Voltar" do celular fecha o leque (na prévia das Configurações, não)
  useBackToClose(open && !contained, () => setOpen(false), { esc: false });

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) return;
    // Teclado: o primeiro botão do leque já fica focado
    const frame = requestAnimationFrame(() => list.current?.querySelector("button")?.focus());
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpenState(false);
      onOpenChange?.(false);
      trigger.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onOpenChange]);

  const backdrop = (
    <AnimatePresence>
      {open && (
        <motion.div
          key="fab-backdrop"
          aria-hidden="true"
          onClick={() => setOpen(false)}
          className={`fab-backdrop ${contained ? "absolute rounded-[inherit]" : "fixed z-[55]"} inset-0`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: 0.25 } }}
          exit={{ opacity: 0, transition: { duration: 0.2, delay: reduce ? 0 : 0.08 } }}
        />
      )}
    </AnimatePresence>
  );

  return (
    <>
      {contained ? backdrop : mounted && createPortal(backdrop, document.body)}
      <div className="relative">
        <AnimatePresence>
          {open && (
            <motion.ul
              key="fab-list"
              id={listId}
              ref={list}
              className={`absolute bottom-full right-0 flex flex-col-reverse items-end ${contained ? "mb-2 gap-2" : "mb-3 gap-3"}`}
            >
              {items.map((item, i) => {
                const back = items.length - 1 - i;
                return (
                  <motion.li
                    key={item.key}
                    className="flex items-center gap-2.5"
                    initial={reduce ? { opacity: 0 } : { opacity: 0, y: 26 + i * 12, scale: 0.35, filter: "blur(8px)" }}
                    animate={{
                      opacity: 1,
                      y: 0,
                      scale: 1,
                      filter: "blur(0px)",
                      transition: reduce ? { duration: 0.15 } : { ...spring, delay: i * 0.05 },
                    }}
                    exit={
                      reduce
                        ? { opacity: 0, transition: { duration: 0.1 } }
                        : { opacity: 0, y: 14 + i * 8, scale: 0.5, filter: "blur(6px)", transition: { duration: 0.16, delay: back * 0.03 } }
                    }
                  >
                    <motion.span
                      className={`fab-label ${contained ? "!px-2 !py-1 !text-[10.5px]" : ""}`}
                      initial={reduce ? { opacity: 0 } : { opacity: 0, x: 16 }}
                      animate={{ opacity: 1, x: 0, transition: reduce ? { duration: 0.15 } : { ...spring, delay: 0.1 + i * 0.05 } }}
                      exit={{ opacity: 0, x: reduce ? 0 : 10, transition: { duration: 0.1 } }}
                    >
                      {item.label}
                    </motion.span>
                    <button
                      type="button"
                      aria-label={item.label}
                      onClick={() => {
                        setOpen(false);
                        item.onClick();
                      }}
                      className={`fab-item flex cursor-pointer items-center justify-center ${box}`}
                    >
                      {item.icon}
                    </button>
                  </motion.li>
                );
              })}
            </motion.ul>
          )}
        </AnimatePresence>

        <motion.button
          ref={trigger}
          type="button"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-label={open ? "Fechar as opções" : "Mais opções"}
          onClick={() => setOpen(!open)}
          whileTap={reduce ? undefined : { scale: 0.9 }}
          className={`fab-trigger relative flex cursor-pointer items-center justify-center ${box} ${open ? "is-open" : ""}`}
        >
          {/* Grade de opções ↔ X: um gira para sair e o outro gira para entrar */}
          <span className="relative flex h-[22px] w-[22px] items-center justify-center">
            <AnimatePresence initial={false}>
              <motion.span
                key={open ? "x" : "grid"}
                className="absolute inset-0 flex items-center justify-center"
                initial={reduce ? { opacity: 0 } : { opacity: 0, rotate: -90, scale: 0.4 }}
                animate={{ opacity: 1, rotate: 0, scale: 1 }}
                exit={reduce ? { opacity: 0 } : { opacity: 0, rotate: 90, scale: 0.4 }}
                transition={reduce ? { duration: 0.1 } : { type: "spring", stiffness: 420, damping: 22 }}
              >
                {open ? <LuX size={contained ? 17 : 22} /> : <LuLayoutGrid size={contained ? 15 : 19} />}
              </motion.span>
            </AnimatePresence>
          </span>
          <AnimatePresence>
            {open && !reduce && (
              <motion.span
                key="fab-burst"
                aria-hidden="true"
                className="fab-burst"
                initial={{ opacity: 0.9, scale: 1 }}
                animate={{ opacity: 0, scale: 1.9, transition: { duration: 0.6, ease: "easeOut" } }}
                exit={{ opacity: 0 }}
              />
            )}
          </AnimatePresence>
        </motion.button>
      </div>
    </>
  );
}
