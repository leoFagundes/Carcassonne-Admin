"use client";

/**
 * Receber uma parte da conta, com a maquininha na mão: o valor já vem certo e
 * tocar em Pix, Crédito ou Débito registra. Dinheiro pergunta quanto o cliente
 * entregou e mostra o troco. O valor pode ser menor (paga um pedaço), maior (a
 * sobra sai das outras partes) ou juntar outras partes (o casal paga junto).
 * Voltar do Android: do troco para as formas; das formas, fecha.
 */
import { useEffect, useRef, useState } from "react";
import { LuArrowLeft, LuBanknote, LuCheck, LuCreditCard, LuEllipsis, LuPencil, LuPlus, LuQrCode, LuTrash2, LuWallet } from "react-icons/lu";
import { amountToInput, parseAmountExpr } from "@/caixa/amounts";
import { CASH_KINDS, type CashKind } from "@/caixa/types";
import { useBackToClose } from "@/components/useBackToClose";
import { ofPart } from "@/pedidos/contas";
import { cashSuggestions, MAX_TABLE_PAYMENTS, paymentsFor, WHOLE_PART, type PartPayment, type TablePart, type TablePayment } from "@/pedidos/tablePay";
import { formatBRL } from "@/rental/money";
import BottomSheet from "../bottomSheet";

export const kindLabel = (k: CashKind) => CASH_KINDS.find((x) => x.id === k)?.label ?? k;
export const shortPart = (label: string) => label.replace(/^Comanda /, "");
const onlyAmount = (v: string) => v.replace(/[^\d.,+\-*/ ]/g, "").slice(0, 30);

const QUICK: { kind: CashKind; icon: React.ReactNode }[] = [
  { kind: "pix", icon: <LuQrCode size={24} aria-hidden /> },
  { kind: "credito", icon: <LuCreditCard size={24} aria-hidden /> },
  { kind: "debito", icon: <LuWallet size={24} aria-hidden /> },
];

/** Uma linha de pagamento: o da mesa dá para apagar (pede para tocar de novo); o do computador é só leitura. */
export function PaymentRow({ p, who = false, onRemove }: { p: PartPayment; who?: boolean; onRemove?: () => void }) {
  const [sure, setSure] = useState(false);
  useEffect(() => {
    if (!sure) return;
    const t = setTimeout(() => setSure(false), 3500);
    return () => clearTimeout(t);
  }, [sure]);
  const change = p.receivedCents && p.receivedCents > p.amountCents ? p.receivedCents - p.amountCents : 0;
  return (
    <li className="flex min-h-11 items-center gap-2 text-sm text-primary-gold/85">
      <span className="min-w-0 flex-1 leading-snug">
        {who && p.person && <strong className="font-semibold text-primary-gold">{p.person}: </strong>}
        {kindLabel(p.kind)}
        {change > 0 && <span className="text-primary-gold/80"> · troco {formatBRL(change)}</span>}
        {p.computer && <span className="block text-[13px] text-sky-200/85">lançado no computador</span>}
      </span>
      <span className="shrink-0 font-semibold tabular-nums text-primary-gold">{formatBRL(p.amountCents)}</span>
      {onRemove && !p.computer && (
        <button
          type="button"
          onClick={() => (sure ? onRemove() : setSure(true))}
          aria-label={sure ? `Tocar de novo apaga o pagamento de ${formatBRL(p.amountCents)}` : `Apagar o pagamento de ${formatBRL(p.amountCents)}`}
          className={`flex h-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[13px] font-semibold ${sure ? "bg-invalid-color/15 px-3 text-invalid-color" : "w-11 text-primary-gold/80 hover:text-invalid-color"}`}
        >
          {sure ? "Apagar?" : <LuTrash2 size={17} aria-hidden />}
        </button>
      )}
    </li>
  );
}

export default function ReceiveSheet({
  part,
  others,
  totalLeft,
  count,
  onAdd,
  onRemove,
  onClose,
  newId,
}: {
  part: TablePart;
  /** As outras partes que ainda devem (pagar junto). */
  others: TablePart[];
  /** Falta na conta toda: ninguém paga mais que isso. */
  totalLeft: number;
  /** Pagamentos já registrados na mesa (há um limite). */
  count: number;
  onAdd: (list: TablePayment[]) => void;
  onRemove: (id: string) => void;
  onClose: () => void;
  newId: () => string;
}) {
  const [together, setTogether] = useState<string[]>([]);
  const [pickTogether, setPickTogether] = useState(false);
  // null = o que falta; texto = valor digitado
  const [typed, setTyped] = useState<string | null>(null);
  const [cash, setCash] = useState(false);
  const [received, setReceived] = useState("");
  const [error, setError] = useState("");
  const amountRef = useRef<HTMLInputElement>(null);
  const payers = [part, ...others.filter((o) => together.includes(o.label))];
  const due = payers.reduce((t, p) => t + p.leftCents, 0);
  // Pagou um pedaço, ou o computador lançou algo no meio: volta para o que falta agora
  useEffect(() => {
    setTyped(null);
    setCash(false);
    setReceived("");
  }, [part.leftCents]);
  useBackToClose(cash, () => setCash(false), { esc: false });

  const cents = typed === null ? due : (parseAmountExpr(typed) ?? 0);
  const got = received.trim() ? parseAmountExpr(received) : null;
  const change = got !== null && got > cents ? got - cents : 0;
  const extra = Math.max(0, cents - due);

  const problem = (): string | null => {
    if (count + payers.length > MAX_TABLE_PAYMENTS) return `No máximo ${MAX_TABLE_PAYMENTS} pagamentos na mesma conta.`;
    if (cents <= 0) return "Digite o valor.";
    if (cents > totalLeft) return `Passa do que falta na conta toda (${formatBRL(totalLeft)}).`;
    return null;
  };
  const record = (kind: CashKind) => {
    const bad = problem();
    if (bad) return setError(bad);
    if (kind === "dinheiro" && received.trim() && (got === null || got < cents)) return setError(`O entregue é menor que ${formatBRL(cents)}. Para receber só um pedaço, volte e mude o valor.`);
    onAdd(paymentsFor(payers, cents, kind, kind === "dinheiro" ? got : null, newId));
    if ("vibrate" in navigator) navigator.vibrate?.(30);
    setError("");
    setTogether([]);
    setPickTogether(false);
    if (cents >= part.leftCents) onClose();
  };

  const paid = part.leftCents === 0;
  return (
    <BottomSheet
      title={part.label === WHOLE_PART ? "Receber a conta inteira" : `Receber ${ofPart(part.label)}`}
      subtitle={paid ? <span className="text-emerald-300">Pago</span> : part.paidCents > 0 ? `Já pagou ${formatBRL(part.paidCents)} de ${formatBRL(part.cents)}` : undefined}
      onClose={onClose}
    >
      <div className="flex flex-col gap-4 pb-1">
        {!paid && !cash && (
          <>
            {typed === null ? (
              <button
                type="button"
                onClick={() => {
                  setTyped(amountToInput(due));
                  requestAnimationFrame(() => amountRef.current?.select());
                }}
                aria-label={`Valor a receber ${formatBRL(due)}. Tocar para mudar`}
                className="flex cursor-pointer items-center justify-center gap-2.5 rounded-xl py-1 text-primary-gold"
              >
                <span className="text-[40px] font-bold leading-none tabular-nums">{formatBRL(due)}</span>
                <LuPencil size={17} className="text-primary-gold/80" aria-hidden />
              </button>
            ) : (
              <label className="flex items-center justify-center gap-2">
                <span className="text-lg text-primary-gold/80">R$</span>
                <input
                  ref={amountRef}
                  autoFocus
                  value={typed}
                  onChange={(e) => {
                    setTyped(onlyAmount(e.target.value));
                    setError("");
                  }}
                  onKeyDown={(e) => {
                    // "Ir" fecha o teclado e mostra as formas
                    if (e.key !== "Enter") return;
                    e.preventDefault();
                    e.currentTarget.blur();
                  }}
                  inputMode="decimal"
                  enterKeyHint="done"
                  autoComplete="off"
                  aria-label="Valor a receber"
                  className="h-14 w-44 min-w-0 rounded-xl border border-primary-gold/40 bg-primary-black/50 text-center font-mono text-3xl font-bold tabular-nums text-primary-gold outline-none focus:border-primary-gold"
                />
                <button type="button" onClick={() => setTyped(null)} className="h-11 cursor-pointer rounded-lg px-2 text-sm text-primary-gold/85 underline underline-offset-2">
                  Tudo
                </button>
              </label>
            )}
            {(extra > 0 || (cents > 0 && cents < due)) && (
              <p className="-mt-2 text-center text-[13px] text-primary-gold/85">
                {extra > 0 ? `${formatBRL(extra)} a mais que a parte: sai das outras.` : `Vai faltar ${formatBRL(due - cents)}.`}
              </p>
            )}

            {others.length > 0 &&
              (pickTogether || together.length > 0 ? (
                <div role="group" aria-label="Pagar junto com" className="flex flex-col gap-2">
                  <span className="text-[13px] text-primary-gold/85">Pagar junto com:</span>
                  <div className="flex flex-wrap gap-2">
                    {others.map((o) => {
                      const on = together.includes(o.label);
                      return (
                        <button
                          key={o.label}
                          type="button"
                          aria-pressed={on}
                          onClick={() => {
                            setTogether((l) => (on ? l.filter((x) => x !== o.label) : [...l, o.label]));
                            setTyped(null);
                            setError("");
                          }}
                          className={`flex h-12 cursor-pointer flex-col items-center justify-center rounded-xl border px-3.5 leading-tight tabular-nums ${on ? "border-primary-gold bg-primary-gold text-primary-black" : "border-primary-gold/30 text-primary-gold/90"}`}
                        >
                          <span className="text-sm font-bold">{shortPart(o.label)}</span>
                          <span className="text-xs">{formatBRL(o.leftCents)}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <button type="button" onClick={() => setPickTogether(true)} className="flex h-10 cursor-pointer items-center justify-center gap-1.5 self-center rounded-lg px-3 text-sm text-primary-gold/85">
                  <LuPlus size={15} aria-hidden /> Pagar junto com outra parte
                </button>
              ))}

            <div className="flex flex-col gap-2">
              <div className="grid grid-cols-3 gap-2">
                {QUICK.map((q) => (
                  <button
                    key={q.kind}
                    type="button"
                    onClick={() => record(q.kind)}
                    className="flex h-20 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border border-primary-gold/35 bg-primary-gold/[0.07] text-[15px] font-semibold text-primary-gold transition hover:border-primary-gold active:scale-95 active:bg-primary-gold active:text-primary-black"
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
                    const bad = problem();
                    if (bad) return setError(bad);
                    setError("");
                    setCash(true);
                  }}
                  className="flex h-14 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-primary-gold/35 bg-primary-gold/[0.07] text-[15px] font-semibold text-primary-gold transition hover:border-primary-gold active:scale-95"
                >
                  <LuBanknote size={21} aria-hidden /> Dinheiro
                </button>
                <button type="button" onClick={() => record("outro")} className="flex h-14 cursor-pointer items-center justify-center gap-1.5 rounded-2xl border border-primary-gold/20 text-sm text-primary-gold/85 hover:border-primary-gold/60 active:scale-95">
                  <LuEllipsis size={17} aria-hidden /> Outros
                </button>
              </div>
            </div>
          </>
        )}

        {!paid && cash && (
          <div className="flex flex-col gap-3">
            <button type="button" onClick={() => setCash(false)} className="flex h-10 w-fit cursor-pointer items-center gap-1.5 text-sm text-primary-gold/85">
              <LuArrowLeft size={15} aria-hidden /> Outra forma
            </button>
            <p className="text-center text-[15px] text-primary-gold/90">
              <strong className="text-primary-gold">{formatBRL(cents)}</strong> em dinheiro. Quanto o cliente entregou?
            </p>
            <div className="grid grid-cols-2 gap-2">
              {cashSuggestions(cents).map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={got === v}
                  onClick={() => {
                    setReceived(amountToInput(v));
                    setError("");
                  }}
                  className={`h-14 cursor-pointer rounded-xl border text-lg font-semibold tabular-nums ${got === v ? "border-primary-gold bg-primary-gold text-primary-black" : "border-primary-gold/30 text-primary-gold/90"}`}
                >
                  {v === cents ? "Certinho" : formatBRL(v)}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2 rounded-xl border border-primary-gold/30 px-3 focus-within:border-primary-gold">
              <span className="text-sm text-primary-gold/85">Outro valor R$</span>
              <input
                value={received}
                onChange={(e) => {
                  setReceived(onlyAmount(e.target.value));
                  setError("");
                }}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault();
                  record("dinheiro");
                }}
                inputMode="decimal"
                enterKeyHint="done"
                autoComplete="off"
                placeholder="0,00"
                aria-label="Quanto o cliente entregou"
                className="h-12 min-w-0 flex-1 bg-transparent text-right font-mono text-lg font-bold tabular-nums text-primary-gold outline-none placeholder:text-primary-gold/45"
              />
            </label>
            <div className="flex items-baseline justify-between rounded-2xl bg-primary-black/40 px-4 py-3" aria-live="polite">
              <span className="text-[15px] text-primary-gold/85">Troco</span>
              <span className={`text-3xl font-bold tabular-nums ${change > 0 ? "text-emerald-300" : "text-primary-gold/60"}`}>{formatBRL(change)}</span>
            </div>
            <button type="button" onClick={() => record("dinheiro")} className="flex h-14 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-primary-gold text-base font-bold text-primary-black active:scale-[0.98]">
              <LuCheck size={19} aria-hidden /> Recebido em dinheiro
            </button>
          </div>
        )}

        {error && (
          <p role="alert" className="text-center text-sm text-orange-200">
            {error}
          </p>
        )}

        {part.payments.length > 0 && (
          <div className="rounded-xl border border-primary-gold/15 px-3 py-1.5">
            <ul aria-label="Já recebido" className="flex flex-col divide-y divide-primary-gold/10">
              {part.payments.map((x) => (
                <PaymentRow key={x.id} p={x} onRemove={() => onRemove(x.id)} />
              ))}
            </ul>
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
