"use client";

/**
 * Fechar todas as contas do grupo de uma vez: uma forma de pagamento para todas
 * ou, tocando na conta, uma para cada (escolheu, abre a próxima sem forma). Fecha
 * em sequência; conta que não fechar fica aberta, com o motivo, e as outras
 * seguem. Dinheiro entra no valor certo: troco, divisão nova ou duas formas na
 * mesma conta são pela própria conta.
 */
import { useRef, useState } from "react";
import { LuCheck, LuCheckCheck, LuChevronDown, LuFlaskConical, LuLoaderCircle } from "react-icons/lu";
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
  // O que já foi lançado não entra: o botão diz quanto ainda falta receber
  const left = due.reduce((t, c) => t + (c.summary?.remainingCents ?? 0), 0);
  const sums = totalsByMethod(due.map((c) => ({ remainingCents: c.summary?.remainingCents ?? 0, methodId: pick[c.key] ?? null })), methods);
  const all = due.length > 0 && due.every((c) => pick[c.key] && pick[c.key] === pick[due[0].key]) ? pick[due[0].key] : "";
  const unpicked = due.filter((c) => !pick[c.key]);
  // A conta com as formas à mostra (uma por vez). Só uma para receber: já abre
  const [openKey, setOpenKey] = useState<string | null>(due.length === 1 ? due[0].key : null);
  const listRef = useRef<HTMLUListElement>(null);
  const focusIn = (key: string, what: string) =>
    requestAnimationFrame(() => listRef.current?.querySelector<HTMLElement>(`[data-conta="${CSS.escape(key)}"] ${what}`)?.focus());
  const show = (key: string | null) => {
    setOpenKey(key);
    if (key) focusIn(key, '[role="radio"][tabindex="0"]');
  };
  /** Forma de uma conta: abre a próxima que ainda está sem; se não há, fecha a escolha. */
  function choose(key: string, id: string) {
    setPick((p) => ({ ...p, [key]: id }));
    if (due.length === 1) return;
    const at = due.findIndex((c) => c.key === key);
    const next = [...due.slice(at + 1), ...due.slice(0, at)].find((c) => !pick[c.key]);
    show(next?.key ?? null);
    if (!next) focusIn(key, "[data-row]");
  }

  async function run() {
    if (busyKey || !list.length) return;
    if (unpicked.length) {
      setMissing(true);
      return show(unpicked[0].key);
    }
    setOpenKey(null);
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

  // Poucas formas de nome curto: todas numa linha só, também no celular
  const oneLine = methods.length <= 4 && methods.every((m) => m.name.length <= 9);
  const methodRow = (label: string, value: string, onArrow: (id: string) => void, onPick = onArrow) => (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={(e) => radioKeys(e, methods.map((m) => m.id), value || methods[0]?.id, onArrow)}
      className={oneLine ? "grid gap-1.5" : "flex flex-wrap gap-1.5"}
      style={oneLine ? { gridTemplateColumns: `repeat(${methods.length}, minmax(0, 1fr))` } : undefined}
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
          className={`min-h-11 cursor-pointer rounded-lg border text-[13px] transition-colors disabled:cursor-default sm:text-sm ${oneLine ? "px-1" : "flex-auto px-3"} ${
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
      subtitle={due.length ? undefined : "Todas já estão pagas."}
      onClose={() => !busyKey && onClose()}
      onBack={() => (busyKey ? false : onClose())}
      autoFocus='[role="radio"][tabindex="0"]'
      footer={
        <div className="flex flex-col gap-2">
          {missing && unpicked.length > 0 && (
            <p role="alert" className="text-sm text-orange-200">
              Falta a forma de pagamento {unpicked.length === 1 ? "da conta" : "das contas"} {new Intl.ListFormat("pt-BR").format(unpicked.map((c) => String(c.n)))}.
            </p>
          )}
          {/* Uma forma só: o botão já diz o valor */}
          {sums.length > 1 && (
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
              className="flex min-h-12 min-w-0 basis-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary-gold px-3 text-[15px] font-bold sm:flex-1 sm:basis-0 sm:px-4 sm:text-base text-primary-black transition hover:brightness-105 disabled:opacity-60"
            >
              {busyKey ? <LuLoaderCircle size={17} className="animate-spin" aria-hidden /> : <LuCheckCheck size={18} aria-hidden />}
              {busyKey ? `Fechando a Conta ${contas.find((c) => c.key === busyKey)?.n ?? ""}…` : `${left > 0 ? `Receber ${formatBRL(left)} e fechar` : "Fechar"} ${list.length === 1 ? "a conta" : `as ${list.length}`}`}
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
          <section className="flex flex-col gap-2" aria-label="A mesma forma para todas">
            <h3 className="text-sm font-semibold text-primary-gold">Todas pagas em</h3>
            {methodRow("Forma de pagamento de todas", all, (id) => {
              setPick(Object.fromEntries(due.map((c) => [c.key, id])));
              setOpenKey(null);
            })}
          </section>
        )}
        <section className="flex flex-col gap-2">
          {due.length > 1 && <h3 className="text-sm text-primary-gold/75">Ou uma forma para cada conta</h3>}
          <ul ref={listRef} className="flex flex-col divide-y divide-primary-gold/10 overflow-hidden rounded-xl border border-primary-gold/15 bg-secondary-black/50" aria-label="Contas">
            {contas.map((c) => {
              const s = c.summary;
              const owes = c.closed ? 0 : (s?.remainingCents ?? 0);
              const paid = s?.paidCents ?? 0;
              const isOpen = openKey === c.key && owes > 0;
              const method = methods.find((m) => m.id === pick[c.key]);
              const mark = missing && owes > 0 && !method;
              const status = c.closed ? "fechada" : owes === 0 ? "já paga" : paid > 0 ? `falta, de ${formatBRL(s!.totalCents)}` : "";
              const info = (
                <>
                  <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm font-bold ${s?.teste ? "bg-violet-300/20 text-violet-100" : c.closed ? "bg-emerald-300/15 text-emerald-200" : "bg-primary-gold/15 text-primary-gold"}`}>
                    {busyKey === c.key ? <LuLoaderCircle size={14} className="animate-spin" aria-label="fechando" /> : c.closed ? <LuCheck size={15} aria-label="fechada" /> : c.n}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 text-sm font-bold text-primary-gold">
                    <span className="min-w-0 font-mono">{c.numbers.join(" + ")}</span>
                    {s?.teste && (
                      <span className="flex items-center gap-1 text-[11px] font-semibold text-violet-200">
                        <LuFlaskConical size={11} aria-hidden /> teste
                      </span>
                    )}
                  </span>
                  <span className="flex shrink-0 flex-col items-end leading-tight">
                    <span className="text-base font-bold text-primary-gold tabular-nums">{formatBRL(c.closed ? c.closed.totalCents : owes || (s?.totalCents ?? 0))}</span>
                    {status && <span className={`text-[11px] tabular-nums ${owes === 0 ? "text-emerald-200" : "text-primary-gold/70"}`}>{status}</span>}
                  </span>
                </>
              );
              return (
                <li key={c.key} data-conta={c.key} className={`flex flex-col ${errors[c.key] || mark ? "bg-orange-300/[0.07]" : isOpen ? "bg-primary-gold/[0.05]" : ""}`}>
                  {owes > 0 ? (
                    <button
                      type="button"
                      data-row
                      aria-expanded={isOpen}
                      aria-label={`Conta ${c.n}, ${c.numbers.join(" + ")}${s?.teste ? ", teste" : ""}, ${formatBRL(owes)}: ${method ? method.name : "escolher a forma"}`}
                      disabled={!!busyKey}
                      onClick={() => show(isOpen ? null : c.key)}
                      className="flex w-full cursor-pointer items-center gap-2.5 px-3 py-2.5 text-left transition-colors hover:bg-primary-gold/[0.05] focus-visible:outline focus-visible:outline-1 focus-visible:-outline-offset-2 focus-visible:outline-primary-gold/60 disabled:cursor-default"
                    >
                      {info}
                      <span className={`flex h-8 w-[5.75rem] shrink-0 items-center justify-between gap-1 rounded-lg border px-2 text-xs sm:w-32 sm:text-sm ${method ? "border-primary-gold/50 font-bold text-primary-gold" : mark ? "border-orange-300/60 text-orange-200" : "border-dashed border-primary-gold/35 text-primary-gold/75"}`}>
                        <span className="truncate">{method ? method.name : "Escolher"}</span>
                        <LuChevronDown size={13} className={`shrink-0 transition-transform ${isOpen ? "rotate-180" : ""}`} aria-hidden />
                      </span>
                    </button>
                  ) : (
                    <div className="flex items-center gap-2.5 px-3 py-2.5">{info}</div>
                  )}
                  {isOpen && (
                    <div className="flex flex-col gap-1.5 px-3 pb-3">
                      {methodRow(`Forma de pagamento da Conta ${c.n}`, pick[c.key] ?? "", (id) => setPick((p) => ({ ...p, [c.key]: id })), (id) => choose(c.key, id))}
                      <button type="button" onClick={() => onOpen(c.key)} className="min-h-8 cursor-pointer self-start text-left text-xs text-primary-gold/70 hover:text-primary-gold">
                        Troco, duas formas ou consumo da equipe: <span className="font-semibold underline underline-offset-2">abrir a Conta {c.n}</span>
                      </button>
                    </div>
                  )}
                  {!c.closed && s?.changed && <p className="px-3 pb-2.5 text-xs text-orange-200">Mudou depois de impressa: o papel na mesa está com outro valor.</p>}
                  {errors[c.key] && !c.closed && (
                    <p role="alert" className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 pb-2.5 text-xs text-orange-200">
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
        </section>
      </div>
    </BottomSheet>
  );
}
