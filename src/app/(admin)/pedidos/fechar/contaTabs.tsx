"use client";

/**
 * Fechar conta com várias contas (grupo): uma aba por conta, com o total e a
 * situação, e o que vale para todas (imprimir e fechar de uma vez). Alt+1…9
 * escolhe; com o foco nas abas, as setas também.
 */
import { LuCheck, LuCheckCheck, LuFlaskConical, LuLoaderCircle, LuPrinter } from "react-icons/lu";
import { formatBRL } from "@/rental/money";
import { useShortcutLabel } from "../shortcuts";
import type { ContaSummary } from "./contaBlock";
import { Key } from "./quiet";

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
  return s.printed ? { text: "impressa", tone: "text-amber-200" } : { text: "", tone: "" };
}

export default function ContaTabs({ tabs, activeKey, onPick, openTotal, printing, toPrint, ready, onPrintAll, onCloseAll }: Props) {
  const openTabs = tabs.filter((t) => !t.closed);
  const wide = tabs.some((t) => t.numbers.length > 2);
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
      <div role="tablist" aria-label="Contas do grupo" onKeyDown={onKey} className={`grid min-w-0 flex-1 basis-full gap-1.5 lg:basis-0 ${wide ? "grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(11.5rem,1fr))]" : "grid-cols-[repeat(auto-fill,minmax(6.4rem,1fr))] sm:grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))]"}`}>
        {tabs.map((t) => {
          const on = t.key === activeKey;
          const st = status(t);
          const teste = !!t.summary?.teste;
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
              className={`relative flex min-h-11 min-w-0 cursor-pointer items-center gap-1.5 rounded-lg border px-1.5 py-1 sm:gap-2 sm:px-2 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-gold disabled:cursor-default ${
                teste ? (on ? "border-violet-300 bg-violet-300/15" : "border-dashed border-violet-300/45 hover:border-violet-300/80") : on ? "border-primary-gold bg-primary-gold/15" : t.closed ? "border-emerald-300/20 bg-emerald-300/[0.04]" : "border-primary-gold/12 hover:border-primary-gold/45"
              }`}
            >
              <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-bold sm:h-7 sm:w-7 tabular-nums ${teste ? (on ? "bg-violet-300 text-[#1b1530]" : "bg-violet-300/20 text-violet-100") : on ? "bg-primary-gold text-primary-black" : t.closed ? "bg-emerald-300/15 text-emerald-200" : "bg-primary-gold/15 text-primary-gold"}`}>
                {t.closed ? <LuCheck size={14} aria-label="fechada" /> : t.n}
              </span>
              <span className="flex min-w-0 flex-1 flex-col leading-tight">
                <span className="truncate text-[13px] font-bold text-primary-gold tabular-nums sm:text-sm">{t.closed ? formatBRL(t.closed.totalCents) : t.summary?.ready ? formatBRL(t.summary.totalCents) : "…"}</span>
                <span className="font-mono text-[11px] leading-snug text-primary-gold/70 [overflow-wrap:anywhere]">{nums || "…"}</span>
                {teste && (
                  <span className="flex items-center gap-1 text-[11px] font-semibold leading-snug text-violet-200">
                    <LuFlaskConical size={11} aria-hidden /> teste
                  </span>
                )}
                {st.text && <span className={`text-[11px] leading-snug text-primary-gold ${st.tone}`}>{st.text}</span>}
              </span>
              {!t.closed && <Key>Alt+{t.n}</Key>}
            </button>
          );
        })}
      </div>
      {openTabs.length > 1 && (
        <div className="flex flex-auto flex-wrap items-center justify-end gap-1.5 lg:flex-none lg:flex-nowrap">
          <button
            type="button"
            onClick={onPrintAll}
            disabled={printing || !toPrint || !ready}
            title={`Imprime as contas que ainda não saíram ou que mudaram (${printKey})`}
            className="flex h-9 flex-auto cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap relative rounded-lg border border-primary-gold/15 px-3 text-xs font-semibold text-primary-gold/85 transition-colors hover:border-primary-gold hover:text-primary-gold disabled:cursor-default disabled:opacity-40 lg:flex-none"
          >
            {printing ? <LuLoaderCircle size={13} className="animate-spin" aria-hidden /> : <LuPrinter size={13} aria-hidden />}
            {printing ? "Imprimindo…" : !toPrint ? "Todas impressas" : toPrint === openTabs.length ? `Imprimir as ${toPrint}` : toPrint === 1 ? "Imprimir a que falta" : `Imprimir as ${toPrint} que faltam`}
            <Key>{printKey}</Key>
          </button>
          <button
            type="button"
            onClick={onCloseAll}
            disabled={!ready}
            title={`Receber o que falta e fechar todas: ${formatBRL(openTotal)} (${closeKey})`}
            className="flex h-9 flex-auto cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap relative rounded-lg border border-primary-gold/45 px-3 text-xs font-semibold text-primary-gold transition hover:border-primary-gold hover:bg-primary-gold/10 disabled:opacity-40 lg:flex-none"
          >
            <LuCheckCheck size={14} aria-hidden /> Fechar as {openTabs.length}
            <Key>{closeKey}</Key>
          </button>
        </div>
      )}
    </div>
  );
}
