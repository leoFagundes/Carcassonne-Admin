"use client";

/**
 * Resumo do dia (aba Contas → botão): as contas do dia com código, quantidade
 * e valor de cada item, CPF e pagamentos, para lançar a nota em outro sistema;
 * e o dia inteiro somado por código. "Lançada no Catedral" fica gravada na
 * conta (vale em qualquer computador) com o CPF que foi; conta lançada que mudou
 * depois aparece no topo, para corrigir lá. Teclado: ←/→ trocam a visão; Esc fecha.
 */
import { useMemo, useRef, useState } from "react";
import { LuCheck, LuCopy, LuLoaderCircle, LuTriangleAlert } from "react-icons/lu";
import BottomSheet from "../lancar/bottomSheet";
import type { Conta } from "@/pedidos/contas";
import { catedralStatus, catedralSummary } from "@/pedidos/catedral";
import { contaLines, dayItems, listingContas } from "@/pedidos/dayListing";
import { useAlert } from "@/contexts/alertProvider";
import { daySummary } from "@/pedidos/daySummary";
import { formatCpf } from "@/rental/cpf";
import { formatBRL } from "@/rental/money";

type View = "contas" | "itens";
const VIEWS: { id: View; label: string }[] = [
  { id: "contas", label: "Por conta" },
  { id: "itens", label: "Itens somados" },
];

const time = (ms: number | null) => (ms === null ? "—" : new Date(ms).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }));
/** Marca ou desmarca "Lançada no Catedral". Sem: o Resumo só mostra. */
export type MarkCatedral = (conta: Conta, on: boolean) => Promise<void>;

function CopyCpf({ cpf }: { cpf: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(cpf);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Sem permissão de copiar: o número está na tela
    }
  };
  return (
    <span className="flex items-center gap-1.5 rounded-lg border border-emerald-300/30 bg-emerald-300/[0.06] py-0.5 pl-2 pr-0.5 text-xs text-emerald-100">
      <span className="text-[10px] font-semibold uppercase tracking-widest text-emerald-200/70">CPF</span>
      <span className="font-mono tabular-nums">{formatCpf(cpf)}</span>
      <button
        type="button"
        onClick={() => void copy()}
        aria-label={copied ? "CPF copiado" : `Copiar o CPF ${formatCpf(cpf)}`}
        title="Copiar só os números"
        className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-emerald-200/70 hover:bg-emerald-300/10 hover:text-emerald-100"
      >
        {copied ? <LuCheck size={13} /> : <LuCopy size={13} />}
      </button>
    </span>
  );
}

const codeCell = "w-12 shrink-0 font-mono text-sm font-bold tabular-nums text-primary-gold";
const qtyCell = "w-9 shrink-0 text-right text-sm tabular-nums text-primary-gold/85";
const moneyCell = "w-24 shrink-0 text-right text-sm tabular-nums";

function ContaCard({ conta, onMark }: { conta: Conta; onMark?: (on: boolean) => Promise<void> }) {
  const lines = useMemo(() => contaLines(conta), [conta]);
  const status = catedralStatus(conta);
  const done = status?.state === "lancada";
  const fix = status?.state === "corrigir" ? status : null;
  const [busy, setBusy] = useState(false);
  const run = async (on: boolean) => {
    if (!onMark || busy) return;
    setBusy(true);
    try {
      await onMark(on);
    } finally {
      setBusy(false);
    }
  };
  const who = conta.catedral ? `${conta.catedral.byName || "—"} às ${time(conta.catedral.at)} · ${conta.catedral.cpf ? `com CPF ${formatCpf(conta.catedral.cpf)}` : "sem CPF"}` : "";
  return (
    <li
      className={`flex flex-col gap-2.5 rounded-xl border p-3 transition-opacity ${
        fix ? "border-orange-300/45 bg-orange-300/[0.05]" : done ? "border-emerald-300/25 bg-emerald-300/[0.03] [&>*:not(.catedral)]:opacity-55" : "border-primary-gold/15 bg-primary-black/30"
      }`}
    >
      {fix && (
        <p className="catedral flex items-start gap-2 rounded-lg border border-orange-300/30 bg-orange-300/[0.08] px-2.5 py-2 text-xs text-orange-100">
          <LuTriangleAlert size={14} className="mt-0.5 shrink-0" aria-hidden />
          <span>
            {fix.problem}
            <span className="mt-0.5 block text-[11px] text-orange-100/75">Lançada por {who}.</span>
          </span>
        </p>
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="flex flex-col leading-tight">
          <span className="font-mono text-base font-bold text-primary-gold">{conta.numbers.join(" + ")}</span>
          <span className="text-[11px] text-primary-gold/65">
            mesa {conta.tables.join(", ")} · {time(conta.closedAt)}
          </span>
        </span>
        <span className="ml-auto">{conta.cpf ? <CopyCpf cpf={conta.cpf} /> : <span className="text-[11px] text-primary-gold/60">sem CPF</span>}</span>
      </div>

      <div className="flex flex-col">
        <div className="flex items-center gap-2 border-b border-primary-gold/10 pb-1 text-[10px] font-semibold uppercase tracking-widest text-primary-gold/60" aria-hidden>
          <span className="w-12 shrink-0">Cód</span>
          <span className="w-9 shrink-0 text-right">Qtd</span>
          <span className="min-w-0 flex-1">Item</span>
          <span className="w-24 shrink-0 text-right">Valor</span>
        </div>
        <ul className="flex flex-col">
          {lines.map((l, i) => (
            <li key={i} className="flex items-start gap-2 border-b border-primary-gold/[0.06] py-1.5 last:border-b-0">
              <span className={`${codeCell} ${l.code === null ? "text-primary-gold/60" : ""}`}>{l.code === null ? "—" : l.code}</span>
              <span className={qtyCell}>{l.qty}</span>
              <span className="min-w-0 flex-1 leading-tight">
                <span className="block text-sm text-primary-gold/90">{l.label}</span>
                {(l.note || l.partCodes?.length) && (
                  <span className={`block text-[11px] ${l.discountCents > 0 && !l.partCodes ? "text-sky-200/80" : "text-primary-gold/60"}`}>
                    {l.note}
                    {l.partCodes?.length ? ` · códigos ${l.partCodes.join(", ")}` : ""}
                    {l.discountCents > 0 && ` · −${formatBRL(l.discountCents)}`}
                  </span>
                )}
              </span>
              <span className={`${moneyCell} text-primary-gold/85`}>{formatBRL(l.netCents)}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="flex flex-col gap-0.5 border-t border-primary-gold/10 pt-2 text-xs text-primary-gold/65">
        <span className="flex justify-between">
          Subtotal <span className="tabular-nums">{formatBRL(conta.subtotalCents)}</span>
        </span>
        {conta.contaAdjustments
          .filter((c) => c.cents > 0)
          .map((c, i) => (
            <span key={i} className="flex justify-between text-sky-200/85">
              Desconto na conta{c.reason ? `: ${c.reason}` : ""} <span className="tabular-nums">−{formatBRL(c.cents)}</span>
            </span>
          ))}
        <span className="flex justify-between">
          {conta.options.service ? "Serviço" : "Serviço (retirado)"} <span className="tabular-nums">{formatBRL(conta.serviceCents)}</span>
        </span>
        <span className="flex justify-between text-sm font-bold text-primary-gold">
          Total <span className="tabular-nums">{formatBRL(conta.totalCents)}</span>
        </span>
        <span className="mt-1 text-[11px] text-primary-gold/70">
          {conta.payments.length ? conta.payments.map((p) => `${p.methodName} ${formatBRL(p.amountCents)}`).join(" · ") : "Sem pagamento (conta zerada)"}
        </span>
      </div>
      {onMark && fix && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void run(fix.fix === "remarcar")}
          title={fix.fix === "remarcar" ? "A nota de lá já está com o CPF de agora" : "A nota de lá foi cancelada: tira a marca"}
          className="catedral flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border border-orange-300/50 text-sm font-semibold text-orange-100 transition-colors hover:bg-orange-300/10 disabled:opacity-50"
        >
          {busy ? <LuLoaderCircle size={15} className="animate-spin" aria-hidden /> : <LuCheck size={15} aria-hidden />}
          {fix.fix === "remarcar" ? "Corrigido no Catedral" : "Nota cancelada no Catedral"}
        </button>
      )}
      {onMark && !fix && status && (
        <button
          type="button"
          aria-pressed={done}
          disabled={busy}
          aria-label={`Conta ${conta.numbers.join(" + ")}: ${done ? `lançada no Catedral (${who}); tocar desfaz` : "marcar como lançada no Catedral"}`}
          onClick={() => void run(!done)}
          className={`catedral flex min-h-10 cursor-pointer flex-wrap items-center justify-center gap-x-2 rounded-lg border px-2 py-1 text-sm font-semibold transition-colors disabled:opacity-50 ${
            done ? "border-emerald-300/40 bg-emerald-300/10 text-emerald-200 hover:bg-emerald-300/15" : "border-primary-gold/30 text-primary-gold/85 hover:border-primary-gold"
          }`}
        >
          {busy ? <LuLoaderCircle size={15} className="animate-spin" aria-hidden /> : done && <LuCheck size={16} aria-hidden />}
          {done ? "Lançada no Catedral" : "Marcar como lançada no Catedral"}
          {done && <span className="text-[11px] font-normal text-emerald-200/75">{who}</span>}
        </button>
      )}
      {!onMark && done && <span className="catedral text-center text-xs text-emerald-200/80">Lançada no Catedral · {who}</span>}
    </li>
  );
}

function ItemsView({ contas }: { contas: Conta[] }) {
  const items = useMemo(() => dayItems(contas), [contas]);
  const s = useMemo(() => daySummary(contas), [contas]);
  const itemsCents = items.reduce((n, i) => n + i.netCents, 0);
  const contaDiscount = contas.reduce((n, c) => n + c.contaDiscountCents, 0);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col">
        <div className="flex items-center gap-2 border-b border-primary-gold/10 pb-1 text-[10px] font-semibold uppercase tracking-widest text-primary-gold/60" aria-hidden>
          <span className="w-12 shrink-0">Cód</span>
          <span className="min-w-0 flex-1">Item</span>
          <span className="w-9 shrink-0 text-right">Qtd</span>
          <span className="w-24 shrink-0 text-right">Valor</span>
        </div>
        <ul className="flex flex-col">
          {items.map((it) => (
            <li key={`${it.code}|${it.label}`} className="flex items-baseline gap-2 border-b border-primary-gold/[0.06] py-1.5 last:border-b-0">
              <span className={`${codeCell} ${it.code === null ? "text-primary-gold/60" : ""}`}>{it.code === null ? "—" : it.code}</span>
              <span className="min-w-0 flex-1 text-sm text-primary-gold/90">
                {it.label}
                {it.netCents < it.grossCents && <span className="block text-[11px] text-sky-200/75">−{formatBRL(it.grossCents - it.netCents)} em descontos</span>}
              </span>
              <span className={qtyCell}>{it.qty}</span>
              <span className={`${moneyCell} text-primary-gold/85`}>{formatBRL(it.netCents)}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="flex flex-col gap-0.5 rounded-xl border border-primary-gold/12 bg-primary-black/30 p-3 text-sm text-primary-gold/70">
        <span className="flex justify-between">
          Itens e entradas <span className="tabular-nums">{formatBRL(itemsCents)}</span>
        </span>
        {contaDiscount > 0 && (
          <span className="flex justify-between text-sky-200/85">
            Descontos na conta <span className="tabular-nums">−{formatBRL(contaDiscount)}</span>
          </span>
        )}
        <span className="flex justify-between">
          Serviço <span className="tabular-nums">{formatBRL(s.serviceCents)}</span>
        </span>
        <span className="flex justify-between text-base font-bold text-primary-gold">
          Total do dia <span className="tabular-nums">{formatBRL(s.totalCents)}</span>
        </span>
        {s.payments.length > 0 && (
          <ul className="mt-2 flex flex-col gap-0.5 border-t border-primary-gold/10 pt-2 text-xs">
            {s.payments.map((p) => (
              <li key={p.name} className="flex justify-between">
                <span>
                  {p.name} <span className="text-primary-gold/60">· {p.count}×</span>
                </span>
                <span className="tabular-nums">{formatBRL(p.cents)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

type Show = "todas" | "faltam" | "lancadas";
const SHOWS: { id: Show; label: string }[] = [
  { id: "todas", label: "Todas" },
  { id: "faltam", label: "Faltam" },
  { id: "lancadas", label: "Lançadas" },
];

export default function DayListingModal({ contas, dayName, onClose, onMark }: { contas: Conta[]; dayName: string; onClose: () => void; onMark?: MarkCatedral }) {
  const { addAlert } = useAlert();
  const list = useMemo(() => listingContas(contas), [contas]);
  const cat = useMemo(() => catedralSummary(contas), [contas]);
  const [view, setView] = useState<View>("contas");
  const [onlyCpf, setOnlyCpf] = useState(false);
  const [show, setShow] = useState<Show>("todas");
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const withCpf = list.filter((c) => c.cpf).length;
  const fixIds = new Set(cat.fix.map((c) => c.id));
  const shown = list.filter((c) => {
    if (onlyCpf && !c.cpf) return false;
    if (fixIds.has(c.id)) return false;
    const st = catedralStatus(c)?.state;
    return show === "todas" || (show === "faltam" ? st === "falta" : st === "lancada");
  });
  const mark = onMark
    ? (c: Conta) => async (on: boolean) => {
        try {
          await onMark(c, on);
        } catch (e) {
          console.error("Erro ao marcar no Catedral:", e);
          addAlert("Não foi possível gravar. Confira a internet (se o CPF mudou em outro aparelho, confira de novo).");
        }
      }
    : () => undefined;
  const total = list.reduce((n, c) => n + c.totalCents, 0);

  const tabKeys = (e: React.KeyboardEvent, i: number) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const next = (i + (e.key === "ArrowRight" ? 1 : VIEWS.length - 1)) % VIEWS.length;
    setView(VIEWS[next].id);
    tabs.current[next]?.focus();
  };

  return (
    <BottomSheet
      wide
      tall
      title="Resumo do dia"
      subtitle={
        <>
          {dayName} · {list.length} {list.length === 1 ? "conta" : "contas"} · {formatBRL(total)}
        </>
      }
      onClose={onClose}
      autoFocus='[role="tab"][aria-selected="true"]'
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <div role="tablist" aria-label="Como ver" className="flex rounded-xl border border-primary-gold/20 p-0.5">
            {VIEWS.map((v, i) => (
              <button
                key={v.id}
                ref={(el) => {
                  tabs.current[i] = el;
                }}
                type="button"
                role="tab"
                id={`resumo-tab-${v.id}`}
                aria-selected={view === v.id}
                aria-controls="resumo-panel"
                tabIndex={view === v.id ? 0 : -1}
                onClick={() => setView(v.id)}
                onKeyDown={(e) => tabKeys(e, i)}
                className={`h-9 cursor-pointer rounded-[10px] px-3.5 text-sm font-semibold transition-colors ${view === v.id ? "bg-primary-gold text-primary-black" : "text-primary-gold/65 hover:text-primary-gold"}`}
              >
                {v.label}
              </button>
            ))}
          </div>
          {view === "contas" && (
            <>
              <label className={`flex h-9 items-center gap-2 px-1 text-xs ${withCpf ? "cursor-pointer text-primary-gold/75" : "text-primary-gold/60"}`}>
                <input type="checkbox" checked={onlyCpf} disabled={!withCpf && !onlyCpf} onChange={(e) => setOnlyCpf(e.target.checked)} className="h-4 w-4 accent-[#e6c56b]" />
                Só com CPF ({withCpf})
              </label>
              <div role="radiogroup" aria-label="Quais contas" className="flex rounded-xl border border-primary-gold/20 p-0.5">
                {SHOWS.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    role="radio"
                    aria-checked={show === o.id}
                    onClick={() => setShow(o.id)}
                    className={`h-8 cursor-pointer rounded-[10px] px-2.5 text-xs font-semibold transition-colors ${show === o.id ? "bg-primary-gold/20 text-primary-gold" : "text-primary-gold/65 hover:text-primary-gold"}`}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
              {cat.total > 0 && (
                <span className={`ml-auto text-xs font-semibold tabular-nums ${cat.done === cat.total && !cat.fix.length ? "text-emerald-300" : "text-primary-gold/60"}`} aria-live="polite">
                  {cat.done === cat.total ? "Todas lançadas no Catedral" : `${cat.done} de ${cat.total} lançadas${cat.missingWithCpf ? ` · ${cat.missingWithCpf} com CPF faltando` : ""}`}
                </span>
              )}
            </>
          )}
        </div>

        <div id="resumo-panel" role="tabpanel" aria-labelledby={`resumo-tab-${view}`}>
          {view === "itens" ? (
            list.length ? (
              <ItemsView contas={list} />
            ) : (
              <p className="py-8 text-center text-sm text-primary-gold/65">Nenhuma conta neste dia.</p>
            )
          ) : (
            <div className="flex flex-col gap-3">
              {cat.fix.length > 0 && (
                <section aria-label="Corrigir no Catedral" className="flex flex-col gap-2">
                  <h4 className="flex items-center gap-1.5 px-1 text-xs font-semibold uppercase tracking-widest text-orange-200">
                    <LuTriangleAlert size={13} aria-hidden /> Corrigir no Catedral ({cat.fix.length})
                  </h4>
                  <ul className="flex flex-col gap-2.5">
                    {cat.fix.map((c) => (
                      <ContaCard key={c.id} conta={c} onMark={onMark && mark(c)} />
                    ))}
                  </ul>
                </section>
              )}
              {shown.length ? (
                <ul className="flex flex-col gap-2.5">
                  {shown.map((c) => (
                    <ContaCard key={c.id} conta={c} onMark={onMark && mark(c)} />
                  ))}
                </ul>
              ) : (
                <p className="py-8 text-center text-sm text-primary-gold/65">
                  {!list.length ? "Nenhuma conta neste dia." : show === "faltam" ? "Nenhuma conta faltando lançar." : show === "lancadas" ? "Nenhuma conta lançada ainda." : "Nenhuma conta com CPF neste dia."}
                </p>
              )}
            </div>
          )}
        </div>
        {view === "contas" && shown.length > 0 && (
          <div className="flex flex-col gap-1 text-[11px] leading-relaxed text-primary-gold/60">
            <p>
              <strong className="font-semibold text-primary-gold/65">Lançada no Catedral:</strong> marque depois de lançar a nota da conta lá. A marca fica gravada na conta, com quem marcou, a hora e o CPF
              que foi junto; vale em qualquer computador e no Fechamento da noite. Não muda os valores da conta.
            </p>
            <p>Se depois de lançada o CPF mudar, ou a conta for reaberta ou marcada como teste, ela sobe para <strong className="font-semibold text-primary-gold/65">Corrigir no Catedral</strong> até ser resolvida lá.</p>
            <p>Contas de teste, reabertas e canceladas não entram. Código &ldquo;—&rdquo;: entrada, combo ou conta fechada antes de o código ser guardado.</p>
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
