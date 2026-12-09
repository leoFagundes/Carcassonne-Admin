"use client";

/**
 * Calculadora: o que acontece na mesa depois de dividir.
 *  - Valores fixos: "Ana paga R$ 50" (da conta toda) ou "R$ 30 da parte da Comanda 1002".
 *  - A linha de um pagamento (a cobrança de cada parte fica em tableTickets.tsx).
 *  - Redividir o que falta entre N pessoas (quem já pagou fica com o que pagou).
 * Tudo por teclado: Enter confirma, Esc cancela.
 */
import { useRef, useState } from "react";
import { LuPlus, LuSplit, LuX } from "react-icons/lu";
import { parseAmountExpr } from "@/caixa/amounts";
import { CASH_KINDS, type CashKind } from "@/caixa/types";
import type { SplitShare } from "@/pedidos/contas";
import { MAX_SPLIT_PEOPLE } from "@/pedidos/pendingConta";
import { maxContribution, MAX_CONTRIBUTIONS, type Contribution, type TablePayment } from "@/pedidos/tablePay";
import { formatBRL } from "@/rental/money";
import { People } from "../pedidos/fechar/splitParts";

export const kindLabel = (k: CashKind) => CASH_KINDS.find((x) => x.id === k)?.label ?? k;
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

export function PaymentLine({ p, onRemove, showWho = false }: { p: TablePayment; onRemove: () => void; showWho?: boolean }) {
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
