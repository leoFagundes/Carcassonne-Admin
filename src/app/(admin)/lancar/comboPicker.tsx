"use client";

/**
 * Escolha das partes do combo (ex.: Bebida: 1 Chopp, 2 Caipirinha).
 * Teclado: 1 a 9 escolhe e passa para a próxima parte; Enter confirma; Esc cancela.
 */
import { useEffect, useRef, useState } from "react";
import { slotNeedsPick, type LaunchCombo } from "@/pedidos/orders";

type Props = {
  combo: LaunchCombo;
  onConfirm: (picks: Record<string, number>) => void;
  onCancel: () => void;
};

export default function ComboPicker({ combo, onConfirm, onCancel }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const slots = combo.slots.filter(slotNeedsPick);
  const [picks, setPicks] = useState<Record<string, number>>({});
  const [current, setCurrent] = useState(0);
  const missing = slots.findIndex((s) => picks[s.id] === undefined);

  useEffect(() => box.current?.focus(), []);

  const pick = (slotIndex: number, choice: number) => {
    const slot = slots[slotIndex];
    if (!slot || choice >= slot.choices.length) return;
    setPicks((p) => ({ ...p, [slot.id]: choice }));
    setCurrent(Math.min(slotIndex + 1, slots.length - 1));
  };

  const confirm = () => {
    if (missing >= 0) return setCurrent(missing);
    onConfirm(picks);
  };

  return (
    <div
      ref={box}
      tabIndex={-1}
      role="group"
      data-combo-picker
      aria-label={`Escolher as partes de ${combo.name}`}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          onCancel();
        } else if (e.key === "Enter") {
          e.preventDefault();
          confirm();
        } else if (/^[1-9]$/.test(e.key)) {
          e.preventDefault();
          pick(current, Number(e.key) - 1);
        }
      }}
      className="flex flex-col gap-3 outline-none"
    >
      {slots.map((slot, si) => (
        <fieldset key={slot.id} className={`flex flex-col gap-1.5 rounded-lg p-2 ${si === current ? "bg-primary-gold/[0.06] ring-1 ring-primary-gold/30" : ""}`}>
          <legend className="sr-only">{slot.label}</legend>
          <span className="text-[11px] font-semibold uppercase tracking-wider text-primary-gold/60">
            {slot.qty > 1 ? `${slot.qty}x ` : ""}
            {slot.label}
          </span>
          <div className="grid grid-cols-2 gap-2">
            {slot.choices.map((c, ci) => {
              const on = picks[slot.id] === ci;
              return (
                <button
                  key={`${c.itemId}:${c.optionId}`}
                  type="button"
                  aria-pressed={on}
                  onClick={() => pick(si, ci)}
                  className={`flex min-h-12 cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-left text-sm leading-snug transition-colors ${
                    on ? "border-primary-gold bg-primary-gold text-primary-black" : "border-primary-gold/25 text-primary-gold/80 hover:border-primary-gold/60"
                  }`}
                >
                  {ci < 9 && <span className={`font-mono text-xs ${on ? "text-primary-black/60" : "text-primary-gold/40"}`}>{ci + 1}</span>}
                  {c.name}
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={confirm}
          className="h-10 cursor-pointer rounded-lg bg-primary-gold px-4 text-sm font-semibold text-primary-black transition hover:brightness-105"
        >
          Adicionar <span className="font-normal opacity-60">Enter</span>
        </button>
        <button type="button" onClick={onCancel} className="h-10 cursor-pointer rounded-lg px-3 text-sm text-primary-gold/60 hover:text-primary-gold">
          Cancelar <span className="opacity-60">Esc</span>
        </button>
        {missing >= 0 && <span className="ml-auto text-[11px] text-orange-300/90">Falta escolher: {slots[missing].label}</span>}
      </div>
    </div>
  );
}
