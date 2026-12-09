"use client";

/**
 * Calculadora: o que acontece na mesa depois de dividir.
 *  - Valores fixos: "Ana paga R$ 50" (da conta toda) ou "R$ 30 da parte da Comanda 1002".
 *  - Cada parte recebe um ou mais pagamentos (dinheiro com troco, cartão, Pix…).
 *  - Redividir o que falta entre N pessoas (quem já pagou fica com o que pagou).
 * Tudo por teclado: Enter confirma, Esc cancela.
 */
import { useEffect, useRef, useState } from "react";
import { LuCheck, LuPlus, LuSplit, LuX } from "react-icons/lu";
import { amountToInput, parseAmountExpr } from "@/caixa/amounts";
import { CASH_KINDS, type CashKind } from "@/caixa/types";
import type { SplitShare } from "@/pedidos/contas";
import { MAX_SPLIT_PEOPLE } from "@/pedidos/pendingConta";
import { maxContribution, MAX_CONTRIBUTIONS, MAX_TABLE_PAYMENTS, type Contribution, type TablePart, type TablePayment } from "@/pedidos/tablePay";
import { formatBRL } from "@/rental/money";
import { People, radioKeys } from "../pedidos/fechar/splitParts";

const KIND_ORDER: CashKind[] = ["credito", "debito", "pix", "dinheiro", "outro"];
const kindLabel = (k: CashKind) => CASH_KINDS.find((x) => x.id === k)?.label ?? k;
const field =
  "h-12 min-w-0 rounded-xl border border-primary-gold/30 bg-primary-black/60 px-3 text-base text-primary-gold outline-none placeholder:text-primary-gold/35 focus:border-primary-gold";
const ghost = "flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-primary-gold/30 px-3 text-sm text-primary-gold/80 hover:border-primary-gold";
const solid = "flex h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-primary-gold px-4 text-sm font-bold text-primary-black hover:brightness-105 disabled:opacity-40";

function MoneyInput({ value, onChange, label, inputRef, autoFocus }: { value: string; onChange: (v: string) => void; label: string; inputRef?: React.Ref<HTMLInputElement>; autoFocus?: boolean }) {
  return (
    <span className="flex h-12 min-w-0 items-center gap-1.5 rounded-xl border border-primary-gold/30 bg-primary-black/60 px-3 focus-within:border-primary-gold">
      <span className="text-sm text-primary-gold/50">R$</span>
      <input
        ref={inputRef}
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/[^\d.,+\-*/ ]/g, "").slice(0, 30))}
        onFocus={(e) => e.target.select()}
        inputMode="decimal"
        placeholder="0,00"
        aria-label={label}
        className="min-w-0 flex-1 bg-transparent text-right font-mono text-lg font-bold text-primary-gold outline-none placeholder:text-primary-gold/30"
      />
    </span>
  );
}

// ── Valores fixos ──

export function FixedValues({
  base,
  contributions,
  onChange,
  newId,
}: {
  /** As partes da divisão, antes dos valores fixos. */
  base: SplitShare[];
  contributions: Contribution[];
  onChange: (list: Contribution[]) => void;
  newId: () => string;
}) {
  const [adding, setAdding] = useState(false);
  const [who, setWho] = useState("");
  const [amount, setAmount] = useState("");
  const [from, setFrom] = useState<string>("");
  const [error, setError] = useState("");
  const whoRef = useRef<HTMLInputElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);

  const fromKey = from || null;
  const limit = maxContribution(base, contributions, fromKey);
  const close = () => {
    setAdding(false);
    setWho("");
    setAmount("");
    setFrom("");
    setError("");
    requestAnimationFrame(() => addRef.current?.focus());
  };
  const save = () => {
    const name = who.trim().slice(0, 40);
    const cents = parseAmountExpr(amount);
    if (!name) return setError("Diga quem paga.");
    if (contributions.some((c) => c.label.toLowerCase() === name.toLowerCase())) return setError(`Já tem um valor para ${name}. Tire o anterior para mudar.`);
    if (!cents || cents <= 0) return setError("Informe o valor.");
    if (cents > limit) return setError(limit > 0 ? `Passa do que dá (${formatBRL(limit)}).` : "Não sobra nada para pagar aqui.");
    onChange([...contributions, { id: newId(), label: name, cents, from: fromKey }]);
    close();
  };

  return (
    <div className="flex flex-col gap-2 border-t border-primary-gold/10 pt-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-primary-gold/85">Alguém paga um valor</span>
        {!adding && contributions.length < MAX_CONTRIBUTIONS && (
          <button
            ref={addRef}
            type="button"
            onClick={() => {
              setAdding(true);
              requestAnimationFrame(() => whoRef.current?.focus());
            }}
            className={ghost}
          >
            <LuPlus size={15} /> Valor fixo
          </button>
        )}
      </div>
      {!contributions.length && !adding && (
        <p className="text-[11px] leading-relaxed text-primary-gold/45">
          Ex.: Ana paga R$ 50 e o resto divide; ou alguém paga R$ 30 da parte da comanda 1002.
        </p>
      )}
      {contributions.length > 0 && (
        <ul className="flex flex-col gap-1.5" aria-label="Valores fixos">
          {contributions.map((c) => (
            <li key={c.id} className="flex items-center gap-2 rounded-xl border border-sky-300/25 bg-sky-300/[0.05] py-1.5 pl-3 pr-1">
              <span className="flex min-w-0 flex-1 flex-col leading-tight">
                <span className="truncate text-sm font-semibold text-primary-gold">
                  {c.label} · <span className="tabular-nums">{formatBRL(c.cents)}</span>
                </span>
                <span className="text-[11px] text-sky-200/75">{c.from ? `da parte de ${c.from}` : "da conta toda"}</span>
              </span>
              <button
                type="button"
                onClick={() => onChange(contributions.filter((x) => x.id !== c.id))}
                aria-label={`Tirar o valor fixo de ${c.label}`}
                className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-primary-gold/50 hover:bg-primary-gold/10 hover:text-primary-gold"
              >
                <LuX size={15} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {adding && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              close();
            }
          }}
          className="flex flex-col gap-2 rounded-xl border border-primary-gold/20 bg-primary-black/30 p-2.5"
        >
          <div className="grid grid-cols-[1fr_9rem] gap-2">
            <input
              ref={whoRef}
              value={who}
              onChange={(e) => {
                setWho(e.target.value.slice(0, 40));
                setError("");
              }}
              placeholder="Quem (ex.: Ana)"
              aria-label="Quem paga"
              autoComplete="off"
              className={field}
            />
            <MoneyInput
              value={amount}
              onChange={(v) => {
                setAmount(v);
                setError("");
              }}
              label="Quanto paga"
            />
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-primary-gold/60">De onde sai</span>
            <select
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setError("");
              }}
              className={`${field} cursor-pointer`}
            >
              <option value="">Da conta toda (o resto divide)</option>
              {base.map((s) => (
                <option key={s.label} value={s.label}>
                  Da parte de {s.label} ({formatBRL(s.cents)})
                </option>
              ))}
            </select>
          </label>
          {error && (
            <p role="alert" className="text-sm text-orange-200">
              {error}
            </p>
          )}
          <div className="flex gap-2">
            <button type="submit" className={`${solid} flex-1`}>
              Pôr o valor
            </button>
            <button type="button" onClick={close} className={ghost}>
              Cancelar
            </button>
          </div>
          <p className="text-[11px] text-primary-gold/45">Dá até {formatBRL(limit)}. Vira um cartão próprio para receber.</p>
        </form>
      )}
    </div>
  );
}

// ── Pagamentos de cada parte ──

function PayForm({ part, onAdd, onCancel, full, newId }: { part: TablePart; onAdd: (p: TablePayment) => void; onCancel: () => void; full: boolean; newId: () => string }) {
  const [kind, setKind] = useState<CashKind>("credito");
  const [amount, setAmount] = useState(amountToInput(part.leftCents));
  const [received, setReceived] = useState("");
  const [error, setError] = useState("");
  const amountRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    amountRef.current?.focus();
  }, []);
  const cents = parseAmountExpr(amount);
  const receivedCents = received.trim() ? parseAmountExpr(received) : null;
  const change = kind === "dinheiro" && cents && receivedCents && receivedCents > cents ? receivedCents - cents : 0;

  const save = () => {
    if (full) return setError(`No máximo ${MAX_TABLE_PAYMENTS} pagamentos.`);
    if (!cents || cents <= 0) return setError("Informe o valor.");
    if (cents > part.leftCents) return setError(`Passa do que falta desta parte (${formatBRL(part.leftCents)}). Para pagar mais, use "Alguém paga um valor".`);
    if (kind === "dinheiro" && received.trim() && (receivedCents === null || receivedCents < cents)) return setError("O recebido tem que ser pelo menos o valor.");
    onAdd({ id: newId(), kind, amountCents: cents, receivedCents: kind === "dinheiro" && receivedCents && receivedCents > cents ? receivedCents : null, person: part.label });
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onCancel();
        }
      }}
      className="flex flex-col gap-2 rounded-xl border border-primary-gold/20 bg-primary-black/30 p-2.5"
    >
      <div
        role="radiogroup"
        aria-label="Como pagou"
        onKeyDown={(e) => radioKeys(e, KIND_ORDER, kind, setKind)}
        className="grid grid-cols-5 gap-1 rounded-xl border border-primary-gold/15 bg-primary-black/40 p-1"
      >
        {KIND_ORDER.map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={kind === k}
            tabIndex={kind === k ? 0 : -1}
            onClick={() => {
              setKind(k);
              setError("");
            }}
            className={`min-h-10 cursor-pointer rounded-lg px-0.5 text-xs font-semibold transition-colors ${kind === k ? "bg-primary-gold text-primary-black" : "text-primary-gold/65 hover:text-primary-gold"}`}
          >
            {kindLabel(k)}
          </button>
        ))}
      </div>
      <div className={`grid gap-2 ${kind === "dinheiro" ? "grid-cols-2" : "grid-cols-1"}`}>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-primary-gold/60">Valor</span>
          <MoneyInput
            inputRef={amountRef}
            value={amount}
            onChange={(v) => {
              setAmount(v);
              setError("");
            }}
            label={`Valor que ${part.label} pagou`}
          />
        </label>
        {kind === "dinheiro" && (
          <label className="flex flex-col gap-1">
            <span className="text-xs text-primary-gold/60">Recebeu (troco)</span>
            <MoneyInput
              value={received}
              onChange={(v) => {
                setReceived(v);
                setError("");
              }}
              label="Quanto recebeu em dinheiro"
            />
          </label>
        )}
      </div>
      {change > 0 && (
        <p className="text-sm font-semibold text-emerald-300" aria-live="polite">
          Troco: {formatBRL(change)}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-orange-200">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" className={`${solid} flex-1`}>
          <LuCheck size={15} /> Recebido
        </button>
        <button type="button" onClick={onCancel} className={ghost}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

function PaymentLine({ p, onRemove, showWho = false }: { p: TablePayment; onRemove: () => void; showWho?: boolean }) {
  const change = p.receivedCents !== null && p.receivedCents > p.amountCents ? p.receivedCents - p.amountCents : 0;
  return (
    <li className="flex items-center gap-2 text-xs text-primary-gold/75">
      <span className="min-w-0 flex-1">
        {showWho && <span className="text-primary-gold/55">{p.person}: </span>}
        {kindLabel(p.kind)} <span className="tabular-nums text-primary-gold/90">{formatBRL(p.amountCents)}</span>
        {change > 0 && (
          <span className="text-primary-gold/50">
            {" "}
            · recebeu {formatBRL(p.receivedCents ?? 0)}, troco {formatBRL(change)}
          </span>
        )}
      </span>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Apagar o pagamento de ${formatBRL(p.amountCents)} em ${kindLabel(p.kind)}`}
        className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-primary-gold/45 hover:bg-primary-gold/10 hover:text-primary-gold"
      >
        <LuX size={13} />
      </button>
    </li>
  );
}

export function PartsPay({
  parts,
  loose,
  count,
  onAdd,
  onRemove,
  newId,
}: {
  parts: TablePart[];
  /** Pagamentos de partes que não existem mais (a divisão mudou depois). */
  loose: TablePayment[];
  count: number;
  onAdd: (p: TablePayment) => void;
  onRemove: (id: string) => void;
  newId: () => string;
}) {
  const [active, setActive] = useState<string | null>(null);
  const buttons = useRef<Record<string, HTMLButtonElement | null>>({});
  const backTo = (label: string) => requestAnimationFrame(() => requestAnimationFrame(() => buttons.current[label]?.focus()));
  // A parte que estava recebendo sumiu (divisão mudou): fecha o formulário
  useEffect(() => {
    if (active && !parts.some((p) => p.label === active)) setActive(null);
  }, [parts, active]);

  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col gap-2">
        {parts.map((p) => {
          const done = p.leftCents === 0;
          return (
            <li
              key={p.label}
              className={`flex flex-col gap-2 rounded-xl border px-3 py-2.5 transition-colors ${done ? "border-emerald-400/35 bg-emerald-400/[0.08]" : "border-primary-gold/25"}`}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="flex min-w-0 flex-col leading-tight">
                  <span className={`truncate text-sm ${done ? "text-emerald-200/85" : "text-primary-gold/75"}`}>{p.label}</span>
                  <span className={`text-2xl font-bold tabular-nums ${done ? "text-emerald-200/80" : "text-primary-gold"}`}>{formatBRL(p.cents)}</span>
                </span>
                <span className="flex shrink-0 flex-col items-end text-right text-[11px] leading-tight">
                  {done ? (
                    <span className="flex items-center gap-1 text-sm font-semibold text-emerald-300">
                      <LuCheck size={14} /> Pago
                    </span>
                  ) : p.paidCents > 0 ? (
                    <>
                      <span className="text-primary-gold/55">pago {formatBRL(p.paidCents)}</span>
                      <span className="text-sm font-semibold text-amber-200">falta {formatBRL(p.leftCents)}</span>
                    </>
                  ) : (
                    <span className="text-primary-gold/40">a receber</span>
                  )}
                  {p.changeCents > 0 && <span className="text-emerald-300/80">troco {formatBRL(p.changeCents)}</span>}
                </span>
              </div>
              {p.payments.length > 0 && (
                <ul className="flex flex-col gap-0.5 border-t border-primary-gold/10 pt-1.5" aria-label={`Pagamentos de ${p.label}`}>
                  {p.payments.map((x) => (
                    <PaymentLine
                      key={x.id}
                      p={x}
                      onRemove={() => {
                        onRemove(x.id);
                        backTo(p.label);
                      }}
                    />
                  ))}
                </ul>
              )}
              {active === p.label ? (
                <PayForm
                  part={p}
                  full={count >= MAX_TABLE_PAYMENTS}
                  newId={newId}
                  onCancel={() => {
                    setActive(null);
                    backTo(p.label);
                  }}
                  onAdd={(x) => {
                    onAdd(x);
                    setActive(null);
                    // Parte ainda devendo: volta nela; paga: vai para a próxima que deve
                    const i = parts.indexOf(p);
                    const next = p.leftCents > x.amountCents ? p : [...parts.slice(i + 1), ...parts.slice(0, i)].find((o) => o.leftCents > 0);
                    if (next) backTo(next.label);
                  }}
                />
              ) : (
                !done && (
                  <button
                    ref={(el) => {
                      buttons.current[p.label] = el;
                    }}
                    type="button"
                    onClick={() => setActive(p.label)}
                    className={`${ghost} w-full`}
                  >
                    <LuPlus size={15} /> Receber {p.paidCents > 0 ? `o resto (${formatBRL(p.leftCents)})` : formatBRL(p.leftCents)}
                  </button>
                )
              )}
            </li>
          );
        })}
      </ul>
      {loose.length > 0 && (
        <div role="alert" className="flex flex-col gap-1 rounded-xl border border-orange-300/35 bg-orange-300/[0.07] px-3 py-2">
          <p className="text-xs text-orange-200">A divisão mudou depois destes pagamentos (a parte deles não existe mais). Continuam contando no total; apague se foi engano.</p>
          <ul className="flex flex-col gap-0.5">
            {loose.map((x) => (
              <PaymentLine key={x.id} p={x} showWho onRemove={() => onRemove(x.id)} />
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

// ── Redividir o que falta ──

export function Redivide({ leftCents, onApply }: { leftCents: number; onApply: (people: number) => void }) {
  const [open, setOpen] = useState(false);
  const [people, setPeople] = useState(2);
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className={`${ghost} w-full`}>
        <LuSplit size={15} /> Redividir o que falta ({formatBRL(leftCents)})
      </button>
    );
  return (
    <div
      className="flex flex-col gap-2 rounded-xl border border-primary-gold/20 bg-primary-black/30 p-2.5"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          setOpen(false);
        }
      }}
    >
      <People value={people} onChange={setPeople} min={1} label="Entre quantas pessoas?" />
      <p className="text-[11px] text-primary-gold/50">
        Quem já pagou fica com o que pagou; {formatBRL(leftCents)} dividido igual{people > 1 ? ` (${formatBRL(Math.ceil(leftCents / people))} cada, mais ou menos)` : ""}.
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          autoFocus
          onClick={() => {
            onApply(Math.min(MAX_SPLIT_PEOPLE, Math.max(1, people)));
            setOpen(false);
          }}
          className={`${solid} flex-1`}
        >
          Redividir
        </button>
        <button type="button" onClick={() => setOpen(false)} className={ghost}>
          Cancelar
        </button>
      </div>
    </div>
  );
}
