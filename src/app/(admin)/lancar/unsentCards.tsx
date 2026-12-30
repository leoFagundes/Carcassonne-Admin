"use client";

/**
 * Tela inicial do Lançar depois de voltar no meio de um pedido:
 *   - UnsentCard: a comanda (ou mesa) com itens não enviados, para continuar ou descartar;
 *   - CarryAsk: outra comanda digitada com itens esperando: levar os itens para
 *     ela, descartar ou cancelar. Nada muda de comanda sem perguntar.
 */
import { useEffect, useRef, useState } from "react";
import { LuArrowRight, LuClipboardList } from "react-icons/lu";
import { formatBRL } from "@/rental/money";

const items = (n: number) => `${n} ${n === 1 ? "item não enviado" : "itens não enviados"}`;

export function UnsentCard({ title, count, totalCents, onContinue, onDiscard }: { title: string; count: number; totalCents: number; onContinue: () => void; onDiscard: () => void }) {
  // Descartar pede um segundo toque
  const [sure, setSure] = useState(false);
  useEffect(() => {
    if (!sure) return;
    const t = setTimeout(() => setSure(false), 4000);
    return () => clearTimeout(t);
  }, [sure]);
  return (
    <div role="status" className="mx-auto flex w-full max-w-xl flex-col gap-3 rounded-2xl border border-orange-300/45 bg-[#1d150d]/95 p-3.5">
      <div className="flex items-start gap-2.5">
        <LuClipboardList size={20} className="mt-0.5 shrink-0 text-orange-300" aria-hidden />
        <p className="min-w-0 flex-1 leading-snug">
          <strong className="block text-base text-primary-gold">{title}</strong>
          <span className="text-sm text-orange-100">
            {items(count)} · <span className="tabular-nums">{formatBRL(totalCents)}</span>
          </span>
        </p>
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => (sure ? onDiscard() : setSure(true))}
          className={`h-12 shrink-0 cursor-pointer rounded-xl border px-3.5 text-sm font-semibold transition-colors ${
            sure ? "border-invalid-color/60 bg-invalid-color/15 text-invalid-color" : "border-primary-gold/25 text-primary-gold/85 hover:border-invalid-color/50 hover:text-invalid-color"
          }`}
        >
          {sure ? "Confirmar" : "Descartar"}
        </button>
        <button type="button" onClick={onContinue} className="flex h-12 min-w-0 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary-gold px-4 text-base font-bold text-primary-black transition hover:brightness-105">
          Continuar <LuArrowRight size={17} aria-hidden />
        </button>
      </div>
    </div>
  );
}

export function CarryAsk({ from, to, count, onCarry, onDiscard, onCancel }: { from: number; to: number; count: number; onCarry: () => void; onDiscard: () => void; onCancel: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  // Sem botão já em foco: Enter sem querer não leva os itens para a comanda errada
  useEffect(() => box.current?.focus({ preventScroll: true }), []);
  const btn = "min-h-12 w-full cursor-pointer rounded-xl px-3 py-2 text-center text-sm font-bold leading-snug transition";
  return (
    <div
      ref={box}
      role="group"
      tabIndex={-1}
      aria-labelledby="lancar-levar-pergunta"
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        onCancel();
      }}
      className="flex flex-col gap-2.5 rounded-xl border border-orange-300/50 bg-[#1d150d]/95 p-3 outline-none"
    >
      <p id="lancar-levar-pergunta" className="text-sm leading-snug text-orange-100">
        A comanda <strong className="font-mono">{from}</strong> tem {items(count)}. O que fazer ao abrir a <strong className="font-mono">{to}</strong>?
      </p>
      <button type="button" onClick={onCarry} className={`${btn} bg-orange-300 text-primary-black hover:brightness-105`}>
        Passar os itens para a {to}
      </button>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={onDiscard} className={`${btn} border border-invalid-color/40 text-invalid-color hover:bg-invalid-color/10`}>
          Descartar os itens
        </button>
        <button type="button" onClick={onCancel} className={`${btn} border border-primary-gold/40 text-primary-gold hover:border-primary-gold/70`}>
          Cancelar
        </button>
      </div>
    </div>
  );
}
