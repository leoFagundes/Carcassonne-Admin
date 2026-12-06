"use client";

/**
 * Dividir a conta: igual (N pessoas), por comanda, por item (cada linha marca
 * quem divide; sem marcação = todos) ou livre. Cada parte tem "Pagar", que
 * preenche o pagamento abaixo com o valor que falta daquela parte.
 */
import { LuCheck, LuMinus, LuPlus } from "react-icons/lu";
import type { BillResult } from "@/pedidos/bill";
import type { SplitMode, SplitShare } from "@/pedidos/contas";
import { formatBRL } from "@/rental/money";

export const MAX_PEOPLE = 30;

const MODES: { id: SplitMode; label: string }[] = [
  { id: "igual", label: "Igual" },
  { id: "comanda", label: "Por comanda" },
  { id: "itens", label: "Por item" },
  { id: "livre", label: "Livre" },
];

type Props = {
  bill: BillResult;
  mode: SplitMode;
  onMode: (m: SplitMode) => void;
  people: number;
  onPeople: (n: number) => void;
  owners: Record<string, number[]>;
  onOwners: (o: Record<string, number[]>) => void;
  shares: SplitShare[];
  /** Quanto já foi pago por parte (pelo nome da parte). */
  paidBy: Record<string, number>;
  onPay: (share: SplitShare) => void;
  comandaCount: number;
};

function People({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm text-primary-gold/75">Pessoas</span>
      <div className="flex items-center gap-1">
        <button type="button" aria-label="Uma pessoa a menos" onClick={() => onChange(Math.max(2, value - 1))} className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border border-primary-gold/25 text-primary-gold hover:border-primary-gold/60">
          <LuMinus size={15} />
        </button>
        <span className="w-10 text-center text-lg font-bold text-primary-gold tabular-nums" aria-live="polite">
          {value}
        </span>
        <button type="button" aria-label="Uma pessoa a mais" onClick={() => onChange(Math.min(MAX_PEOPLE, value + 1))} className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border border-primary-gold/25 text-primary-gold hover:border-primary-gold/60">
          <LuPlus size={15} />
        </button>
      </div>
    </div>
  );
}

export default function SplitPanel({ bill, mode, onMode, people, onPeople, owners, onOwners, shares, paidBy, onPay, comandaCount }: Props) {
  const rows = bill.rows.filter((r) => r.netCents > 0);
  const toggle = (key: string, person: number) => {
    const cur = owners[key] ?? [];
    const next = cur.includes(person) ? cur.filter((p) => p !== person) : [...cur, person].sort((a, b) => a - b);
    onOwners({ ...owners, [key]: next });
  };

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-primary-gold/15 bg-secondary-black/50 p-3" aria-labelledby="split-title">
      <h2 id="split-title" className="text-[11px] font-semibold uppercase tracking-widest text-primary-gold/55">
        Dividir
      </h2>
      <div role="radiogroup" aria-label="Jeito de dividir" className="grid grid-cols-4 gap-1 rounded-xl border border-primary-gold/15 bg-primary-black/40 p-1">
        {MODES.map((m) => {
          const disabled = m.id === "comanda" && comandaCount < 2;
          return (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={mode === m.id}
              disabled={disabled}
              onClick={() => onMode(m.id)}
              className={`min-h-10 cursor-pointer rounded-lg px-1 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${
                mode === m.id ? "bg-primary-gold text-primary-black" : "text-primary-gold/65 hover:text-primary-gold"
              }`}
            >
              {m.label}
            </button>
          );
        })}
      </div>

      {(mode === "igual" || mode === "itens") && <People value={people} onChange={onPeople} />}

      {mode === "itens" && (
        <div className="flex flex-col gap-1.5">
          <p className="text-[11px] leading-relaxed text-primary-gold/50">Marque quem divide cada linha. Linha sem ninguém marcado é dividida por todos.</p>
          <ul className="flex max-h-72 flex-col gap-1.5 overflow-y-auto pr-1">
            {rows.map((r) => (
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
      )}

      {mode === "livre" ? (
        <p className="text-xs leading-relaxed text-primary-gold/55">Registre cada pagamento abaixo com o valor que a pessoa pagar.</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {shares.map((s) => {
            const paid = paidBy[s.label] ?? 0;
            const done = paid >= s.cents && s.cents > 0;
            return (
              <li key={s.label} className="flex items-center gap-2 rounded-lg px-1 py-1">
                <span className="min-w-0 flex-1 text-sm text-primary-gold/80">{s.label}</span>
                <span className="text-sm font-semibold text-primary-gold tabular-nums">{formatBRL(s.cents)}</span>
                {done ? (
                  <span className="flex h-9 w-24 items-center justify-center gap-1 text-xs font-semibold text-emerald-300">
                    <LuCheck size={14} /> pago
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={s.cents <= 0}
                    onClick={() => onPay({ label: s.label, cents: s.cents - paid })}
                    className="h-9 min-w-24 cursor-pointer whitespace-nowrap rounded-lg border border-primary-gold/30 px-2 text-xs font-semibold text-primary-gold/85 transition-colors hover:border-primary-gold disabled:opacity-35"
                  >
                    {paid > 0 ? `Falta ${formatBRL(s.cents - paid)}` : "Pagar"}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
