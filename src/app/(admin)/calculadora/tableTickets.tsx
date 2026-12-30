"use client";

/**
 * Calculadora: as partes como fichas e a cobrança de cada uma.
 *  - Ficha: quem, quanto, a barrinha do que já pagou. Toque abre a cobrança.
 *  - Cobrança (gaveta): valor já preenchido com o que falta; tocar em Pix,
 *    Crédito ou Débito já registra. Dinheiro pede quanto recebeu (notas
 *    rápidas) e mostra o troco grande.
 * Tudo por teclado: Tab passa pelas fichas, Enter abre; na gaveta, Esc fecha.
 */
import { useEffect, useRef, useState } from "react";
import { LuArrowLeft, LuBanknote, LuCheck, LuCreditCard, LuQrCode, LuWallet } from "react-icons/lu";
import { amountToInput, parseAmountExpr } from "@/caixa/amounts";
import type { CashKind } from "@/caixa/types";
import { ofPart } from "@/pedidos/contas";
import { MAX_TABLE_PAYMENTS, type TablePart, type TablePayment } from "@/pedidos/tablePay";
import { formatBRL } from "@/rental/money";
import BottomSheet from "../lancar/bottomSheet";
import { kindLabel, PaymentLine } from "./tablePayments";

/** Cor da parte na barra de baixo e na ficha. */
export const partTone = (p: Pick<TablePart, "paidCents" | "leftCents">) => (p.leftCents === 0 ? "paid" : p.paidCents > 0 ? "partial" : "open");

// ── Fichas ──

export function PartTickets({ parts, onOpen }: { parts: TablePart[]; onOpen: (label: string) => void }) {
  return (
    <ul className="grid grid-cols-2 gap-2.5" aria-label="Partes">
      {parts.map((p, i) => {
        const tone = partTone(p);
        const pct = p.cents ? Math.min(100, Math.round((p.paidCents / p.cents) * 100)) : 0;
        return (
          <li key={p.label} className={parts.length % 2 === 1 && i === parts.length - 1 ? "col-span-2" : ""}>
            <button
              type="button"
              onClick={() => onOpen(p.label)}
              aria-label={`${p.label}: ${formatBRL(p.cents)}${tone === "paid" ? ", pago" : tone === "partial" ? `, falta ${formatBRL(p.leftCents)}` : ", tocar para receber"}`}
              className={`group relative flex w-full cursor-pointer flex-col items-start gap-1 overflow-hidden rounded-2xl border px-3.5 pb-3 pt-2.5 text-left transition-all active:scale-[0.98] ${
                tone === "paid"
                  ? "border-emerald-400/40 bg-emerald-400/[0.09]"
                  : tone === "partial"
                    ? "border-amber-300/45 bg-amber-300/[0.06] hover:border-amber-300/70"
                    : "border-primary-gold/25 bg-primary-gold/[0.04] hover:border-primary-gold/60"
              }`}
            >
              <span className="flex w-full items-center justify-between gap-2">
                <span className={`truncate text-[13px] font-medium ${tone === "paid" ? "text-emerald-200/90" : "text-primary-gold/70"}`}>{p.label}</span>
                {tone === "paid" ? (
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-400 text-primary-black">
                    <LuCheck size={14} strokeWidth={3} />
                  </span>
                ) : (
                  <span className="shrink-0 rounded-full max-[420px]:hidden bg-primary-gold/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-primary-gold/60 group-hover:bg-primary-gold group-hover:text-primary-black">
                    Receber
                  </span>
                )}
              </span>
              <span className={`text-[26px] font-bold leading-none tabular-nums ${tone === "paid" ? "text-emerald-200/80" : "text-primary-gold"}`}>{formatBRL(p.cents)}</span>
              <span className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-primary-gold/10" aria-hidden>
                <span className={`block h-full rounded-full ${tone === "paid" ? "bg-emerald-400" : "bg-amber-300"}`} style={{ width: `${pct}%` }} />
              </span>
              <span className="text-[11px] text-primary-gold/50">
                {tone === "paid" ? (
                  <span className="text-emerald-300/90">pago{p.changeCents > 0 ? ` · troco ${formatBRL(p.changeCents)}` : ""}</span>
                ) : tone === "partial" ? (
                  <span className="text-amber-200">falta {formatBRL(p.leftCents)}</span>
                ) : (
                  "a receber"
                )}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

// ── Cobrança ──

/** Notas que o cliente costuma entregar: o valor exato e as próximas redondas. */
export function cashSuggestions(cents: number): number[] {
  if (cents <= 0) return [];
  const out = new Set<number>([cents]);
  for (const step of [1000, 2000, 5000, 10000]) {
    const up = Math.ceil(cents / step) * step;
    if (up > cents) out.add(up);
    if (out.size >= 4) break;
  }
  return [...out].sort((a, b) => a - b).slice(0, 4);
}

const QUICK: { kind: CashKind; icon: React.ReactNode }[] = [
  { kind: "pix", icon: <LuQrCode size={22} /> },
  { kind: "credito", icon: <LuCreditCard size={22} /> },
  { kind: "debito", icon: <LuWallet size={22} /> },
];

export function ReceiveSheet({
  part,
  count,
  onAdd,
  onRemove,
  onClose,
  newId,
}: {
  part: TablePart;
  count: number;
  onAdd: (p: TablePayment) => void;
  onRemove: (id: string) => void;
  onClose: () => void;
  newId: () => string;
}) {
  const [amount, setAmount] = useState(amountToInput(part.leftCents));
  const [cash, setCash] = useState(false);
  const [received, setReceived] = useState("");
  const [error, setError] = useState("");
  const amountRef = useRef<HTMLInputElement>(null);
  // Pagou uma parte: o valor passa a ser o que falta
  useEffect(() => {
    setAmount(amountToInput(part.leftCents));
    setReceived("");
    setCash(false);
  }, [part.leftCents]);

  const cents = parseAmountExpr(amount);
  const receivedCents = received.trim() ? parseAmountExpr(received) : null;
  const change = cents && receivedCents && receivedCents > cents ? receivedCents - cents : 0;

  const check = (): number | null => {
    if (count >= MAX_TABLE_PAYMENTS) return setError(`No máximo ${MAX_TABLE_PAYMENTS} pagamentos.`), null;
    if (!cents || cents <= 0) return setError("Informe o valor."), null;
    if (cents > part.leftCents) return setError(`Passa do que falta (${formatBRL(part.leftCents)}). Para pagar mais, use "Alguém paga um valor fixo".`), null;
    return cents;
  };
  const record = (kind: CashKind, receivedValue: number | null = null) => {
    const v = check();
    if (v === null) return;
    if (kind === "dinheiro" && receivedValue !== null && receivedValue < v) return setError("O recebido tem que ser pelo menos o valor.");
    onAdd({ id: newId(), kind, amountCents: v, receivedCents: kind === "dinheiro" && receivedValue && receivedValue > v ? receivedValue : null, person: part.label });
    setError("");
    if (v === part.leftCents) onClose();
    else requestAnimationFrame(() => amountRef.current?.select());
  };

  const tone = partTone(part);
  // Celular: o teclado não abre sozinho (cobriria os botões Pix, Crédito, Débito)
  const touch = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
  return (
    <BottomSheet
      title={`Receber ${ofPart(part.label)}`}
      subtitle={
        tone === "paid" ? (
          <span className="text-emerald-300">Pago: {formatBRL(part.cents)}</span>
        ) : (
          <>
            Parte {formatBRL(part.cents)}
            {part.paidCents > 0 ? ` · já pagou ${formatBRL(part.paidCents)}` : ""} · falta <strong className="text-primary-gold">{formatBRL(part.leftCents)}</strong>
          </>
        )
      }
      onClose={onClose}
      autoFocus={tone === "paid" || touch ? undefined : 'input[aria-label="Valor a receber"]'}
    >
      <div className="flex flex-col gap-4">
        {tone !== "paid" && !cash && (
          <>
            <label className="flex flex-col items-center gap-1">
              <span className="text-xs text-primary-gold/55">Valor</span>
              <span className="flex items-baseline gap-1.5 border-b-2 border-primary-gold/30 px-2 pb-1 focus-within:border-primary-gold">
                <span className="text-lg text-primary-gold/50">R$</span>
                <input
                  ref={amountRef}
                  value={amount}
                  onChange={(e) => {
                    setAmount(e.target.value.replace(/[^\d.,+\-*/ ]/g, "").slice(0, 30));
                    setError("");
                  }}
                  onFocus={(e) => e.target.select()}
                  onKeyDown={(e) => {
                    // "Ir"/Enter fecha o teclado e mostra os botões de como pagou
                    if (e.key === "Enter") {
                      e.preventDefault();
                      e.currentTarget.blur();
                    }
                  }}
                  inputMode="decimal"
                  enterKeyHint="done"
                  aria-label="Valor a receber"
                  className="w-44 bg-transparent text-center font-mono text-4xl font-bold text-primary-gold outline-none"
                />
              </span>
              {part.leftCents > 1 && (
                <span className="mt-1 flex gap-1.5">
                  <button type="button" onClick={() => setAmount(amountToInput(part.leftCents))} className="h-8 cursor-pointer rounded-full border border-primary-gold/25 px-3 text-xs text-primary-gold/75 hover:border-primary-gold">
                    Tudo
                  </button>
                  <button type="button" onClick={() => setAmount(amountToInput(Math.ceil(part.leftCents / 2)))} className="h-8 cursor-pointer rounded-full border border-primary-gold/25 px-3 text-xs text-primary-gold/75 hover:border-primary-gold">
                    Metade
                  </button>
                </span>
              )}
            </label>
            <div className="flex flex-col gap-2">
              <span className="text-center text-xs text-primary-gold/55">Toque em como pagou</span>
              <div className="grid grid-cols-3 gap-2">
                {QUICK.map((q) => (
                  <button
                    key={q.kind}
                    type="button"
                    onClick={() => record(q.kind)}
                    className="flex h-20 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border border-primary-gold/30 bg-primary-gold/[0.06] text-sm font-semibold text-primary-gold transition-all hover:border-primary-gold hover:bg-primary-gold hover:text-primary-black active:scale-95"
                  >
                    {q.icon}
                    {kindLabel(q.kind)}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-[2fr_1fr] gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (check() === null) return;
                    setError("");
                    setCash(true);
                  }}
                  className="flex h-14 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-emerald-400/35 bg-emerald-400/[0.07] text-sm font-semibold text-emerald-200 transition-all hover:border-emerald-300 active:scale-95"
                >
                  <LuBanknote size={20} /> Dinheiro
                </button>
                <button
                  type="button"
                  onClick={() => record("outro")}
                  className="flex h-14 cursor-pointer items-center justify-center rounded-2xl border border-primary-gold/20 text-sm text-primary-gold/70 hover:border-primary-gold/60 active:scale-95"
                >
                  Outros
                </button>
              </div>
            </div>
          </>
        )}

        {tone !== "paid" && cash && cents && (
          <div className="flex flex-col gap-3">
            <button type="button" onClick={() => setCash(false)} className="flex h-8 w-fit cursor-pointer items-center gap-1 text-xs text-primary-gold/60 hover:text-primary-gold">
              <LuArrowLeft size={13} /> Outra forma
            </button>
            <p className="text-center text-sm text-primary-gold/70">
              Dinheiro: <strong className="text-primary-gold">{formatBRL(cents)}</strong>. Quanto o cliente entregou?
            </p>
            <div className="grid grid-cols-2 gap-2">
              {cashSuggestions(cents).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setReceived(amountToInput(v))}
                  className={`h-12 cursor-pointer rounded-xl border text-base font-semibold tabular-nums transition-colors ${
                    receivedCents === v ? "border-emerald-300 bg-emerald-400/15 text-emerald-100" : "border-primary-gold/25 text-primary-gold/85 hover:border-primary-gold/60"
                  }`}
                >
                  {v === cents ? "Exato" : formatBRL(v)}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2 rounded-xl border border-primary-gold/25 px-3 focus-within:border-primary-gold">
              <span className="text-xs text-primary-gold/55">Outro valor R$</span>
              <input
                value={received}
                onChange={(e) => {
                  setReceived(e.target.value.replace(/[^\d.,+\-*/ ]/g, "").slice(0, 30));
                  setError("");
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    record("dinheiro", receivedCents);
                  }
                }}
                inputMode="decimal"
                placeholder="0,00"
                aria-label="Quanto recebeu em dinheiro"
                className="h-12 min-w-0 flex-1 bg-transparent text-right font-mono text-lg font-bold text-primary-gold outline-none placeholder:text-primary-gold/30"
              />
            </label>
            <div className={`flex items-baseline justify-between rounded-2xl px-4 py-3 ${change > 0 ? "bg-emerald-400/10" : "bg-primary-black/40"}`} aria-live="polite">
              <span className="text-sm text-primary-gold/70">Troco</span>
              <span className={`text-3xl font-bold tabular-nums ${change > 0 ? "text-emerald-300" : "text-primary-gold/40"}`}>{formatBRL(change)}</span>
            </div>
            <button
              type="button"
              onClick={() => record("dinheiro", receivedCents)}
              className="flex h-14 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-emerald-400 text-base font-bold text-primary-black hover:brightness-105 active:scale-[0.98]"
            >
              <LuCheck size={18} /> Recebido em dinheiro
            </button>
          </div>
        )}

        {error && (
          <p role="alert" className="text-center text-sm text-orange-200">
            {error}
          </p>
        )}

        {part.payments.length > 0 && (
          <div className="flex flex-col gap-1 rounded-xl border border-primary-gold/10 px-3 py-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-primary-gold/45">Já recebido</span>
            <ul className="flex flex-col gap-0.5">
              {part.payments.map((x) => (
                <PaymentLine key={x.id} p={x} onRemove={() => onRemove(x.id)} />
              ))}
            </ul>
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
