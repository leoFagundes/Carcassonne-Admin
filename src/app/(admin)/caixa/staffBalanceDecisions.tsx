"use client";

import { useState } from "react";
import { LuArrowRight, LuCheck, LuUndo2 } from "react-icons/lu";
import { monthLabel, shiftMonth } from "@/caixa/dates";
import type { RepiqueBalance } from "@/caixa/staffCharges";
import type { StaffBalanceDecision } from "@/caixa/types";
import { brl, stampLabel } from "./cashShared";

type Decision = { action: "carry" | "settled"; cents: number; name: string } | null;

const btn =
  "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer disabled:pointer-events-none disabled:opacity-40";

/**
 * Quem ficou devendo no mês (consumo maior que o repique): o gerente decide,
 * pessoa por pessoa, se passa para o mês seguinte ou se foi acertado por fora.
 */
export default function StaffBalanceDecisions({
  ym,
  balances,
  decisions,
  canDecide,
  onDecide,
}: {
  ym: string;
  balances: RepiqueBalance[];
  decisions: Record<string, StaffBalanceDecision>;
  canDecide: boolean;
  onDecide: (staffId: string, decision: Decision) => Promise<void>;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const next = monthLabel(shiftMonth(ym, 1));
  const owing = balances.filter((b) => b.net < 0);
  // Decisão de alguém que não deve mais (o mês foi corrigido depois)
  const stale = Object.entries(decisions).filter(([id]) => !owing.some((b) => b.id === id));
  if (!owing.length && !stale.length) return null;

  const run = async (id: string, d: Decision) => {
    setBusy(id);
    await onDecide(id, d);
    setBusy(null);
  };
  const who = (d: StaffBalanceDecision) => (d.by ? ` · ${d.by.name}${d.at ? ` em ${stampLabel(d.at)}` : ""}` : "");

  return (
    <section className="flex flex-col gap-2" aria-labelledby="owing-title">
      <span id="owing-title" className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#ffbd80]">
        Ficaram devendo
      </span>
      <ul className="flex flex-col gap-2">
        {owing.map((b) => {
          const debt = -b.net;
          const d = decisions[b.id];
          const changed = d && d.cents !== debt;
          return (
            <li key={b.id} className="flex flex-col gap-2 rounded-2xl border border-[#ff9a3c]/30 bg-[#ff9a3c]/[0.05] px-3.5 py-3">
              <span className="text-sm text-primary-gold/90">
                <strong className="text-primary-gold">{b.name}</strong> consumiu mais do que recebe de repique: deve{" "}
                <strong className="tabular-nums text-[#ffbd80]">{brl(debt)}</strong>.
              </span>
              {d ? (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="flex items-center gap-1 text-[#7bd88f]">
                    <LuCheck size={12} />
                    {d.action === "carry" ? `Passado para ${next} (${brl(d.cents)})` : `Acertado por fora (${brl(d.cents)})`}
                    <span className="text-primary-gold/40">{who(d)}</span>
                  </span>
                  {changed && <span className="text-[#ffbd80]">O valor mudou para {brl(debt)} depois disso.</span>}
                  {canDecide && changed && (
                    <button type="button" disabled={busy === b.id} onClick={() => void run(b.id, { action: d.action, cents: debt, name: b.name })} className={`${btn} border-[#ff9a3c]/50 text-[#ffbd80] hover:border-[#ff9a3c]`}>
                      Atualizar para {brl(debt)}
                    </button>
                  )}
                  {canDecide && (
                    <button type="button" disabled={busy === b.id} onClick={() => void run(b.id, null)} className={`${btn} border-primary-gold/20 text-primary-gold/60 hover:border-primary-gold/50 hover:text-primary-gold`}>
                      <LuUndo2 size={12} /> Desfazer
                    </button>
                  )}
                </div>
              ) : canDecide ? (
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={busy === b.id} onClick={() => void run(b.id, { action: "carry", cents: debt, name: b.name })} className={`${btn} border-primary-gold/40 text-primary-gold hover:border-primary-gold`}>
                    <LuArrowRight size={12} /> Passar para {next}
                  </button>
                  <button type="button" disabled={busy === b.id} onClick={() => void run(b.id, { action: "settled", cents: debt, name: b.name })} className={`${btn} border-primary-gold/20 text-primary-gold/70 hover:border-primary-gold/50 hover:text-primary-gold`}>
                    Acertado por fora
                  </button>
                </div>
              ) : (
                <span className="text-xs text-primary-gold/50">Quem configura o caixa decide se passa para o mês seguinte ou se é acertado por fora.</span>
              )}
              <span className="text-[11px] leading-relaxed text-primary-gold/45">
                Passar para {next}: o valor sai do repique dessa pessoa em {next}. Acertado por fora: só fica registrado aqui.
              </span>
            </li>
          );
        })}
        {stale.map(([id, d]) => (
          <li key={id} className="flex flex-wrap items-center gap-2 rounded-2xl border border-primary-gold/15 px-3.5 py-2.5 text-xs text-primary-gold/70">
            <span>
              <strong className="text-primary-gold">{d.name}</strong> não deve mais neste mês, mas ficou registrado:{" "}
              {d.action === "carry" ? `passar ${brl(d.cents)} para ${next}` : `acertado por fora (${brl(d.cents)})`}.
            </span>
            {canDecide && (
              <button type="button" disabled={busy === id} onClick={() => void run(id, null)} className={`${btn} border-primary-gold/20 text-primary-gold/60 hover:border-primary-gold/50 hover:text-primary-gold`}>
                <LuUndo2 size={12} /> Desfazer
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
