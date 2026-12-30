"use client";

/**
 * Fechar todas as contas do grupo de uma vez: a forma de pagamento do que falta
 * em cada uma (ou uma só para todas) e fecha em sequência. Conta que não fechar
 * fica aberta, com o motivo; as outras seguem. Dinheiro entra no valor certo:
 * troco, divisão nova ou duas formas na mesma conta são pela própria conta.
 */
import { useState } from "react";
import { LuCheck, LuCheckCheck, LuLoaderCircle } from "react-icons/lu";
import type { CashMethod } from "@/caixa/types";
import { totalsByMethod } from "@/pedidos/closeAll";
import { formatBRL } from "@/rental/money";
import BottomSheet from "../../lancar/bottomSheet";
import { LayerKeydown } from "../../lancar/layers";
import type { ContaTab } from "./contaTabs";
import { radioKeys } from "./splitParts";

type Props = {
  contas: ContaTab[];
  methods: CashMethod[];
  printDefault: boolean;
  /** Fecha uma conta (com a forma do que falta); devolve o motivo se não deu. */
  onSettle: (key: string, method: CashMethod | null, print: boolean) => Promise<string | null>;
  onOpen: (key: string) => void;
  onDone: (closed: number, cents: number) => void;
  onClose: () => void;
};

export default function CloseAllSheet({ contas, methods, printDefault, onSettle, onOpen, onDone, onClose }: Props) {
  const [pick, setPick] = useState<Record<string, string>>({});
  const [print, setPrint] = useState(printDefault);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [missing, setMissing] = useState(false);

  const list = contas.filter((c) => !c.closed);
  const due = list.filter((c) => (c.summary?.remainingCents ?? 0) > 0);
  const total = list.reduce((t, c) => t + (c.summary?.totalCents ?? 0), 0);
  const sums = totalsByMethod(due.map((c) => ({ remainingCents: c.summary?.remainingCents ?? 0, methodId: pick[c.key] ?? null })), methods);
  const all = due.length > 0 && due.every((c) => pick[c.key] && pick[c.key] === pick[due[0].key]) ? pick[due[0].key] : "";
  const unpicked = due.filter((c) => !pick[c.key]);

  async function run() {
    if (busyKey || !list.length) return;
    if (unpicked.length) return setMissing(true);
    setErrors({});
    let closed = 0;
    let cents = 0;
    const failed: Record<string, string> = {};
    for (const c of list) {
      setBusyKey(c.key);
      const method = (c.summary?.remainingCents ?? 0) > 0 ? (methods.find((m) => m.id === pick[c.key]) ?? null) : null;
      const problem = await onSettle(c.key, method, print);
      if (problem) failed[c.key] = problem;
      else {
        closed++;
        cents += c.summary?.totalCents ?? 0;
      }
    }
    setBusyKey(null);
    setErrors(failed);
    if (closed) onDone(closed, cents);
    if (!Object.keys(failed).length) onClose();
  }

  const methodRow = (label: string, value: string, onPick: (id: string) => void) => (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={(e) => radioKeys(e, methods.map((m) => m.id), value || methods[0]?.id, onPick)}
      className="flex flex-wrap gap-1.5"
    >
      {methods.map((m, i) => (
        <button
          key={m.id}
          type="button"
          role="radio"
          aria-checked={value === m.id}
          tabIndex={value === m.id || (!value && i === 0) ? 0 : -1}
          disabled={!!busyKey}
          onClick={() => onPick(m.id)}
          className={`min-h-10 flex-auto cursor-pointer rounded-lg border px-3 text-sm transition-colors disabled:cursor-default ${
            value === m.id ? "border-primary-gold bg-primary-gold font-bold text-primary-black" : "border-primary-gold/25 text-primary-gold/85 hover:border-primary-gold/60 hover:text-primary-gold"
          }`}
        >
          {m.name}
        </button>
      ))}
    </div>
  );

  return (
    <BottomSheet
      wide
      title={list.length === 1 ? "Fechar a conta que falta" : `Fechar as ${list.length} contas`}
      subtitle={due.length ? "Como cada conta foi paga. O que já foi lançado fica como está." : "Todas já estão pagas."}
      onClose={() => !busyKey && onClose()}
      onBack={() => (busyKey ? false : onClose())}
      autoFocus='[role="radio"][tabindex="0"]'
      footer={
        <div className="flex flex-col gap-2">
          {missing && unpicked.length > 0 && (
            <p role="alert" className="text-sm text-orange-200">
              Falta a forma de pagamento da {unpicked.map((c) => `Conta ${c.n}`).join(", ")}.
            </p>
          )}
          {sums.length > 0 && (
            <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-primary-gold/75" aria-live="polite">
              {sums.map((s) => (
                <span key={s.id} className="whitespace-nowrap">
                  {s.name} <strong className="text-primary-gold tabular-nums">{formatBRL(s.cents)}</strong>
                </span>
              ))}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex h-11 cursor-pointer select-none items-center gap-2 pr-2 text-sm text-primary-gold/80">
              <input type="checkbox" checked={print} disabled={!!busyKey} onChange={(e) => setPrint(e.target.checked)} className="h-4 w-4 accent-[#e6c56b]" /> Imprimir ao fechar
            </label>
            <button
              type="button"
              onClick={() => void run()}
              disabled={!!busyKey || !list.length}
              className="flex h-12 flex-1 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-primary-gold px-4 text-base font-bold text-primary-black transition hover:brightness-105 disabled:opacity-60"
            >
              {busyKey ? <LuLoaderCircle size={17} className="animate-spin" aria-hidden /> : <LuCheckCheck size={18} aria-hidden />}
              {busyKey ? "Fechando…" : `Fechar ${list.length === 1 ? "a conta" : `as ${list.length}`} · ${formatBRL(total)}`}
            </button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-3 pb-1">
        <LayerKeydown
          onKey={(e) => {
            if (e.key !== "Enter" || !(e.ctrlKey || e.metaKey) || e.shiftKey) return;
            e.preventDefault();
            void run();
          }}
        />
        {due.length > 1 && (
          <section className="flex flex-col gap-1.5 rounded-xl border border-primary-gold/35 bg-primary-gold/[0.06] p-3" aria-label="A mesma forma para todas">
            <h3 className="text-sm font-semibold text-primary-gold">Todas na mesma forma</h3>
            {methodRow("Forma de pagamento de todas", all, (id) => setPick(Object.fromEntries(due.map((c) => [c.key, id]))))}
          </section>
        )}
        <ul className="flex flex-col gap-2" aria-label="Contas">
          {contas.map((c) => {
            const s = c.summary;
            const left = s?.remainingCents ?? 0;
            const mark = missing && !c.closed && left > 0 && !pick[c.key];
            return (
              <li key={c.key} className={`flex flex-col gap-2 rounded-xl border p-3 ${errors[c.key] || mark ? "border-orange-300/50" : c.closed ? "border-emerald-300/25" : "border-primary-gold/15"} bg-secondary-black/50`}>
                <div className="flex items-center gap-2.5">
                  <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm font-bold ${c.closed ? "bg-emerald-300/15 text-emerald-200" : "bg-primary-gold/15 text-primary-gold"}`}>
                    {busyKey === c.key ? <LuLoaderCircle size={14} className="animate-spin" aria-label="fechando" /> : c.closed ? <LuCheck size={15} aria-label="fechada" /> : c.n}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col leading-tight">
                    <span className="font-mono text-sm font-bold text-primary-gold">{c.numbers.join(" + ")}</span>
                    <span className={`text-[11px] ${c.closed || left === 0 ? "text-emerald-200" : "text-primary-gold/70"}`}>
                      {c.closed ? "fechada" : left === 0 ? "já paga" : (s?.paidCents ?? 0) > 0 ? `pago ${formatBRL(s!.paidCents)}, falta ${formatBRL(left)}` : "a receber"}
                    </span>
                  </span>
                  <span className="text-base font-bold text-primary-gold tabular-nums">{formatBRL(c.closed ? c.closed.totalCents : (s?.totalCents ?? 0))}</span>
                </div>
                {!c.closed && s?.changed && <p className="text-xs text-orange-200">Mudou depois de impressa: o papel na mesa está com outro valor.</p>}
                {!c.closed && left > 0 && methodRow(`Forma de pagamento da Conta ${c.n}`, pick[c.key] ?? "", (id) => setPick((p) => ({ ...p, [c.key]: id })))}
                {errors[c.key] && !c.closed && (
                  <p role="alert" className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-orange-200">
                    {errors[c.key]}
                    <button type="button" onClick={() => onOpen(c.key)} className="cursor-pointer font-semibold text-primary-gold underline underline-offset-2">
                      Abrir a Conta {c.n}
                    </button>
                  </p>
                )}
              </li>
            );
          })}
        </ul>
        {due.length > 0 && <p className="text-[11px] leading-relaxed text-primary-gold/60">Troco, duas formas na mesma conta ou consumo da equipe: lançar na própria conta antes. Aqui entra só o que ainda falta.</p>}
      </div>
    </BottomSheet>
  );
}
