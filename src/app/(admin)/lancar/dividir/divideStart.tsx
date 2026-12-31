"use client";

/** Dividir conta, passo 1: qual comanda ou mesa. As divisões em andamento ficam embaixo, para continuar com um toque. */
import { useEffect, useRef, useState } from "react";
import { LuChevronRight, LuTriangleAlert } from "react-icons/lu";
import { parseAmountExpr } from "@/caixa/amounts";
import { isGoing, type DivideSession } from "@/pedidos/calcStore";
import { canJoinAll, type ContaChoice } from "@/pedidos/calculator";
import { entradaPriceFor, type ClosingRules } from "@/pedidos/closingRules";
import { MAX_COMANDAS_PER_CONTA } from "@/pedidos/contas";
import type { Comanda } from "@/pedidos/orders";
import type { PendingConta } from "@/pedidos/pendingConta";
import { fromLaunchField, pickComandas, type Picked } from "@/pedidos/pickComandas";
import { formatBRL } from "@/rental/money";
import { TopBar } from "./divideScreen";

export const joinNumbers = (list: { number: number }[]) => list.map((c) => c.number).join(" + ");
const cleanDigits = (v: string) => v.replace(/[^\d,.+;\s]/g, "").slice(0, 60);

/** A comanda ou mesa digitada: o campo, os avisos e a pergunta da "só entrada". Serve aqui e em "+ Comanda". */
export function ComandaField({
  open,
  rules,
  initial,
  onlyComanda = false,
  busy = false,
  autoFocus = true,
  onPick,
}: {
  open: Comanda[] | null;
  rules: ClosingRules | null;
  initial?: { text: string; by: "comanda" | "mesa"; exact?: boolean } | null;
  onlyComanda?: boolean;
  busy?: boolean;
  autoFocus?: boolean;
  /** Devolve o motivo se não deu. */
  onPick: (list: Picked[], byTable: boolean) => string | null;
}) {
  const [by, setBy] = useState<"comanda" | "mesa">(onlyComanda ? "comanda" : (initial?.by ?? "comanda"));
  const [text, setText] = useState(initial?.text ?? "");
  const [error, setError] = useState("");
  const [askEmpty, setAskEmpty] = useState<number[]>([]);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (autoFocus) input.current?.focus();
  }, [autoFocus]);

  const submit = (confirmEmpty = false, typed: { text: string; by: "comanda" | "mesa" } = { text, by }) => {
    if (!open || busy) return;
    // OK de novo confirma a pergunta que está na tela
    const r = pickComandas(typed.text, typed.by, open, { entrada: !!rules?.entrada.enabled, confirmEmpty: confirmEmpty || askEmpty.length > 0 });
    setError("");
    if (r.kind === "erro") return setError(r.error);
    if (r.kind === "vazias") return setAskEmpty(r.numbers);
    setAskEmpty([]);
    const bad = onPick(r.comandas, r.byTable);
    if (bad) setError(bad);
  };
  // O que já estava digitado no Lançar: abre sozinho quando as comandas chegam
  const tried = useRef(!initial?.text);
  useEffect(() => {
    if (tried.current || !open || busy) return;
    tried.current = true;
    const from = initial && !initial.exact ? fromLaunchField(initial.text, initial.by, open) : { text, by };
    setText(from.text);
    setBy(from.by);
    submit(false, from);
    // Só uma vez, com a lista carregada
  }, [open, busy]);

  return (
    <div className="flex flex-col gap-2">
      {!onlyComanda && (
        <div role="radiogroup" aria-label="Dividir por comanda ou por mesa" className="flex rounded-xl border border-primary-gold/25 bg-secondary-black/70 p-0.5">
          {(["comanda", "mesa"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={by === m}
              tabIndex={by === m ? 0 : -1}
              onClick={() => {
                setBy(m);
                setText("");
                setError("");
                setAskEmpty([]);
                requestAnimationFrame(() => input.current?.focus());
              }}
              onKeyDown={(e) => {
                if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
                e.preventDefault();
                setBy(m === "mesa" ? "comanda" : "mesa");
                setText("");
                ((e.currentTarget.nextElementSibling ?? e.currentTarget.previousElementSibling) as HTMLElement | null)?.focus();
              }}
              className={`h-10 min-w-0 flex-1 cursor-pointer rounded-[0.6rem] text-sm font-semibold transition-colors ${by === m ? "bg-primary-gold text-primary-black" : "text-primary-gold/85"}`}
            >
              {m === "comanda" ? "Comanda" : "Mesa"}
            </button>
          ))}
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="flex gap-2"
      >
        <input
          ref={input}
          value={text}
          onChange={(e) => {
            setText(cleanDigits(e.target.value));
            setError("");
            setAskEmpty([]);
          }}
          inputMode="decimal"
          enterKeyHint="go"
          autoComplete="off"
          aria-label={by === "mesa" ? "Número da mesa (1,2 para mesas juntas)" : "Número da comanda (1001,1002 junta as duas)"}
          aria-invalid={!!error}
          placeholder={by === "mesa" ? "42 ou 1,2" : "1001 ou 1001,1002"}
          className="h-14 min-w-0 flex-1 rounded-xl border border-primary-gold/30 bg-secondary-black/85 px-4 font-mono text-2xl font-semibold text-primary-gold outline-none placeholder:text-lg placeholder:text-primary-gold/55 focus:border-primary-gold"
        />
        <button type="submit" disabled={!text.trim() || !open || busy} className="h-14 shrink-0 cursor-pointer rounded-xl bg-primary-gold px-6 text-base font-bold text-primary-black disabled:opacity-50">
          OK
        </button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-orange-200">
          {error}
        </p>
      )}
      {askEmpty.length > 0 && rules && (
        <div role="alert" className="flex flex-col gap-2.5 rounded-xl border border-primary-gold/30 bg-secondary-black/70 p-3">
          <p className="text-sm leading-snug text-primary-gold/90">
            {askEmpty.length === 1 ? `A ${askEmpty[0]} não está aberta: nada foi pedido nela.` : `As ${askEmpty.join(", ")} não estão abertas: nada foi pedido nelas.`} Cobrar só a entrada ({formatBRL(entradaPriceFor(rules, Date.now()))}
            {askEmpty.length > 1 ? " cada" : ""})?
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={() => submit(true)} className="h-12 flex-1 cursor-pointer rounded-xl bg-primary-gold px-3 text-sm font-bold text-primary-black">
              Só a entrada
            </button>
            <button
              type="button"
              onClick={() => {
                setAskEmpty([]);
                input.current?.focus();
              }}
              className="h-12 cursor-pointer rounded-xl border border-primary-gold/30 px-4 text-sm text-primary-gold/90"
            >
              Corrigir
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Uma conta para tocar: os números, de onde ela vem e o valor. */
export function ContaButton({ title, sub, value, onClick }: { title: string; sub?: string; value?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex min-h-16 w-full cursor-pointer items-center gap-3 rounded-xl border border-primary-gold/25 bg-secondary-black/60 px-3.5 py-2.5 text-left hover:border-primary-gold/60 active:bg-primary-gold/10">
      <span className="flex min-w-0 flex-1 flex-col leading-snug">
        <span className="font-mono text-base font-bold text-primary-gold [overflow-wrap:anywhere]">{title}</span>
        {sub && <span className="text-[13px] text-primary-gold/85">{sub}</span>}
      </span>
      {value && <span className="shrink-0 text-[15px] font-semibold tabular-nums text-primary-gold">{value}</span>}
      <LuChevronRight size={18} className="shrink-0 text-primary-gold/80" aria-hidden />
    </button>
  );
}

/** Mais de uma conta nas comandas pedidas: escolher uma (cada uma tem os seus descontos). */
export function ChooseConta({ choices, refs, title, onChoose }: { choices: ContaChoice[]; refs: (ids: string[]) => Picked[]; title: string; onChoose: (list: Picked[], pending: PendingConta | null) => void }) {
  const all = choices.flatMap((c) => c.ids);
  const join = canJoinAll(choices) && all.length <= MAX_COMANDAS_PER_CONTA;
  const printed = (p: PendingConta) => (p.printedAt === null ? "Montada no computador" : "Impressa");
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h2 className="text-[15px] font-semibold text-primary-gold">{title}</h2>
      {join && <ContaButton title="Todas juntas" sub={joinNumbers(refs(all))} onClick={() => onChoose(refs(all), choices.find((c) => c.pending)?.pending ?? null)} />}
      {choices.map((c, i) => (
        <ContaButton
          key={c.pending?.id ?? "sem"}
          title={joinNumbers(refs(c.ids))}
          sub={c.pending ? `${choices.filter((x) => x.pending).length > 1 ? `Conta ${i + 1} · ` : ""}${printed(c.pending)}` : "Sem conta no computador"}
          value={c.pending ? formatBRL(c.pending.printed.totalCents) : undefined}
          onClick={() => onChoose(refs(c.ids), c.pending)}
        />
      ))}
      {!join && <p className="text-[13px] leading-snug text-primary-gold/85">Cada conta tem os descontos dela, por isso são recebidas uma de cada vez. Para virar uma só, é preciso juntar no computador.</p>}
    </section>
  );
}

export default function DivideStart({
  first,
  open,
  ready,
  rules,
  failed,
  sessions,
  choicesFor,
  refs,
  onOpenConta,
  onValue,
  onResume,
  onStay,
  onBack,
}: {
  first: { text: string; by: "comanda" | "mesa"; exact?: boolean } | null;
  open: Comanda[] | null;
  ready: boolean;
  rules: ClosingRules | null;
  failed: boolean;
  sessions: DivideSession[];
  choicesFor: (list: Picked[]) => ContaChoice[];
  refs: (ids: string[]) => Picked[];
  onOpenConta: (list: Picked[], pending: PendingConta | null) => void;
  onValue: (cents: number) => void;
  onResume: (id: string) => void;
  /** Não deu para ir direto: daqui em diante, voltar passa por esta tela. */
  onStay: () => void;
  onBack: () => void;
}) {
  const [choices, setChoices] = useState<ContaChoice[] | null>(null);
  const [value, setValue] = useState<string | null>(null);
  const valueCents = parseAmountExpr(value ?? "") ?? 0;
  const pick = (list: Picked[], byTable: boolean): string | null => {
    const found = choicesFor(list);
    if (!found.length) return "Essa conta acabou de ser fechada.";
    // Digitou os números: quer juntas (se der). Mesa com contas separadas: pergunta
    if (found.length === 1 || (!byTable && canJoinAll(found))) {
      const ids = found.flatMap((c) => c.ids);
      if (ids.length > MAX_COMANDAS_PER_CONTA) return `No máximo ${MAX_COMANDAS_PER_CONTA} comandas numa conta.`;
      onOpenConta(refs(ids), found.find((c) => c.pending)?.pending ?? null);
      return null;
    }
    onStay();
    setChoices(found);
    return null;
  };
  const openIds = (open ?? []).map((c) => c.id);
  // Em andamento: as que ainda têm comanda aberta (ou só um valor)
  const going = sessions.filter((s) => isGoing(s, openIds));

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-3 pb-6 sm:px-6">
      <TopBar title="Dividir conta" sub="Dividir e receber na mesa" onBack={onBack} />
      <div className="mx-auto flex w-full max-w-xl flex-col gap-5 pt-4">
        {failed && (
          <p role="alert" className="flex items-start gap-2 text-sm text-orange-200">
            <LuTriangleAlert size={16} className="mt-0.5 shrink-0" aria-hidden /> Não foi possível ler tudo. Confira a internet antes de cobrar.
          </p>
        )}
        <ComandaField
          open={open}
          rules={rules}
          initial={first}
          busy={!ready}
          onPick={(list, byTable) => {
            setChoices(null);
            return pick(list, byTable);
          }}
        />
        {!ready && !failed && <p className="-mt-3 text-sm text-primary-gold/85">Carregando as comandas…</p>}
        {choices && <ChooseConta title="Qual conta?" choices={choices} refs={refs} onChoose={onOpenConta} />}

        {!choices && going.length > 0 && (
          <section aria-label="Em andamento" className="flex flex-col gap-2">
            <h2 className="text-[13px] font-semibold text-primary-gold/85">Em andamento</h2>
            {going.map((s) => (
              <ContaButton
                key={s.id}
                title={s.source === "valor" ? formatBRL(s.valueCents) : joinNumbers(s.comandas)}
                sub={s.payments.length ? (s.leftCents > 0 ? `Recebido ${formatBRL(s.payments.reduce((t, p) => t + p.amountCents, 0))}` : "Tudo recebido") : "Nada recebido ainda"}
                value={s.leftCents > 0 ? `falta ${formatBRL(s.leftCents)}` : undefined}
                onClick={() => onResume(s.id)}
              />
            ))}
          </section>
        )}

        {!choices &&
          (value === null ? (
            <button type="button" onClick={() => setValue("")} className="h-11 cursor-pointer self-start text-sm text-primary-gold/85 underline decoration-primary-gold/40 underline-offset-4">
              Dividir só um valor, sem comanda
            </button>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (valueCents > 0) onValue(valueCents);
              }}
              className="flex gap-2"
            >
              <label className="flex h-14 min-w-0 flex-1 items-center gap-2 rounded-xl border border-primary-gold/30 bg-secondary-black/85 px-4 focus-within:border-primary-gold">
                <span className="text-primary-gold/85">R$</span>
                <input
                  autoFocus
                  value={value}
                  onChange={(e) => setValue(e.target.value.replace(/[^\d.,+\-*/ ]/g, "").slice(0, 30))}
                  inputMode="decimal"
                  enterKeyHint="go"
                  autoComplete="off"
                  placeholder="0,00"
                  aria-label="Valor para dividir"
                  className="min-w-0 flex-1 bg-transparent font-mono text-2xl font-semibold tabular-nums text-primary-gold outline-none placeholder:text-primary-gold/55"
                />
              </label>
              <button type="submit" disabled={valueCents <= 0} className="h-14 shrink-0 cursor-pointer rounded-xl bg-primary-gold px-6 text-base font-bold text-primary-black disabled:opacity-50">
                OK
              </button>
            </form>
          ))}
      </div>
    </div>
  );
}
