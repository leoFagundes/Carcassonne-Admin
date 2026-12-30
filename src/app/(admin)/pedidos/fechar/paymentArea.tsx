"use client";

/**
 * Pagamento da conta, num quadro só:
 *   1. Total, pago e o que falta (sempre à vista).
 *   2. Dividir? Não (um ou vários pagamentos com o valor que quiser), igual,
 *      por comanda ou por item (cada linha marca quem divide).
 *   3. Dividida: cada parte é um cartão; a escolhida é quem paga agora (o valor
 *      já vem com o que ela deve). Ao registrar, passa para a próxima que deve.
 *   4. Forma (botões; setas trocam), valor e, no dinheiro, o recebido (troco).
 * Teclado: o atalho (Alt+V, dá para trocar) vai para o valor; Enter registra.
 */
import { forwardRef, useEffect, useMemo, useState, useRef } from "react";
import { LuCheck, LuTrash2 } from "react-icons/lu";
import { amountToInput, parseAmountExpr } from "@/caixa/amounts";
import type { CashMethod } from "@/caixa/types";
import type { BillResult } from "@/pedidos/bill";
import { changeCents, MAX_PAYMENTS, nextOpenPart, ofPart, overpayNote, partStatus, type Payment, type SplitMode, type SplitShare } from "@/pedidos/contas";
import { isStaffPayment, STAFF_METHOD_ID } from "@/pedidos/staffPay";
import { monthLabel } from "@/caixa/dates";
import { formatBRL } from "@/rental/money";
import { useShortcut, useShortcutLabel } from "../shortcuts";
import type { ComandaMoves } from "@/pedidos/comandaSplit";
import ComandaMovesEditor from "./comandaMoves";
import { ItemOwners, People, radioKeys as arrowKeys } from "./splitParts";

const MODES: { id: SplitMode; label: string }[] = [
  { id: "livre", label: "Não" },
  { id: "igual", label: "Igual" },
  { id: "comanda", label: "Por comanda" },
  { id: "itens", label: "Por item" },
];

type Props = {
  bill: BillResult;
  methods: CashMethod[];
  /** Equipe do Caixa, para "Descontar do repique" (quem consumiu). */
  staff?: { id: string; name: string }[];
  /** Quanto a pessoa já tem descontado do repique no mês da conta (aviso ao escolher quem consumiu). */
  staffMonth?: { ym: string; fetch: (staffId: string) => Promise<{ cents: number; contas: number }> };
  /** Comanda de teste: o consumo não vai para o repique. */
  teste?: boolean;
  mode: SplitMode;
  onMode: (m: SplitMode) => void;
  people: number;
  onPeople: (n: number) => void;
  owners: Record<string, number[]>;
  onOwners: (o: Record<string, number[]>) => void;
  /** Por comanda: as comandas da conta e as exceções (meia pizza da 12 para a 34). */
  comandas: { id: string; number: number }[];
  moves: ComandaMoves;
  onMoves: (m: ComandaMoves) => void;
  shares: SplitShare[];
  /** As partes antes de ajustar por quem pagou a mais (totais por comanda). */
  baseShares?: SplitShare[];
  /** Quem pagou mais que a parte e de quem a sobra saiu. */
  over?: { label: string; cents: number }[];
  absorbedBy?: string[];
  payments: Payment[];
  remaining: number;
  comandaCount: number;
  onAdd: (p: Payment) => void;
  onRemove: (id: string) => void;
  /** Os atalhos desta conta valem agora (conta escolhida, sem janela por cima). */
  shortcutsOn?: boolean;
  /** Serviço ligado na conta (consumo da equipe não paga serviço). */
  serviceOn?: boolean;
  /** A forma escolhida passou a ser (ou deixou de ser) Descontar do repique. */
  onStaffMethod?: (on: boolean) => void;
};

const newId = () => Math.random().toString(36).slice(2, 10);

/** "Ana já tem R$ 120,00 descontado do repique em dezembro (3 contas). Com esta: R$ 145,00." */
function StaffMonthNote({ name, month, info, thisConta }: { name: string; month: string; info: { cents: number; contas: number } | "erro" | undefined; thisConta: number }) {
  if (info === "erro") return null;
  if (!info) return <p className="text-[11px] text-primary-gold/45">Somando o consumo de {name} em {month}…</p>;
  return (
    <p aria-live="polite" className="rounded-lg border border-primary-gold/15 bg-primary-gold/[0.05] px-2.5 py-1.5 text-[11px] leading-relaxed text-primary-gold/80">
      {info.cents > 0 ? (
        <>
          {name} já tem <strong className="font-semibold text-primary-gold">{formatBRL(info.cents)}</strong> descontado do repique em {month} ({info.contas} {info.contas === 1 ? "conta" : "contas"}).
        </>
      ) : (
        <>Nada descontado do repique de {name} em {month} até agora.</>
      )}
      {thisConta > 0 && (
        <>
          {" "}
          Com esta: <strong className="font-semibold text-primary-gold">{formatBRL(info.cents + thisConta)}</strong>.
        </>
      )}
    </p>
  );
}
const label = "text-[11px] font-semibold uppercase tracking-widest text-primary-gold/70";

const PaymentArea = forwardRef<HTMLInputElement, Props>(function PaymentArea(
  { bill, methods, staff = [], staffMonth, teste = false, mode, onMode, people, onPeople, owners, onOwners, comandas, moves, onMoves, shares, baseShares = shares, over = [], absorbedBy = [], payments, remaining, comandaCount, onAdd, onRemove, shortcutsOn = false, serviceOn = false, onStaffMethod },
  amountRef,
) {
  const valueKey = useShortcutLabel("fechar.valor");
  const methodKey = useShortcutLabel("fechar.pagamento");
  // Alt+G: vai para a forma de pagamento escolhida; as setas trocam
  const methodsRef = useRef<HTMLDivElement>(null);
  useShortcut("fechar.pagamento", () => methodsRef.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus(), shortcutsOn && remaining > 0);
  const divided = mode !== "livre";
  const parts = useMemo(() => partStatus(shares, payments), [shares, payments]);
  const overBy = useMemo(() => new Map(over.map((o) => [o.label, o.cents])), [over]);
  const note = overpayNote(over, absorbedBy, mode, parts.filter((p) => p.leftCents > 0).length);

  // Quem paga agora (dividida): a parte escolhida, ou a primeira que deve
  const [chosen, setChosen] = useState<string | null>(null);
  const current = divided ? (parts.find((p) => p.label === chosen && p.leftCents > 0)?.label ?? nextOpenPart(parts, null)) : null;
  const part = parts.find((p) => p.label === current) ?? null;
  useEffect(() => setChosen(null), [mode]);

  const [methodId, setMethodId] = useState(methods[0]?.id ?? "");
  const method = methods.find((m) => m.id === methodId) ?? methods[0];
  useEffect(() => {
    if (!methods.some((m) => m.id === methodId) && methods[0]) setMethodId(methods[0].id);
  }, [methods, methodId]);

  // Valor: acompanha o que falta (da parte ou da conta) até alguém digitar
  const due = part ? Math.min(part.leftCents, remaining) : remaining;
  const [amount, setAmount] = useState(amountToInput(due));
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (!touched) setAmount(amountToInput(due));
  }, [due, touched]);
  const [person, setPerson] = useState("");
  // Descontar do repique: quem da equipe consumiu (obrigatório)
  const [staffId, setStaffId] = useState("");
  const staffPay = method?.id === STAFF_METHOD_ID;
  const staffPick = staff.find((p) => p.id === staffId) ?? null;
  // Consumo da equipe sem serviço: quem fecha tira o serviço ao escolher a forma (contaBlock)
  const staffCb = useRef(onStaffMethod);
  staffCb.current = onStaffMethod;
  useEffect(() => staffCb.current?.(staffPay), [staffPay]);
  // Consumo do mês de cada pessoa (lido uma vez por pessoa, ao escolher)
  const [monthOf, setMonthOf] = useState<Record<string, { cents: number; contas: number } | "erro">>({});
  const pickId = staffPay ? staffPick?.id : undefined;
  useEffect(() => {
    if (!pickId || !staffMonth || teste) return;
    let live = true;
    staffMonth
      .fetch(pickId)
      .then((info) => live && setMonthOf((cur) => ({ ...cur, [pickId]: info })))
      .catch((e) => {
        console.error("Erro ao somar o consumo do mês:", e);
        if (live) setMonthOf((cur) => ({ ...cur, [pickId]: "erro" }));
      });
    return () => {
      live = false;
    };
  }, [pickId, staffMonth, teste]);
  const [received, setReceived] = useState("");
  const [error, setError] = useState("");

  const cents = parseAmountExpr(amount);
  const receivedCents = received.trim() ? parseAmountExpr(received) : null;
  const change = method?.kind === "dinheiro" && cents && receivedCents && receivedCents > cents ? receivedCents - cents : 0;
  const paid = bill.totalCents - remaining;

  const focusAmount = () =>
    requestAnimationFrame(() => {
      const el = amountRef && typeof amountRef === "object" ? amountRef.current : null;
      el?.focus();
      el?.select();
    });
  const choosePart = (l: string) => {
    setChosen(l);
    setTouched(false);
    setError("");
  };

  const add = () => {
    if (!method) return setError("Nenhuma forma de pagamento ativa no Caixa.");
    if (!cents || cents <= 0) return setError("Informe o valor.");
    if (cents > remaining) return setError(`Passa do que falta (${formatBRL(remaining)}). Para troco, use o campo Recebido no dinheiro.`);
    if (receivedCents === null && received.trim()) return setError("Valor recebido inválido.");
    if (payments.length >= MAX_PAYMENTS) return setError(`No máximo ${MAX_PAYMENTS} pagamentos.`);
    if (staffPay && !staffPick) return setError("Escolha quem da equipe consumiu (vai ser descontado do repique dessa pessoa).");
    const p: Payment = {
      id: newId(),
      methodId: method.id,
      methodName: method.name,
      kind: method.kind,
      amountCents: cents,
      receivedCents: method.kind === "dinheiro" && receivedCents && receivedCents > cents ? receivedCents : null,
      // Dividida: `person` é a parte (conta o que ela pagou); quem consumiu vai em staffName
      person: (part ? part.label : staffPay && staffPick ? staffPick.name : person.trim()).slice(0, 40),
      ...(staffPay && staffPick ? { staffId: staffPick.id, staffName: staffPick.name } : {}),
    };
    onAdd(p);
    // Parte paga: vai para a próxima que deve
    if (part) setChosen(nextOpenPart(partStatus(shares, [...payments, p]), part.label));
    setTouched(false);
    setPerson("");
    setStaffId("");
    setReceived("");
    setError("");
    focusAmount();
  };

  const modeIds = MODES.filter((m) => m.id !== "comanda" || comandaCount > 1).map((m) => m.id);
  const openParts = parts.filter((p) => p.leftCents > 0).map((p) => p.label);

  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-primary-gold/15 bg-secondary-black/50 p-3" aria-labelledby="pay-title">
      {/* 1. Situação */}
      <div className="flex flex-col gap-2">
        <h2 id="pay-title" className={label}>
          Pagamento
        </h2>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-primary-black/40 px-2 py-2">
            <span className="block text-[11px] text-primary-gold/65">Total</span>
            <span className="text-base font-bold tabular-nums text-primary-gold">{formatBRL(bill.totalCents)}</span>
          </div>
          <div className="rounded-xl bg-primary-black/40 px-2 py-2">
            <span className="block text-[11px] text-primary-gold/65">Pago</span>
            <span className="text-base font-bold tabular-nums text-primary-gold/85">{formatBRL(paid)}</span>
          </div>
          <div className={`rounded-xl px-2 py-2 ${remaining === 0 ? "bg-emerald-400/10" : "bg-orange-300/10"}`}>
            <span className="block text-[11px] text-primary-gold/65">Falta</span>
            <span className={`text-base font-bold tabular-nums ${remaining === 0 ? "text-emerald-300" : "text-orange-200"}`}>{formatBRL(remaining)}</span>
          </div>
        </div>
      </div>

      {/* 2. Dividir? */}
      <div className="flex flex-col gap-2">
        <span id="split-title" className="text-sm text-primary-gold/80">
          Dividir a conta?
        </span>
        <div
          role="radiogroup"
          aria-labelledby="split-title"
          onKeyDown={(e) => arrowKeys(e, modeIds, mode, onMode)}
          className="grid grid-cols-4 gap-1 rounded-xl border border-primary-gold/15 bg-primary-black/40 p-1"
        >
          {MODES.map((m) => {
            const disabled = m.id === "comanda" && comandaCount < 2;
            return (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={mode === m.id}
                tabIndex={mode === m.id ? 0 : -1}
                disabled={disabled}
                title={disabled ? "Só com mais de uma comanda na conta" : undefined}
                onClick={() => onMode(m.id)}
                className={`min-h-10 cursor-pointer rounded-lg px-1 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${
                  mode === m.id ? "bg-primary-gold text-primary-black" : "text-primary-gold/65 hover:text-primary-gold"
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>

        {(mode === "igual" || mode === "itens") && <People value={people} onChange={onPeople} />}

        {mode === "comanda" && comandas.length > 1 && (
          <ComandaMovesEditor rows={bill.rows} comandas={comandas} moves={moves} onMoves={onMoves} totals={baseShares.map((sh) => sh.cents)} />
        )}

        {mode === "itens" && <ItemOwners rows={bill.rows} people={people} owners={owners} onOwners={onOwners} />}

        {/* 3. Partes: quem paga agora */}
        {divided && parts.length > 0 && (
          <div role="radiogroup" aria-label="Quem paga agora" onKeyDown={(e) => current && arrowKeys(e, openParts, current, choosePart)} className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {parts.map((p) => {
              const done = p.leftCents === 0;
              const on = p.label === current;
              return (
                <button
                  key={p.label}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  tabIndex={on ? 0 : -1}
                  disabled={done}
                  onClick={() => {
                    choosePart(p.label);
                    focusAmount();
                  }}
                  className={`flex cursor-pointer flex-col items-start rounded-xl border px-3 py-2 text-left transition-colors disabled:cursor-default ${
                    done ? "border-emerald-400/25 bg-emerald-400/[0.06]" : on ? "border-primary-gold bg-primary-gold/15" : "border-primary-gold/15 hover:border-primary-gold/45"
                  }`}
                >
                  <span className={`text-xs ${on ? "font-semibold text-primary-gold" : "text-primary-gold/70"}`}>{p.label}</span>
                  <span className="text-sm font-bold tabular-nums text-primary-gold">{formatBRL(p.cents)}</span>
                  <span className={`flex items-center gap-1 text-[11px] ${done ? "text-emerald-300" : p.paidCents ? "text-orange-200" : "text-primary-gold/60"}`}>
                    {done ? (
                      <>
                        <LuCheck size={11} /> pago
                        {overBy.get(p.label) ? <span className="text-orange-200"> (+{formatBRL(overBy.get(p.label) ?? 0)})</span> : null}
                      </>
                    ) : p.paidCents ? (
                      `falta ${formatBRL(p.leftCents)}`
                    ) : on ? (
                      "paga agora"
                    ) : (
                      "a pagar"
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        )}
        {divided && note && (
          <p role="status" className="rounded-lg border border-orange-300/25 bg-orange-300/[0.06] px-3 py-2 text-xs text-orange-100">
            {note}
          </p>
        )}
      </div>

      {/* 4. Registrar */}
      {remaining > 0 ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
          className="flex flex-col gap-2.5 rounded-xl border border-primary-gold/20 bg-primary-black/30 p-3"
          aria-label={part ? `Pagamento ${ofPart(part.label)}` : "Novo pagamento"}
        >
          <span className="flex items-center justify-between gap-2 text-sm font-semibold text-primary-gold">
            {part ? `Pagamento ${ofPart(part.label)}` : "Novo pagamento"}
            <span className="hidden text-[11px] font-normal text-primary-gold/60 lg:inline">
              Forma <kbd className="rounded border border-primary-gold/20 px-1 text-[9px] text-primary-gold/60">{methodKey}</kbd> e setas
            </span>
          </span>
          <div ref={methodsRef} role="radiogroup" aria-label="Forma de pagamento" onKeyDown={(e) => method && arrowKeys(e, methods.map((m) => m.id), method.id, setMethodId)} className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {methods.map((m) => {
              const on = m.id === method?.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  tabIndex={on ? 0 : -1}
                  onClick={() => setMethodId(m.id)}
                  className={`min-h-11 cursor-pointer rounded-lg border px-2 py-1 text-sm leading-tight transition-colors [overflow-wrap:anywhere] ${on ? "border-primary-gold bg-primary-gold text-primary-black font-semibold" : "border-primary-gold/20 text-primary-gold/75 hover:border-primary-gold/50"}`}
                >
                  {m.name}
                </button>
              );
            })}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-primary-gold/65">
                Valor <kbd className="hidden rounded border border-primary-gold/20 px-1 text-[9px] text-primary-gold/60 lg:inline">{valueKey}</kbd>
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
            {method?.kind === "dinheiro" ? (
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-primary-gold/65">Recebido (troco)</span>
                <input
                  value={received}
                  onChange={(e) => {
                    setReceived(e.target.value);
                    setError("");
                  }}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="Ex.: 100"
                  className="h-11 rounded-lg border border-primary-gold/20 bg-secondary-black/70 px-2.5 text-right text-base text-primary-gold sm:text-sm outline-none tabular-nums focus:border-primary-gold"
                />
              </label>
            ) : staffPay ? (
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-primary-gold/65">Quem consumiu</span>
                <select
                  value={staffId}
                  onChange={(e) => {
                    setStaffId(e.target.value);
                    setError("");
                  }}
                  aria-label="Quem da equipe consumiu"
                  className="h-11 rounded-lg border border-primary-gold/25 bg-secondary-black/70 px-2 text-base text-primary-gold sm:text-sm outline-none focus:border-primary-gold"
                >
                  <option value="">Escolha…</option>
                  {staff.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : !part ? (
              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-primary-gold/65">De quem (opcional)</span>
                <input
                  value={person}
                  onChange={(e) => setPerson(e.target.value)}
                  maxLength={40}
                  autoComplete="off"
                  placeholder="Ex.: Ana"
                  className="h-11 rounded-lg border border-primary-gold/20 bg-secondary-black/70 px-2.5 text-base text-primary-gold sm:text-sm outline-none focus:border-primary-gold"
                />
              </label>
            ) : null}
          </div>
          {change > 0 && <p className="text-sm font-semibold text-emerald-300">Troco: {formatBRL(change)}</p>}
          {staffPay &&
            (teste ? (
              <p className="rounded-lg border border-dashed border-violet-300/45 bg-violet-300/[0.07] px-2.5 py-1.5 text-[11px] leading-relaxed text-violet-100/90">
                Comanda de teste: o consumo não vai para o repique de ninguém.
              </p>
            ) : (
              <p className="text-[11px] leading-relaxed text-primary-gold/60">
                {staffPick ? `Sai do repique de ${staffPick.name} no fim do mês.` : "Não entra dinheiro: o valor sai do repique de quem consumiu, no fim do mês."}
                {serviceOn
                  ? " O serviço está ligado: esta parte paga o serviço, mas no Caixa ele não entra no repique. O serviço sai sozinho quando a conta da equipe é paga sem dividir e sem outros pagamentos (dá para fechar a comanda da pessoa separada)."
                  : " Consumo da equipe não paga serviço."}
              </p>
            ))}
          {staffPay && staffPick && staffMonth && !teste && (
            <StaffMonthNote
              name={staffPick.name}
              month={monthLabel(staffMonth.ym).split(" de ")[0]}
              info={monthOf[staffPick.id]}
              thisConta={payments.filter((p) => isStaffPayment(p) && p.staffId === staffPick.id).reduce((s, p) => s + p.amountCents, 0) + (cents && cents > 0 ? cents : 0)}
            />
          )}
          {error && (
            <p role="alert" className="text-xs text-orange-300">
              {error}
            </p>
          )}
          <button type="submit" className="h-12 cursor-pointer rounded-lg bg-primary-gold/90 text-sm font-bold text-primary-black transition hover:bg-primary-gold">
            Registrar {cents && cents > 0 ? formatBRL(cents) : ""} {method ? `em ${method.name}` : ""} <span className="hidden font-normal opacity-60 sm:inline">Enter</span>
          </button>
        </form>
      ) : (
        <p className="flex items-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-400/[0.06] px-3 py-2.5 text-sm font-semibold text-emerald-300">
          <LuCheck size={16} /> Tudo pago. Agora é só fechar a conta.
        </p>
      )}

      {/* Registrados */}
      {payments.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className={label}>Registrados</span>
          <ul className="flex flex-col gap-1">
            {payments.map((p) => (
              <li key={p.id} className="flex items-center gap-2 rounded-lg border border-primary-gold/10 px-2.5 py-1.5 text-sm">
                <span className="flex min-w-0 flex-1 flex-col leading-tight">
                  <span className="text-primary-gold/90">
                    {p.methodName}
                    {p.staffName && p.staffName !== p.person && <span className="text-primary-gold/65"> · {p.staffName}</span>}
                    {p.person && <span className="text-primary-gold/65"> · {p.person}</span>}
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
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-primary-gold/60 hover:bg-invalid-color/10 hover:text-invalid-color"
                >
                  <LuTrash2 size={14} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
});

export default PaymentArea;
