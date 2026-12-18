"use client";

/**
 * "1002,2" com a 1002 aberta na mesa 1: antes de abrir o cardápio, um toque
 * escolhe entre levar a comanda para a mesa digitada ou deixar onde está.
 * Teclado: o foco começa em "Mudar" (o que foi digitado: Enter confirma),
 * setas trocam, Esc volta ao campo.
 */
import { useEffect, type RefObject } from "react";
import { LuArrowRight, LuMapPin } from "react-icons/lu";

type Props = {
  ask: { number: number; from: number; to: number };
  buttons: RefObject<(HTMLButtonElement | null)[]>;
  onChoose: (keep: boolean) => void;
  onCancel: () => void;
};

export default function TableMoveAsk({ ask, buttons, onChoose, onCancel }: Props) {
  const { number, from, to } = ask;
  // Enter confirma o que foi digitado (mudar); a seta troca para manter
  useEffect(() => {
    buttons.current?.[1]?.focus({ preventScroll: true });
  }, [buttons, number, from, to]);
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onCancel();
    } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      buttons.current?.[e.key === "ArrowLeft" ? 0 : 1]?.focus();
    }
  };
  const base =
    "flex min-h-14 cursor-pointer flex-col items-center justify-center rounded-xl px-2 py-1.5 leading-tight transition active:scale-[0.98] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2";

  return (
    <div role="group" aria-labelledby="lancar-mesa-pergunta" onKeyDown={onKeyDown} className="flex flex-col gap-2.5 rounded-xl border border-orange-300/50 bg-[#1d150d]/95 p-3 backdrop-blur-md">
      <p id="lancar-mesa-pergunta" className="flex items-center gap-2 text-sm text-orange-100">
        <LuMapPin size={16} className="shrink-0 text-orange-300" aria-hidden />
        <span>
          A comanda <strong className="font-mono">{number}</strong> já está na <strong>mesa {from}</strong>.
        </span>
      </p>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          ref={(el) => {
            if (buttons.current) buttons.current[0] = el;
          }}
          onClick={() => onChoose(true)}
          className={`${base} border border-primary-gold/40 bg-secondary-black/80 text-primary-gold hover:border-primary-gold/70 focus-visible:outline-primary-gold`}
        >
          <span className="text-base font-bold">Manter na {from}</span>
          <span className="text-[11px] text-primary-gold/65">só lança os itens</span>
        </button>
        <button
          type="button"
          ref={(el) => {
            if (buttons.current) buttons.current[1] = el;
          }}
          onClick={() => onChoose(false)}
          className={`${base} bg-orange-300 text-primary-black hover:brightness-105 focus-visible:outline-orange-200`}
        >
          <span className="flex items-center gap-1 text-base font-bold">
            Mudar <span className="font-mono">{from}</span> <LuArrowRight size={15} aria-hidden /> <span className="font-mono">{to}</span>
          </span>
          <span className="text-[11px] font-semibold text-primary-black/70">a comanda vai para a mesa {to}</span>
        </button>
      </div>
    </div>
  );
}
