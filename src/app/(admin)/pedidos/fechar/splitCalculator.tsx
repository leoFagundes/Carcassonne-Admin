"use client";

/**
 * Calculadora de divisão só para consultar (tela do garçom): Igual ou Por
 * item, com as mesmas peças do fechamento. Não grava nada: quem registra os
 * pagamentos é o fechamento.
 */
import { useMemo, useState } from "react";
import { splitByOwners, splitEqual } from "@/pedidos/bill";
import type { SplitSource } from "@/pedidos/pendingConta";
import { formatBRL } from "@/rental/money";
import { ItemOwners, People, radioKeys } from "./splitParts";

type Mode = "igual" | "itens";
const MODES: { id: Mode; label: string }[] = [
  { id: "igual", label: "Igual" },
  { id: "itens", label: "Por item" },
];

export default function SplitCalculator({ source, initialPeople = 2 }: { source: SplitSource; initialPeople?: number }) {
  const [mode, setMode] = useState<Mode>("igual");
  const [people, setPeople] = useState(initialPeople);
  const [owners, setOwners] = useState<Record<string, number[]>>({});
  const shares = useMemo(() => (mode === "igual" ? splitEqual(source.totalCents, people) : splitByOwners(source, owners, people)), [mode, source, people, owners]);

  return (
    <div className="flex flex-col gap-3">
      <div
        role="radiogroup"
        aria-label="Como dividir"
        onKeyDown={(e) =>
          radioKeys(
            e,
            MODES.map((m) => m.id),
            mode,
            setMode,
          )
        }
        className="grid grid-cols-2 gap-1 rounded-xl border border-primary-gold/15 bg-primary-black/40 p-1"
      >
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={mode === m.id}
            tabIndex={mode === m.id ? 0 : -1}
            onClick={() => setMode(m.id)}
            className={`min-h-10 cursor-pointer rounded-lg text-sm font-semibold transition-colors ${mode === m.id ? "bg-primary-gold text-primary-black" : "text-primary-gold/65 hover:text-primary-gold"}`}
          >
            {m.label}
          </button>
        ))}
      </div>
      <People value={people} onChange={setPeople} />
      {mode === "itens" && <ItemOwners rows={source.rows} people={people} owners={owners} onOwners={setOwners} />}
      <ul className="grid grid-cols-2 gap-1.5 sm:grid-cols-3" aria-label="Quanto cada um paga" aria-live="polite">
        {shares.map((cents, i) => (
          <li key={i} className="flex flex-col rounded-xl border border-primary-gold/15 px-3 py-2">
            <span className="text-xs text-primary-gold/60">Pessoa {i + 1}</span>
            <span className="text-base font-bold tabular-nums text-primary-gold">{formatBRL(cents)}</span>
          </li>
        ))}
      </ul>
      <p className="text-[11px] text-primary-gold/45">Total {formatBRL(source.totalCents)}. Os centavos que sobram vão para as primeiras pessoas.</p>
    </div>
  );
}
