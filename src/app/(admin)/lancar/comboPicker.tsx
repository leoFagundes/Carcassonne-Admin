"use client";

/**
 * Escolha das partes do combo, uma de cada vez (ex.: Pizza → Bebida): tocar já
 * passa para a próxima. No alto, as partes com o que foi escolhido (tocar numa
 * volta nela). O botão fica sempre no pé da gaveta. Combo com uma parte só para
 * escolher: o toque já põe na comanda.
 * Teclado: 1 a 9 escolhe; Enter confirma (ou vai para a parte que falta);
 * Backspace volta uma parte; Esc cancela.
 */
import { useEffect, useRef, useState } from "react";
import { LuCheck, LuChevronLeft } from "react-icons/lu";
import { slotNeedsPick, type LaunchCombo } from "@/pedidos/orders";
import { formatBRL } from "@/rental/money";
import BottomSheet from "./bottomSheet";
import { LayerKeydown } from "./layers";

type Props = {
  combo: LaunchCombo;
  qty: number;
  /** Para quem (mesa). */
  note?: string;
  onConfirm: (picks: Record<string, number>) => void;
  onCancel: () => void;
};

export default function ComboPicker({ combo, qty, note, onConfirm, onCancel }: Props) {
  const list = useRef<HTMLDivElement>(null);
  const slots = combo.slots.filter(slotNeedsPick);
  const [picks, setPicks] = useState<Record<string, number>>({});
  const [step, setStep] = useState(0);
  const slot = slots[step];
  const missing = slots.findIndex((s) => picks[s.id] === undefined);
  const left = slots.filter((s) => picks[s.id] === undefined).length;

  // Parte nova: a lista começa do alto
  useEffect(() => {
    list.current?.scrollIntoView({ block: "nearest" });
  }, [step]);

  const pick = (choice: number) => {
    if (!slot || choice >= slot.choices.length) return;
    const next = { ...picks, [slot.id]: choice };
    if (slots.length === 1) return onConfirm(next);
    setPicks(next);
    // A próxima que falta, a partir desta; tudo escolhido: fica aqui, com o botão pronto
    const order = slots.map((_, i) => (step + 1 + i) % slots.length);
    const to = order.find((i) => next[slots[i].id] === undefined);
    if (to !== undefined) setStep(to);
  };
  const confirm = () => (missing >= 0 ? setStep(missing) : onConfirm(picks));

  const fixed = combo.slots.filter((s) => !slotNeedsPick(s));

  return (
    <BottomSheet
      title={combo.name}
      subtitle={`Código ${combo.code} · ${formatBRL(combo.priceCents)}${note ? ` · ${note}` : ""}`}
      onClose={onCancel}
      autoFocus="[data-combo-picker]"
      footer={
        <div className="flex items-center gap-2">
          {step > 0 && (
            <button
              type="button"
              onClick={() => setStep(step - 1)}
              className="flex h-12 shrink-0 cursor-pointer items-center gap-1 rounded-xl border border-primary-gold/25 pl-2.5 pr-3.5 text-sm font-semibold text-primary-gold/85 transition-colors hover:border-primary-gold/60 hover:text-primary-gold"
            >
              <LuChevronLeft size={18} aria-hidden /> Anterior
            </button>
          )}
          <button
            type="button"
            onClick={confirm}
            disabled={missing >= 0}
            className="flex h-12 min-w-0 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary-gold px-4 text-base font-bold text-primary-black transition hover:brightness-105 disabled:cursor-default disabled:bg-primary-gold/20 disabled:text-primary-gold/80"
          >
            {missing >= 0 ? (
              <span className="truncate text-sm font-semibold">{left === slots.length ? "Escolha uma opção" : `${left === 1 ? "Falta" : "Faltam"}: ${slots.filter((s) => picks[s.id] === undefined).map((s) => s.label).join(", ")}`}</span>
            ) : (
              <>
                <LuCheck size={18} strokeWidth={3} aria-hidden /> Adicionar · <span className="tabular-nums">{formatBRL(combo.priceCents * qty)}</span>
              </>
            )}
          </button>
        </div>
      }
    >
      <LayerKeydown
        onKey={(e) => {
          if (e.ctrlKey || e.altKey || e.metaKey) return;
          if (/^[1-9]$/.test(e.key)) {
            e.preventDefault();
            pick(Number(e.key) - 1);
          } else if (e.key === "Backspace" && step > 0) {
            e.preventDefault();
            setStep(step - 1);
          } else if (e.key === "Enter") {
            // Botão em foco (Tab): o Enter é dele, a não ser que já esteja escolhido
            const b = e.target instanceof Element ? e.target.closest("button") : null;
            if (b && b.getAttribute("aria-checked") !== "true") return;
            e.preventDefault();
            confirm();
          }
        }}
      />
      <div ref={list} tabIndex={-1} data-combo-picker className="flex flex-col gap-3 pb-1 outline-none">
        {slots.length > 1 && (
          <ol aria-label="Partes do combo" className="flex flex-wrap gap-1.5">
            {slots.map((s, i) => {
              const chosen = picks[s.id] !== undefined ? s.choices[picks[s.id]] : null;
              const here = i === step;
              return (
                <li key={s.id} className="min-w-0 max-w-full">
                  <button
                    type="button"
                    onClick={() => setStep(i)}
                    aria-current={here ? "step" : undefined}
                    className={`flex min-h-10 max-w-full cursor-pointer items-center gap-1.5 rounded-full border py-1 pl-1.5 pr-3 text-left text-[13px] font-semibold leading-tight transition-colors ${
                      here ? "border-primary-gold bg-primary-gold/15 text-primary-gold" : "border-primary-gold/20 text-primary-gold/80 hover:border-primary-gold/50"
                    }`}
                  >
                    <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[13px] font-bold ${chosen ? "bg-primary-gold text-primary-black" : "bg-primary-gold/15 text-primary-gold"}`}>
                      {chosen ? <LuCheck size={13} strokeWidth={3} aria-label="escolhida" /> : i + 1}
                    </span>
                    <span className="min-w-0 truncate">{chosen ? chosen.name : s.label}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        )}
        {slot && (
          <div className="flex flex-col gap-2">
            <h3 id="combo-parte" className="text-base font-bold text-primary-gold" aria-live="polite">
              {slot.qty > 1 ? `${slot.qty}x ` : ""}
              {slot.label}
              {slots.length > 1 && <span className="ml-2 text-[13px] font-normal text-primary-gold/85">parte {step + 1} de {slots.length}</span>}
            </h3>
            <div role="radiogroup" aria-labelledby="combo-parte" className="grid grid-cols-2 gap-2">
              {slot.choices.map((c, ci) => {
                const on = picks[slot.id] === ci;
                return (
                  <button
                    key={`${c.itemId}:${c.optionId}`}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => pick(ci)}
                    className={`flex min-h-13 min-w-0 cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm font-medium leading-snug transition-colors active:scale-[0.98] ${
                      on ? "border-primary-gold bg-primary-gold text-primary-black" : "border-primary-gold/25 text-primary-gold/90 hover:border-primary-gold/60"
                    }`}
                  >
                    {ci < 9 && <span className={`hidden font-mono text-[13px] lg:inline ${on ? "text-primary-black/70" : "text-primary-gold/80"}`}>{ci + 1}</span>}
                    <span className="min-w-0 [overflow-wrap:anywhere]">{c.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
        {fixed.length > 0 && (
          <p className="text-[13px] leading-snug text-primary-gold/85">
            Já inclui: {fixed.map((s) => `${s.qty > 1 ? `${s.qty}x ` : ""}${s.choices[0]?.name ?? s.label}`).join(" · ")}
          </p>
        )}
      </div>
    </BottomSheet>
  );
}
