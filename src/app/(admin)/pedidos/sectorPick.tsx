"use client";

/** Escolher em quais setores imprimir (um ou mais). A escolha fica guardada no aparelho. */
import { useEffect, useState } from "react";
import { LuCheck } from "react-icons/lu";

/** Setores marcados, lembrados neste aparelho por `key`. Um setor só: já vem marcado quando `one`. */
export function useSectorPick(key: string, sectors: string[], one = false): [string[], (s: string) => void] {
  const [picked, setPicked] = useState<string[]>([]);
  useEffect(() => {
    try {
      const raw: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
      if (Array.isArray(raw)) return setPicked(raw.filter((s): s is string => typeof s === "string"));
    } catch {
      // guardado estragado: começa sem nada marcado
    }
    if (one && sectors.length === 1) setPicked(sectors);
  }, [key]);
  const valid = sectors.filter((s) => picked.includes(s));
  const toggle = (s: string) => {
    const next = valid.includes(s) ? valid.filter((x) => x !== s) : [...valid, s];
    setPicked(next);
    localStorage.setItem(key, JSON.stringify(next));
  };
  return [valid, toggle];
}

export default function SectorPick({ sectors, value, onToggle, label }: { sectors: string[]; value: string[]; onToggle: (s: string) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-1.5">
      <span className="text-sm font-semibold text-primary-gold/85">{label}</span>
      <div className="flex flex-wrap gap-2">
        {sectors.map((s) => {
          const on = value.includes(s);
          return (
            <button
              key={s}
              type="button"
              aria-pressed={on}
              onClick={() => onToggle(s)}
              className={`flex h-11 cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 text-sm font-semibold transition-colors ${
                on ? "border-primary-gold bg-primary-gold/15 text-primary-gold" : "border-primary-gold/25 text-primary-gold/80 hover:border-primary-gold/60"
              }`}
            >
              {on && <LuCheck size={14} strokeWidth={3} aria-hidden />} {s}
            </button>
          );
        })}
      </div>
    </div>
  );
}
