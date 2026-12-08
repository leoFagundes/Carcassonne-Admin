"use client";

/**
 * Pagamentos da conta: forma (as mesmas do Caixa), valor, de quem (divisão) e,
 * no dinheiro, quanto o cliente entregou (troco). Vários por conta; a conta
 * fecha quando o que falta chega a zero.
 * Teclado: o atalho (Alt+V, dá para trocar) vai para o valor; Enter registra.
 */
import { forwardRef, useEffect, useState } from "react";
import { LuTrash2 } from "react-icons/lu";
import { amountToInput, parseAmountExpr } from "@/caixa/amounts";
import type { CashMethod } from "@/caixa/types";
import { changeCents, MAX_PAYMENTS, type Payment } from "@/pedidos/contas";
import { formatBRL } from "@/rental/money";
import { useShortcutLabel } from "../shortcuts";

type Props = {
  methods: CashMethod[];
  payments: Payment[];
  remaining: number;
  /** "Pagar" numa parte da divisão: valor e nome já preenchidos. */
  prefill: { cents: number; person: string; nonce: number } | null;
  onAdd: (p: Payment) => void;
  onRemove: (id: string) => void;
};

const newId = () => Math.random().toString(36).slice(2, 10);

const PaymentsPanel = forwardRef<HTMLInputElement, Props>(function PaymentsPanel({ methods, payments, remaining, prefill, onAdd, onRemove }, amountRef) {
  const valueKey = useShortcutLabel("fechar.valor");
  const [methodId, setMethodId] = useState(methods[0]?.id ?? "");
  const [amount, setAmount] = useState(amountToInput(remaining));
  const [touched, setTouched] = useState(false);
  const [person, setPerson] = useState("");
  const [received, setReceived] = useState("");
  const [error, setError] = useState("");

  const method = methods.find((m) => m.id === methodId) ?? methods[0];
  const cents = parseAmountExpr(amount);
  const receivedCents = received.trim() ? parseAmountExpr(received) : null;
  const change = method?.kind === "dinheiro" && cents && receivedCents && receivedCents > cents ? receivedCents - cents : 0;

  // O valor acompanha o que falta até alguém digitar
  useEffect(() => {
    if (!touched) setAmount(amountToInput(remaining));
  }, [remaining, touched]);
  useEffect(() => {
    if (!methods.some((m) => m.id === methodId) && methods[0]) setMethodId(methods[0].id);
  }, [methods, methodId]);
  useEffect(() => {
    if (!prefill) return;
    setAmount(amountToInput(Math.min(prefill.cents, remaining)));
    setPerson(prefill.person);
    setTouched(true);
    setError("");
    const el = amountRef && typeof amountRef === "object" ? amountRef.current : null;
    el?.focus();
    el?.select();
    // Só quando chega um "Pagar" novo (prefill muda)
  }, [prefill]);

  const add = () => {
    if (!method) return setError("Nenhuma forma de pagamento ativa no Caixa.");
    if (!cents || cents <= 0) return setError("Informe o valor.");
    if (cents > remaining) return setError(`Passa do que falta (${formatBRL(remaining)}). Troco: use o campo Recebido no dinheiro.`);
    if (receivedCents === null && received.trim()) return setError("Valor recebido inválido.");
    if (payments.length >= MAX_PAYMENTS) return setError(`No máximo ${MAX_PAYMENTS} pagamentos.`);
    onAdd({
      id: newId(),
      methodId: method.id,
      methodName: method.name,
      kind: method.kind,
      amountCents: cents,
      receivedCents: method.kind === "dinheiro" && receivedCents && receivedCents > cents ? receivedCents : null,
      person: person.trim().slice(0, 40),
    });
    setTouched(false);
    setPerson("");
    setReceived("");
    setError("");
  };

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-primary-gold/15 bg-secondary-black/50 p-3" aria-labelledby="pay-title">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="pay-title" className="text-[11px] font-semibold uppercase tracking-widest text-primary-gold/55">
          Pagamentos
        </h2>
        <span className={`text-sm font-semibold tabular-nums ${remaining === 0 ? "text-emerald-300" : "text-orange-200"}`}>
          {remaining === 0 ? "Tudo pago" : `Falta ${formatBRL(remaining)}`}
        </span>
      </div>

      {payments.length > 0 && (
        <ul className="flex flex-col gap-1">
          {payments.map((p) => (
            <li key={p.id} className="flex items-center gap-2 rounded-lg border border-primary-gold/10 px-2.5 py-1.5 text-sm">
              <span className="flex min-w-0 flex-1 flex-col leading-tight">
                <span className="text-primary-gold/90">
                  {p.methodName}
                  {p.person && <span className="text-primary-gold/50"> · {p.person}</span>}
                </span>
                {changeCents(p) > 0 && (
                  <span className="text-[11px] text-emerald-300/85">
                    Recebido {formatBRL(p.receivedCents ?? 0)} · troco {formatBRL(changeCents(p))}
                  </span>
                )}
              </span>
              <span className="font-semibold text-primary-gold tabular-nums">{formatBRL(p.amountCents)}</span>
              <button
                type="button"
                onClick={() => onRemove(p.id)}
                aria-label={`Tirar o pagamento de ${formatBRL(p.amountCents)} em ${p.methodName}`}
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-primary-gold/40 hover:bg-invalid-color/10 hover:text-invalid-color"
              >
                <LuTrash2 size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}

      {remaining > 0 && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
          className="flex flex-col gap-2"
        >
          <div className="grid grid-cols-[1fr_8rem] gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-primary-gold/50">Forma</span>
              <select
                value={method?.id ?? ""}
                onChange={(e) => setMethodId(e.target.value)}
                className="h-11 rounded-lg border border-primary-gold/25 bg-secondary-black px-2 text-sm text-primary-gold outline-none focus:border-primary-gold"
              >
                {methods.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.code ? `${m.code} · ` : ""}
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-primary-gold/50">
                Valor <kbd className="hidden rounded border border-primary-gold/20 px-1 text-[9px] text-primary-gold/40 lg:inline">{valueKey}</kbd>
              </span>
              <input
                ref={amountRef}
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  setTouched(true);
                  setError("");
                }}
                inputMode="decimal"
                autoComplete="off"
                className="h-11 rounded-lg border border-primary-gold/25 bg-secondary-black/70 px-2.5 text-right text-base font-semibold text-primary-gold outline-none tabular-nums focus:border-primary-gold"
              />
            </label>
          </div>
          <div className="grid grid-cols-[1fr_8rem] gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-primary-gold/50">De quem (opcional)</span>
              <input
                value={person}
                onChange={(e) => setPerson(e.target.value)}
                maxLength={40}
                autoComplete="off"
                placeholder="Ex.: Pessoa 2"
                className="h-10 rounded-lg border border-primary-gold/20 bg-secondary-black/70 px-2.5 text-sm text-primary-gold outline-none focus:border-primary-gold"
              />
            </label>
            {method?.kind === "dinheiro" && (
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-primary-gold/50">Recebido</span>
                <input
                  value={received}
                  onChange={(e) => {
                    setReceived(e.target.value);
                    setError("");
                  }}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="Para o troco"
                  className="h-10 rounded-lg border border-primary-gold/20 bg-secondary-black/70 px-2.5 text-right text-sm text-primary-gold outline-none tabular-nums focus:border-primary-gold"
                />
              </label>
            )}
          </div>
          {change > 0 && <p className="text-sm font-semibold text-emerald-300">Troco: {formatBRL(change)}</p>}
          {error && (
            <p role="alert" className="text-xs text-orange-300">
              {error}
            </p>
          )}
          <button type="submit" className="h-11 cursor-pointer rounded-lg border border-primary-gold/40 text-sm font-semibold text-primary-gold transition-colors hover:bg-primary-gold/10">
            Registrar pagamento <span className="font-normal opacity-50">Enter</span>
          </button>
        </form>
      )}
    </section>
  );
});

export default PaymentsPanel;
