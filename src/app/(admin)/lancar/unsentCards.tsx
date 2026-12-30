"use client";

/**
 * Tela inicial do Lançar depois de voltar no meio de um pedido:
 *   - UnsentCard: a comanda (ou mesa) com itens não enviados, para continuar ou descartar;
 *   - CarryAsk: outra comanda digitada com itens esperando: levar os itens para
 *     ela, descartar ou cancelar. Nada muda de comanda sem perguntar.
 */
import { useEffect, useRef, useState } from "react";
import { LuArrowRight, LuTrash2 } from "react-icons/lu";

const items = (n: number) => `${n} ${n === 1 ? "item não enviado" : "itens não enviados"}`;

/** Uma linha só, discreta: tocar no nome ou em Continuar volta ao pedido. */
export function UnsentCard({ title, count, onContinue, onDiscard }: { title: string; count: number; onContinue: () => void; onDiscard: () => void }) {
  // Descartar pede um segundo toque
  const [sure, setSure] = useState(false);
  useEffect(() => {
    if (!sure) return;
    const t = setTimeout(() => setSure(false), 4000);
    return () => clearTimeout(t);
  }, [sure]);
  return (
    <div role="status" className="mx-auto flex w-full max-w-xl items-center rounded-xl border border-primary-gold/15 bg-secondary-black/60 pr-1">
      <button type="button" onClick={onContinue} aria-label={`Continuar: ${title}, ${items(count)}`} className="group flex min-h-12 min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-xl py-1.5 pl-3 pr-1 text-left">
        <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full bg-orange-300" />
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block truncate text-sm font-semibold text-primary-gold/90">{title}</span>
          <span className="block truncate text-[13px] text-primary-gold/80">{items(count)}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1 text-[13px] font-semibold text-primary-gold underline-offset-2 group-hover:underline">
          Continuar <LuArrowRight size={14} aria-hidden />
        </span>
      </button>
      <button
        type="button"
        onClick={() => (sure ? onDiscard() : setSure(true))}
        aria-label={sure ? `Confirmar: descartar os itens de ${title}` : `Descartar os itens de ${title}`}
        title="Descartar"
        className={`flex h-10 min-w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[13px] font-semibold transition-colors ${
          sure ? "bg-invalid-color/15 px-2.5 text-invalid-color" : "text-primary-gold/80 hover:text-invalid-color"
        }`}
      >
        {sure ? "Descartar?" : <LuTrash2 size={15} aria-hidden />}
      </button>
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
