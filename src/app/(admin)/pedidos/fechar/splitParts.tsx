"use client";

/**
 * Peças da divisão da conta, as mesmas no fechamento (com os pagamentos) e na
 * Calculadora do garçom (só calcula): quantas pessoas e
 * quem consumiu cada linha.
 */
import { LuMinus, LuPlus } from "react-icons/lu";
import { MAX_SPLIT_PEOPLE } from "@/pedidos/pendingConta";
import { formatBRL } from "@/rental/money";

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

type Row = { key: string; label: string; qty: number; netCents: number };

/** Por item: cada linha com os botões 1, 2, 3... de quem consumiu (nenhum marcado = todos). */
export function ItemOwners({ rows, people, owners, onOwners }: { rows: Row[]; people: number; owners: Record<string, number[]>; onOwners: (o: Record<string, number[]>) => void }) {
  const toggle = (key: string, who: number) => {
    const cur = owners[key] ?? [];
    onOwners({ ...owners, [key]: cur.includes(who) ? cur.filter((x) => x !== who) : [...cur, who].sort((a, b) => a - b) });
  };
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-[11px] leading-relaxed text-primary-gold/50">Marque quem consumiu cada linha. Linha sem ninguém marcado é dividida por todos.</p>
      <ul className="flex max-h-72 flex-col gap-1.5 overflow-y-auto pr-1">
        {rows
          .filter((r) => r.netCents > 0)
          .map((r) => (
            <li key={r.key} className="flex flex-col gap-1 rounded-lg border border-primary-gold/10 px-2.5 py-2">
              <span className="flex justify-between gap-2 text-xs text-primary-gold/85">
                <span className="min-w-0 truncate">
                  {r.qty}x {r.label}
                </span>
                <span className="shrink-0 tabular-nums text-primary-gold/60">{formatBRL(r.netCents)}</span>
              </span>
              <span className="flex flex-wrap gap-1" role="group" aria-label={`Quem divide ${r.label}`}>
                {Array.from({ length: people }, (_, i) => {
                  const on = (owners[r.key] ?? []).includes(i);
                  return (
                    <button
                      key={i}
                      type="button"
                      aria-pressed={on}
                      aria-label={`Pessoa ${i + 1}`}
                      onClick={() => toggle(r.key, i)}
                      className={`h-8 min-w-8 cursor-pointer rounded-md border px-1.5 text-xs font-semibold tabular-nums transition-colors ${
                        on ? "border-primary-gold bg-primary-gold text-primary-black" : "border-primary-gold/20 text-primary-gold/60 hover:border-primary-gold/50"
                      }`}
                    >
                      {i + 1}
                    </button>
                  );
                })}
              </span>
            </li>
          ))}
      </ul>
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
