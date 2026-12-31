"use client";

/**
 * Peças da divisão da conta no fechamento: quantas pessoas, e as setas dos
 * grupos de escolha (também usadas no Dividir conta do Lançar).
 */
import { LuMinus, LuPlus } from "react-icons/lu";
import { MAX_SPLIT_PEOPLE } from "@/pedidos/pendingConta";

export function People({ value, onChange, min = 2, label = "Quantas pessoas?" }: { value: number; onChange: (n: number) => void; min?: number; label?: string }) {
  const btn = "flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border border-primary-gold/25 text-primary-gold hover:border-primary-gold/60";
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm text-primary-gold/75">{label}</span>
      <div className="flex items-center gap-1">
        <button type="button" aria-label="Uma pessoa a menos" onClick={() => onChange(Math.max(min, value - 1))} className={btn}>
          <LuMinus size={15} />
        </button>
        <span className="w-10 text-center text-lg font-bold text-primary-gold tabular-nums" aria-live="polite">
          {value}
        </span>
        <button type="button" aria-label="Uma pessoa a mais" onClick={() => onChange(Math.min(MAX_SPLIT_PEOPLE, value + 1))} className={btn}>
          <LuPlus size={15} />
        </button>
      </div>
    </div>
  );
}

/** Setas (e Home/End) trocam a escolha num grupo de botões de rádio. */
export function radioKeys<T>(e: React.KeyboardEvent, list: T[], current: T, pick: (v: T) => void) {
  const i = list.indexOf(current);
  const next =
    e.key === "ArrowRight" || e.key === "ArrowDown"
      ? (i + 1) % list.length
      : e.key === "ArrowLeft" || e.key === "ArrowUp"
        ? (i - 1 + list.length) % list.length
        : e.key === "Home"
          ? 0
          : e.key === "End"
            ? list.length - 1
            : -1;
  if (next < 0 || !list.length) return;
  e.preventDefault();
  pick(list[next]);
  const group = e.currentTarget as HTMLElement;
  requestAnimationFrame(() => group.querySelectorAll<HTMLElement>('[role="radio"]:not([disabled])')[next]?.focus());
}
