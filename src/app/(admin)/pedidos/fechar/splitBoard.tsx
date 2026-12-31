"use client";

/**
 * Quem paga o quê: um quadro só, na área grande da tela. Cada item é uma linha
 * e cada comanda (ou pessoa) um botão ao lado: aceso = paga. Dois ou mais acesos
 * dividem o valor. Nada abre nem fecha, e nada rola por dentro.
 * Mesa separada em contas: "dividir com outra conta" mostra, na linha, as comandas
 * das outras contas do grupo (a parte vai para a conta de cada uma).
 */
import { useState } from "react";
import { LuArrowRight, LuLink2, LuRotateCcw } from "react-icons/lu";
import type { BillRow } from "@/pedidos/bill";
import { splitByShares } from "@/caixa/calc";
import { formatBRL } from "@/rental/money";

export type BoardColumn = { id: string; label: string; name?: string };
/** Comandas das outras contas, na linha: peso, quanto fica com cada uma e se já fechou. */
export type BoardOutside = { weights: number[]; amounts: number[]; fixed: boolean[] };
type Props = {
  rows: BillRow[];
  columns: BoardColumn[];
  /** Total de cada coluna (com serviço). */
  totals: number[];
  /** Peso de cada coluna na linha; `moved`: mudou do normal. */
  weightsOf: (row: BillRow) => { weights: number[]; moved: boolean };
  /** null = voltar ao normal. */
  onWeights: (row: BillRow, weights: number[] | null) => void;
  onReset: () => void;
  /** Comandas de outras contas do grupo (`name`: "Conta 2"); os pesos delas vêm depois dos das colunas. */
  outside?: BoardColumn[];
  outsideOf?: (row: BillRow) => BoardOutside;
  /** Título de cada bloco de linhas (de quem é o item). */
  groupOf?: (row: BillRow) => string;
  units: boolean;
  help: string;
  /** Sem ele, o quadro fica sem o pé (a tela tem o seu, com os totais). */
  onPay?: () => void;
};

const money = (c: number) => (c / 100).toFixed(2).replace(".", ",");

export default function SplitBoard({ rows, columns, totals, weightsOf, onWeights, onReset, outside = [], outsideOf, groupOf, units, help, onPay }: Props) {
  const [unitRows, setUnitRows] = useState<Record<string, boolean>>({});
  const [entradas, setEntradas] = useState(false);
  // Linhas em que as comandas das outras contas estão à mostra
  const [openOut, setOpenOut] = useState<Record<string, boolean>>({});
  const whole = (r: BillRow) => (r.share?.dir === "out" ? r.share.wholeCents : r.netCents);
  const live = rows.filter((r) => whole(r) > 0);
  const anyMoved = live.some((r) => weightsOf(r).moved);
  // Entradas sem mudança: uma linha só (cada um paga a sua)
  const folded = units && !entradas ? live.filter((r) => r.type === "entrada" && !weightsOf(r).moved) : [];
  const shown = live.filter((r) => !folded.includes(r));
  const wide = columns.length > 5;

  const tap = (r: BillRow, i: number, w: number[], byUnit: boolean) => {
    if (byUnit) {
      // Cada toque passa uma unidade para esta comanda, tirando de quem tem mais
      const cur = w.reduce((a, b) => a + b, 0) === r.qty ? [...w] : w.map((x) => (x ? 1 : 0));
      let left = r.qty - cur.reduce((a, b) => a + b, 0);
      for (let k = 0; left > 0 && cur.some(Boolean); k = (k + 1) % cur.length)
        if (cur[k]) {
          cur[k]++;
          left--;
        }
      const from = cur.map((x, k) => (k === i ? -1 : x)).reduce((best, x, k, a) => (x > a[best] ? k : best), i === 0 ? 1 : 0);
      if (cur[from] > 0) {
        cur[from]--;
        cur[i]++;
      }
      return onWeights(r, cur);
    }
    const next = w.map((x, k) => (k === i ? (x ? 0 : 1) : x ? 1 : 0));
    if (next.some(Boolean)) onWeights(r, next);
  };

  let last = "";
  return (
    <section aria-label="Quem paga o quê" className="flex flex-col rounded-2xl border border-primary-gold/12 bg-secondary-black/40">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 pt-3 sm:px-4">
        <p className="min-w-0 flex-1 basis-60 text-sm leading-snug text-primary-gold/75">{help}</p>
        {anyMoved && (
          <button type="button" onClick={onReset} className="flex h-9 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-sm text-primary-gold/80 hover:bg-primary-gold/10 hover:text-primary-gold">
            <LuRotateCcw size={14} aria-hidden /> Desfazer tudo
          </button>
        )}
      </div>

      <ul className="flex flex-col px-3 pb-2 pt-1 sm:px-4">
        {shown.map((r) => {
          const { weights: own, moved } = weightsOf(r);
          const out = r.share?.dir !== "in" && outside.length ? (outsideOf?.(r) ?? null) : null;
          const anyFixed = !!out?.fixed.some(Boolean);
          const weights = [...own, ...(out?.weights ?? [])];
          const sum = weights.reduce((a, b) => a + b, 0);
          const canUnit = units && r.qty > 1 && r.qty <= 10 && !anyFixed;
          const showOut = !!out && (r.share?.dir === "out" || !!openOut[r.key]);
          const byUnit = canUnit && (unitRows[r.key] ?? (moved && sum === r.qty && weights.some((w) => w > 1)));
          const amounts = [...splitByShares(r.netCents, own), ...(out?.amounts ?? [])];
          const group = groupOf?.(r) ?? "";
          const head = group !== last ? group : "";
          last = group;
          return (
            <li key={r.key} className="flex flex-col">
              {head && <h3 className="pb-0.5 pt-2.5 text-xs font-semibold text-primary-gold/60">{head}</h3>}
              <div className={`flex gap-x-3 gap-y-1.5 border-t border-primary-gold/10 py-1.5 ${wide ? "flex-col" : "max-sm:flex-col sm:items-center"}`}>
                <span className="flex min-w-0 flex-1 flex-col leading-snug">
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="min-w-0 text-sm text-primary-gold/95">
                      {r.qty}x {r.label}
                    </span>
                    <span className="shrink-0 text-sm text-primary-gold/65 tabular-nums">{formatBRL(whole(r))}</span>
                  </span>
                  {r.share?.dir === "in" && <span className="text-xs text-sky-200/80">{r.share.note}. Muda na conta de lá.</span>}
                  {(canUnit || moved || out) && (
                    <span className="flex flex-wrap gap-x-3 text-xs">
                      {canUnit && (
                        <button type="button" onClick={() => setUnitRows((u) => ({ ...u, [r.key]: !byUnit }))} className="cursor-pointer py-0.5 text-primary-gold/70 underline decoration-primary-gold/30 underline-offset-2 hover:text-primary-gold">
                          {byUnit ? "dividir o valor" : "separar por unidade"}
                        </button>
                      )}
                      {out && !showOut && (
                        <button type="button" onClick={() => setOpenOut((o) => ({ ...o, [r.key]: true }))} className="flex cursor-pointer items-center gap-1 py-0.5 text-primary-gold/70 underline decoration-primary-gold/30 underline-offset-2 hover:text-primary-gold">
                          <LuLink2 size={12} aria-hidden /> dividir com outra conta
                        </button>
                      )}
                      {moved && !anyFixed && (
                        <button type="button" onClick={() => onWeights(r, null)} className="cursor-pointer py-0.5 text-sky-200/90 underline decoration-sky-200/30 underline-offset-2 hover:text-sky-100">
                          desfazer
                        </button>
                      )}
                    </span>
                  )}
                </span>
                <span role="group" aria-label={`Quem paga ${r.qty}x ${r.label}`} className="flex shrink-0 flex-wrap gap-1.5">
                  {columns.map((c, i) => {
                    const on = weights[i] > 0;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        aria-pressed={on}
                        aria-label={`${c.label}${byUnit ? `: ${weights[i]} de ${r.qty}` : ""}`}
                        onClick={() => tap(r, i, weights, byUnit)}
                        className={`flex h-11 min-w-16 cursor-pointer flex-col items-center justify-center rounded-lg border px-1.5 leading-none tabular-nums transition-colors max-sm:flex-1 ${
                          on ? (moved ? "border-sky-200 bg-sky-200 text-primary-black" : "border-primary-gold bg-primary-gold text-primary-black") : "border-primary-gold/20 text-primary-gold/60 hover:border-primary-gold/60 hover:text-primary-gold"
                        }`}
                      >
                        <span className="text-sm font-bold">{c.label}</span>
                        {on && <span className="mt-1 text-[11px] font-medium">{byUnit ? `${weights[i]} un.` : money(amounts[i])}</span>}
                      </button>
                    );
                  })}
                </span>
                {showOut && out && (
                  <span role="group" aria-label={`Comandas de outras contas em ${r.qty}x ${r.label}`} className={`flex shrink-0 flex-wrap gap-1.5 ${wide ? "" : "sm:border-l sm:border-primary-gold/20 sm:pl-3"}`}>
                    {outside.map((c, k) => {
                      const i = own.length + k;
                      const on = weights[i] > 0;
                      // Conta que já fechou só aparece se pagou parte deste item
                      if (out.fixed[k] && !on) return null;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          aria-pressed={on}
                          disabled={out.fixed[k]}
                          aria-label={`${c.label}, ${c.name}${out.fixed[k] ? ", já fechou" : ""}`}
                          onClick={() => tap(r, i, weights, byUnit)}
                          className={`flex h-11 min-w-16 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-1.5 leading-none tabular-nums transition-colors disabled:cursor-not-allowed max-sm:flex-1 ${
                            on ? "border-sky-200 bg-sky-200 text-primary-black disabled:opacity-60" : "border-primary-gold/30 text-primary-gold/60 hover:border-primary-gold/60 hover:text-primary-gold"
                          }`}
                        >
                          <span className="text-sm font-bold">{c.label}</span>
                          <span className="mt-1 whitespace-nowrap text-[11px] font-medium">{on ? (out.fixed[k] ? `${money(amounts[i])} pago` : byUnit ? `${weights[i]} un.` : money(amounts[i])) : c.name}</span>
                        </button>
                      );
                    })}
                  </span>
                )}
              </div>
            </li>
          );
        })}
        {folded.length > 0 && (
          <li className="flex items-center justify-between gap-3 border-t border-primary-gold/10 py-2 text-sm text-primary-gold/75">
            {folded.length === 1 ? "A entrada fica com a comanda dela." : `${folded.length} entradas: cada comanda paga a sua.`}
            <button type="button" onClick={() => setEntradas(true)} className="shrink-0 cursor-pointer py-1 text-primary-gold/80 underline decoration-primary-gold/30 underline-offset-2 hover:text-primary-gold">
              Mudar
            </button>
          </li>
        )}
      </ul>

      {/* Total de cada um, sempre à vista no pé do quadro */}
      {onPay && <div className="sticky bottom-0 flex flex-wrap items-center gap-x-5 gap-y-1.5 rounded-b-2xl border-t border-primary-gold/20 bg-[#1b1713] px-3 py-2.5 sm:px-4">
        {columns.map((c, i) => (
          <span key={c.id} className="flex items-baseline gap-1.5 text-sm tabular-nums">
            <span className="text-primary-gold/70">{c.label}</span>
            <strong className="text-primary-gold">{formatBRL(totals[i] ?? 0)}</strong>
          </span>
        ))}
        <button type="button" onClick={onPay} className="ml-auto flex h-11 cursor-pointer items-center gap-1.5 rounded-xl bg-primary-gold px-4 text-sm font-bold text-primary-black hover:brightness-105 max-sm:w-full max-sm:justify-center lg:hidden">
          Receber <LuArrowRight size={15} aria-hidden />
        </button>
      </div>}
    </section>
  );
}
