"use client";

/**
 * Pagamento da conta, num quadro só:
 *   1. Título e, com pagamento lançado, o que já entrou e o que falta.
 *   2. Dividir (abre no botão): Não (um ou vários pagamentos com o valor que quiser), igual,
 *      por comanda ou por item (cada linha marca quem divide).
 *   3. Dividida: cada parte é um cartão; a escolhida é quem paga agora (o valor
 *      já vem com o que ela deve). Ao registrar, passa para a próxima que deve.
 *   4. Forma (botões; setas trocam), valor e, no dinheiro, o recebido (troco).
 * Teclado: o atalho (Alt+V, dá para trocar) vai para o valor; Enter registra.
 */
import { forwardRef, useEffect, useMemo, useState, useRef } from "react";
import { LuCheck, LuListChecks, LuMinus, LuPlus, LuTrash2 } from "react-icons/lu";
import { Key } from "./quiet";
import { amountToInput, parseAmountExpr } from "@/caixa/amounts";
import type { CashMethod } from "@/caixa/types";
import type { BillResult } from "@/pedidos/bill";
import { changeCents, MAX_PAYMENTS, nextOpenPart, ofPart, overpayNote, partStatus, type Payment, type SplitMode, type SplitShare } from "@/pedidos/contas";
import { isStaffPayment, STAFF_METHOD_ID } from "@/pedidos/staffPay";
import { formsFor } from "@/pedidos/tableSplit";
import { kindMethod, kindOfMethodId } from "@/pedidos/payKinds";
import { monthLabel } from "@/caixa/dates";
import { formatBRL } from "@/rental/money";
import { useShortcut, useShortcutLabel } from "../shortcuts";
import { radioKeys as arrowKeys } from "./splitParts";
import { MAX_SPLIT_PEOPLE } from "@/pedidos/pendingConta";

const MODES: { id: SplitMode; label: string }[] = [
  { id: "livre", label: "Inteira" },
  { id: "igual", label: "Igual" },
  { id: "comanda", label: "Comandas" },
  { id: "itens", label: "Itens" },
];

type Props = {
  /** "Pagamento" ou "Pagamento da Conta 2". */
  title?: string;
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
  shares: SplitShare[];
  /** Quem pagou mais que a parte e de quem a sobra saiu. */
  over?: { label: string; cents: number }[];
  absorbedBy?: string[];
  payments: Payment[];
  remaining: number;
  /** Dá para dividir por comanda (2 ou mais na conta, ou outra conta no grupo). */
  byComanda: boolean;
  onAdd: (p: Payment) => void;
  onRemove: (id: string) => void;
  /** Pagamento da mesa, que só sabe o tipo: a forma do Caixa (Crédito → Crédito Visa). */
  onForm: (id: string, method: CashMethod) => void;
  /** Os atalhos desta conta valem agora (conta escolhida, sem janela por cima). */
  shortcutsOn?: boolean;
  /** A forma escolhida passou a ser (ou deixou de ser) Descontar do repique. */
  onStaffMethod?: (on: boolean) => void;
  /** Quadro "quem paga o quê" (na área grande). */
  boardOpen: boolean;
  onBoard: () => void;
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

const PaymentArea = forwardRef<HTMLInputElement, Props>(function PaymentArea(
  { title = "Pagamento", bill, methods, staff = [], staffMonth, teste = false, mode, onMode, people, onPeople, shares, over = [], absorbedBy = [], payments, remaining, byComanda, onAdd, onRemove, onForm, shortcutsOn = false, onStaffMethod, boardOpen, onBoard },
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

  const modes = MODES.filter((m) => m.id !== "comanda" || byComanda);
  const openParts = parts.filter((p) => p.leftCents > 0).map((p) => p.label);
  const short = (l: string) => l.replace(/^Comanda /, "");
  const many = parts.length > 5;
  const partLabels = new Set(parts.map((p) => p.label));
  // Dividida: o pagamento aparece na linha de quem pagou; aqui só o que não é de nenhuma parte
  const loose = divided ? payments.filter((p) => !partLabels.has(p.person)) : payments;
  // Da mesa vem só o tipo; com mais de uma forma no Caixa, dá para dizer qual foi
  const toForm = payments.map((p) => ({ p, forms: formsFor(p, methods) })).filter((x) => x.forms.length > 0);
  const formsLeft = toForm.filter((x) => kindOfMethodId(x.p.methodId)).length;
  const step = "flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border border-primary-gold/25 text-primary-gold hover:border-primary-gold/60";

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-primary-gold/12 bg-secondary-black/40 p-3 sm:p-4" aria-labelledby="pay-title">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="pay-title" className="text-base font-semibold text-primary-gold">
          {title}
        </h2>
        {paid > 0 && remaining > 0 && (
          <span className="text-sm tabular-nums text-orange-200">
            Falta <strong>{formatBRL(remaining)}</strong>
          </span>
        )}
      </div>

      {/* Como dividir: sempre à vista, uma linha */}
      <div role="radiogroup" aria-label="Dividir a conta" onKeyDown={(e) => arrowKeys(e, modes.map((m) => m.id), mode, onMode)} className="grid auto-cols-fr grid-flow-col gap-1 rounded-xl border border-primary-gold/15 bg-primary-black/40 p-1">
        {modes.map((m) => (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={mode === m.id}
            tabIndex={mode === m.id ? 0 : -1}
            onClick={() => onMode(m.id)}
            className={`min-h-9 cursor-pointer rounded-lg px-1 text-[13px] font-semibold transition-colors ${mode === m.id ? "bg-primary-gold text-primary-black" : "text-primary-gold/75 hover:text-primary-gold"}`}
          >
            {m.label}
          </button>
        ))}
      </div>

      {(mode === "igual" || mode === "itens") && (
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm text-primary-gold/75">Pessoas</span>
          <div className="flex items-center gap-1">
            <button type="button" aria-label="Uma pessoa a menos" onClick={() => onPeople(Math.max(2, people - 1))} className={step}>
              <LuMinus size={15} />
            </button>
            <span className="w-9 text-center text-lg font-bold text-primary-gold tabular-nums" aria-live="polite">
              {people}
            </span>
            <button type="button" aria-label="Uma pessoa a mais" onClick={() => onPeople(Math.min(MAX_SPLIT_PEOPLE, people + 1))} className={step}>
              <LuPlus size={15} />
            </button>
          </div>
        </div>
      )}

      {/* Cada parte numa linha: quem paga agora fica acesa; paga, mostra a forma */}
      {divided && parts.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <div role="radiogroup" aria-label="Quem paga agora" onKeyDown={(e) => current && arrowKeys(e, openParts, current, choosePart)} className={many ? "grid grid-cols-2 gap-1" : "flex flex-col gap-1"}>
            {parts.map((p) => {
              const done = p.leftCents === 0;
              const on = p.label === current;
              const mine = payments.filter((x) => x.person === p.label);
              return (
                <div key={p.label} className={`flex items-center rounded-lg border transition-colors ${on ? "border-primary-gold bg-primary-gold/15" : done ? "border-transparent bg-emerald-400/[0.07]" : "border-primary-gold/15"}`}>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={on}
                    tabIndex={on ? 0 : -1}
                    disabled={done}
                    onClick={() => {
                      choosePart(p.label);
                      focusAmount();
                    }}
                    className="flex min-h-10 min-w-0 flex-1 cursor-pointer items-center gap-2 px-2.5 text-left disabled:cursor-default"
                  >
                    {done ? <LuCheck size={15} className="shrink-0 text-emerald-300" aria-hidden /> : <span aria-hidden className={`h-3.5 w-3.5 shrink-0 rounded-full border-2 ${on ? "border-primary-gold bg-primary-gold" : "border-primary-gold/40"}`} />}
                    <span className="flex min-w-0 flex-1 flex-col leading-tight">
                      <span className={`truncate text-sm ${on ? "font-semibold text-primary-gold" : "text-primary-gold/85"}`}>{short(p.label)}</span>
                      {mine.length > 0 && (
                        <span className={`truncate text-[11px] ${done ? "text-emerald-200/90" : "text-orange-200"}`}>
                          {mine.map((x) => x.methodName).join(" + ")}
                          {!done && ` · falta ${formatBRL(p.leftCents)}`}
                          {overBy.get(p.label) ? ` · +${formatBRL(overBy.get(p.label) ?? 0)}` : ""}
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 text-sm font-bold tabular-nums text-primary-gold">{formatBRL(p.cents)}</span>
                  </button>
                  {mine.length > 0 && (
                    <button type="button" onClick={() => onRemove(mine[mine.length - 1].id)} aria-label={`Tirar o pagamento ${ofPart(p.label)}`} title="Tirar o pagamento" className="flex h-10 w-9 shrink-0 cursor-pointer items-center justify-center text-primary-gold/60 hover:text-invalid-color">
                      <LuTrash2 size={14} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          {mode !== "igual" && (
            <button type="button" aria-pressed={boardOpen} onClick={onBoard} className="flex h-9 cursor-pointer items-center gap-1.5 self-start rounded-lg px-1.5 text-sm text-primary-gold/80 hover:text-primary-gold">
              <LuListChecks size={15} aria-hidden /> {boardOpen ? "Voltar ao consumo" : "Mudar quem paga o quê"}
            </button>
          )}
          {note && (
            <p role="status" className="text-xs text-orange-100">
              {note}
            </p>
          )}
        </div>
      )}

      {remaining > 0 ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
          className="flex flex-col gap-2.5 border-t border-primary-gold/12 pt-3"
          aria-label={part ? `Pagamento ${ofPart(part.label)}` : "Novo pagamento"}
        >
          <div ref={methodsRef} role="radiogroup" aria-label="Forma de pagamento" onKeyDown={(e) => method && arrowKeys(e, methods.map((m) => m.id), method.id, setMethodId)} className={`relative grid gap-1.5 ${methods.length <= 2 || methods.length === 4 ? "grid-cols-2" : "grid-cols-3"}`}>
            <Key>{methodKey}</Key>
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
                  className={`min-h-10 cursor-pointer rounded-lg border px-1.5 py-1 text-[13px] leading-tight transition-colors [overflow-wrap:anywhere] ${on ? "border-primary-gold bg-primary-gold/20 font-semibold text-primary-gold" : "border-primary-gold/20 text-primary-gold/75 hover:border-primary-gold/50"}`}
                >
                  {m.name}
                </button>
              );
            })}
          </div>
          <div className="grid auto-cols-fr grid-flow-col gap-2">
            <label className="relative flex flex-col gap-1">
              <span className="text-xs text-primary-gold/70">
                Valor
                <Key>{valueKey}</Key>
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
                className="h-11 w-full min-w-0 rounded-lg border border-primary-gold/25 bg-secondary-black/70 px-2.5 text-right text-base font-semibold text-primary-gold outline-none tabular-nums focus:border-primary-gold"
              />
            </label>
            {method?.kind === "dinheiro" ? (
              <label className="flex flex-col gap-1">
                <span className="text-xs text-primary-gold/70">Recebido (troco)</span>
                <input
                  value={received}
                  onChange={(e) => {
                    setReceived(e.target.value);
                    setError("");
                  }}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="Ex.: 100"
                  className="h-11 w-full min-w-0 rounded-lg border border-primary-gold/20 bg-secondary-black/70 px-2.5 text-right text-base text-primary-gold outline-none tabular-nums focus:border-primary-gold"
                />
              </label>
            ) : staffPay ? (
              <label className="flex flex-col gap-1">
                <span className="text-xs text-primary-gold/70">Quem consumiu</span>
                <select value={staffId} onChange={(e) => setStaffId(e.target.value)} className="h-11 w-full min-w-0 rounded-lg border border-primary-gold/25 bg-secondary-black/70 px-2 text-base text-primary-gold outline-none focus:border-primary-gold">
                  <option value="">Escolha…</option>
                  {staff.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </div>
          {!divided && ((!!cents && cents < due) || !!person) && !staffPay && (
            <input value={person} onChange={(e) => setPerson(e.target.value)} maxLength={40} autoComplete="off" placeholder="De quem (opcional)" aria-label="De quem (opcional)" className="h-11 rounded-lg border border-primary-gold/20 bg-secondary-black/70 px-2.5 text-base text-primary-gold outline-none focus:border-primary-gold" />
          )}
          {change > 0 && <p className="text-sm font-semibold text-emerald-300">Troco: {formatBRL(change)}</p>}
          {staffPay && staffPick && staffMonth && !teste && (
            <StaffMonthNote name={staffPick.name} month={monthLabel(staffMonth.ym).split(" de ")[0]} info={monthOf[staffPick.id]} thisConta={payments.filter((p) => isStaffPayment(p) && p.staffId === staffPick.id).reduce((s, p) => s + p.amountCents, 0) + (cents && cents > 0 ? cents : 0)} />
          )}
          {error && (
            <p role="alert" className="text-xs text-orange-300">
              {error}
            </p>
          )}
          <button type="submit" className="h-12 cursor-pointer rounded-xl bg-primary-gold text-[15px] font-bold text-primary-black transition hover:brightness-105">
            Receber {cents && cents > 0 ? formatBRL(cents) : ""}
            {part ? ` ${ofPart(part.label).replace("Comanda ", "")}` : ""}
          </button>
        </form>
      ) : (
        <p className="flex items-center gap-2 text-sm font-semibold text-emerald-300">
          <LuCheck size={16} /> Tudo pago. Falta só fechar.
        </p>
      )}

      {loose.length > 0 && (
        <ul className="flex flex-col">
          {loose.map((p) => (
            <li key={p.id} className="flex items-center gap-2 border-t border-primary-gold/10 py-0.5 text-sm">
              <span className="min-w-0 flex-1 truncate text-primary-gold/90">
                {p.methodName}
                {p.person && <span className="text-primary-gold/65"> · {p.person}</span>}
                {changeCents(p) > 0 && <span className="text-emerald-300/85"> · troco {formatBRL(changeCents(p))}</span>}
              </span>
              <span className="font-semibold text-primary-gold tabular-nums">{formatBRL(p.amountCents)}</span>
              <button type="button" onClick={() => onRemove(p.id)} aria-label={`Tirar o pagamento de ${formatBRL(p.amountCents)} em ${p.methodName}`} className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-md text-primary-gold/60 hover:text-invalid-color">
                <LuTrash2 size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}

      {toForm.length > 0 && (
        <div role="group" aria-label="Forma dos pagamentos da mesa" className="flex flex-col gap-1.5 border-t border-primary-gold/12 pt-3">
          <p className="text-xs leading-snug text-primary-gold/75">{formsLeft > 0 ? "Da mesa vem só o tipo. Escolher a forma é opcional: o que ficar sem ela é separado no Caixa → Fechar dia." : "Pagamentos da mesa, com a forma escolhida."}</p>
          {toForm.map(({ p, forms }) => {
            const byKind = kindMethod(p.kind);
            const known = forms.some((m) => m.id === p.methodId);
            return (
              <label key={p.id} className="flex items-center gap-2 text-sm">
                <span className="min-w-0 flex-1 truncate text-primary-gold/90">
                  {p.person ? `${short(p.person)} · ` : ""}
                  <span className="font-semibold tabular-nums text-primary-gold">{formatBRL(p.amountCents)}</span>
                </span>
                <select
                  value={known ? p.methodId : byKind.id}
                  onChange={(e) => onForm(p.id, forms.find((m) => m.id === e.target.value) ?? byKind)}
                  aria-label={`Forma do pagamento de ${formatBRL(p.amountCents)}${p.person ? ` ${ofPart(p.person)}` : ""}`}
                  className={`h-10 w-[55%] min-w-0 shrink-0 cursor-pointer rounded-lg border bg-secondary-black/70 px-2 text-sm outline-none focus:border-primary-gold ${known ? "border-primary-gold/45 font-semibold text-primary-gold" : "border-primary-gold/20 text-primary-gold/75"}`}
                >
                  <option value={byKind.id}>{byKind.name} (só o tipo)</option>
                  {forms.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </label>
            );
          })}
        </div>
      )}
    </section>
  );
});

export default PaymentArea;
