"use client";

/**
 * Fechar conta com várias contas (grupo): uma aba por conta, com o total e a
 * situação, e o que vale para todas (imprimir e fechar de uma vez). Alt+1…9
 * escolhe; com o foco nas abas, as setas também.
 */
import { LuCheck, LuCheckCheck, LuLoaderCircle, LuPrinter } from "react-icons/lu";
import { formatBRL } from "@/rental/money";
import { useShortcutLabel } from "../shortcuts";
import type { ContaSummary } from "./contaBlock";

export type ContaTab = { key: string; n: number; numbers: number[]; summary: ContaSummary | null; closed: { totalCents: number } | null };

type Props = {
  tabs: ContaTab[];
  activeKey: string | null;
  onPick: (key: string) => void;
  openTotal: number;
  printing: boolean;
  /** Quantas ainda não saíram (ou mudaram). */
  toPrint: number;
  ready: boolean;
  onPrintAll: () => void;
  onCloseAll: () => void;
};

function status(t: ContaTab): { text: string; tone: string } {
  const s = t.summary;
  if (t.closed) return { text: "fechada", tone: "text-emerald-200" };
  if (!s?.ready) return { text: "carregando…", tone: "opacity-70" };
  if (s.changed) return { text: "impressa · mudou", tone: "text-orange-200" };
  if (s.remainingCents === 0) return { text: "paga, falta fechar", tone: "text-emerald-200" };
  if (s.paidCents > 0) return { text: `falta ${formatBRL(s.remainingCents)}`, tone: "text-orange-200" };
  return s.printed ? { text: "impressa", tone: "text-amber-200" } : { text: "a receber", tone: "opacity-70" };
}

export default function ContaTabs({ tabs, activeKey, onPick, openTotal, printing, toPrint, ready, onPrintAll, onCloseAll }: Props) {
  const openTabs = tabs.filter((t) => !t.closed);
  const printKey = useShortcutLabel("fechar.imprimirTodas");
  const closeKey = useShortcutLabel("fechar.fecharTodas");
  const onKey = (e: React.KeyboardEvent) => {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step || e.altKey || e.ctrlKey || !openTabs.length) return;
    e.preventDefault();
    const i = openTabs.findIndex((t) => t.key === activeKey);
    const next = openTabs[(i + step + openTabs.length) % openTabs.length];
    onPick(next.key);
    const box = e.currentTarget;
    requestAnimationFrame(() => box.querySelector<HTMLElement>('[aria-selected="true"]')?.focus());
  };
  return (
    <div className="mx-auto mt-2.5 flex max-w-6xl flex-wrap items-stretch gap-2">
      <div role="tablist" aria-label="Contas do grupo" onKeyDown={onKey} className="grid max-h-[9.25rem] auto-rows-max max-[359px]:max-h-[5.5rem] min-w-0 flex-1 overflow-y-auto overscroll-contain sm:max-h-none sm:overflow-visible basis-full grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-1.5 lg:basis-0">
        {tabs.map((t) => {
          const on = t.key === activeKey;
          const st = status(t);
          const nums = t.numbers.join(" + ");
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={on}
              tabIndex={on ? 0 : -1}
              disabled={!!t.closed}
              onClick={() => onPick(t.key)}
              title={`Conta ${t.n} · ${nums}${t.closed ? " (fechada)" : ` (Alt+${t.n})`}`}
              className={`flex min-h-12 min-w-0 cursor-pointer items-center gap-2 rounded-xl border px-2 py-1.5 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-gold disabled:cursor-default ${
                on ? "border-primary-gold bg-primary-gold/15" : t.closed ? "border-emerald-300/20 bg-emerald-300/[0.04]" : "border-primary-gold/20 bg-secondary-black/60 hover:border-primary-gold/60"
              }`}
            >
              <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-sm font-bold tabular-nums ${on ? "bg-primary-gold text-primary-black" : t.closed ? "bg-emerald-300/15 text-emerald-200" : "bg-primary-gold/15 text-primary-gold"}`}>
                {t.closed ? <LuCheck size={14} aria-label="fechada" /> : t.n}
              </span>
              <span className="flex min-w-0 flex-1 flex-col leading-tight">
                <span className="truncate font-mono text-[11px] text-primary-gold/75">{nums || "…"}</span>
                <span className="truncate text-sm font-bold text-primary-gold tabular-nums">{t.closed ? formatBRL(t.closed.totalCents) : t.summary?.ready ? formatBRL(t.summary.totalCents) : "…"}</span>
                <span className={`truncate text-[11px] text-primary-gold ${st.tone}`}>{st.text}</span>
              </span>
            </button>
          );
        })}
      </div>
      {openTabs.length > 1 && (
        <div className="flex flex-auto flex-wrap items-center justify-end gap-1.5 lg:flex-none lg:flex-col lg:items-stretch lg:justify-center">
          <button
            type="button"
            onClick={onPrintAll}
            disabled={printing || !toPrint || !ready}
            title={`Imprime as contas que ainda não saíram ou que mudaram (${printKey})`}
            className="flex h-9 flex-auto cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-primary-gold/35 px-3 text-xs max-[359px]:px-1.5 font-semibold text-primary-gold/85 transition-colors hover:border-primary-gold hover:text-primary-gold disabled:cursor-default disabled:opacity-40 lg:flex-none"
          >
            {printing ? <LuLoaderCircle size={13} className="animate-spin" aria-hidden /> : <LuPrinter size={13} aria-hidden />}
            {printing ? "Imprimindo…" : !toPrint ? "Todas impressas" : toPrint === openTabs.length ? `Imprimir as ${toPrint}` : toPrint === 1 ? "Imprimir a que falta" : `Imprimir as ${toPrint} que faltam`}
          </button>
          <button
            type="button"
            onClick={onCloseAll}
            disabled={!ready}
            title={`Receber o que falta e fechar todas (${closeKey})`}
            className="flex h-9 flex-auto cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-primary-gold px-3 text-xs max-[359px]:px-1.5 font-bold text-primary-black transition hover:brightness-105 disabled:opacity-40 lg:flex-none"
          >
            <LuCheckCheck size={14} aria-hidden /> Fechar as {openTabs.length} · <span className="tabular-nums">{formatBRL(openTotal)}</span>
          </button>
        </div>
      )}
    </div>
  );
}
