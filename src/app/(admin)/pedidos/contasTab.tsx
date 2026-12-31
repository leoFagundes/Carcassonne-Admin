"use client";

/**
 * Aba "Contas" (Pedidos): as contas fechadas de um dia de trabalho (hoje por padrão), com o que foi cobrado,
 * descontos (quem deu e por quê), pagamentos e "Reimprimir". Procurar por comanda, mesa ou quem fechou
 * (no dia; a comanda também em todos os dias). Gerente reabre a conta fechada por engano (mesmo dia de trabalho).
 * Teclado: "/" procura; Tab percorre as contas; Enter abre/fecha; ←/→ no seletor trocam o dia.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { LuChevronDown, LuChevronLeft, LuChevronRight, LuClipboardList, LuFlaskConical, LuIdCard, LuPrinter, LuReceiptText, LuRotateCcw, LuSearch, LuTrash2, LuX } from "react-icons/lu";
import { useAlert } from "@/contexts/alertProvider";
import { businessDate } from "@/caixa/dates";
import { useWorkdayTurnHour } from "@/pedidos/turnHour";
import { findSector } from "@/pedidos/config";
import { dayLabel, shiftDay } from "@/pedidos/workday";
import DaySummaryPanel from "./daySummaryPanel";
import DayListingModal from "./dayListingModal";
import { cpfProblem, maskCpf } from "@/pedidos/cpfNota";
import { formatCpf, normalizeCpf } from "@/rental/cpf";
import { billPrintRows, changeCents, dayTotalCents, filterContas, reopenProblem, type Conta } from "@/pedidos/contas";
import { catedralStatus } from "@/pedidos/catedral";
import { formatBRL } from "@/rental/money";
import type { findContasByNumber, printConta, reopenConta, setContaCatedral, setContaCpf, setContaTeste, subscribeContasOfDay } from "@/services/repositories/ContaRepository";
import TestContasPanel, { type TestContasServices } from "./testContasPanel";
import LoadingSkeleton from "./loadingSkeleton";
import { testCleanupPlan, testeProblem } from "@/pedidos/testContas";
import { usePermissions } from "@/permissions/PermissionsProvider";
import { useShortcut, useShortcutLabel } from "./shortcuts";

export type ContasServices = {
  subscribeContasOfDay: typeof subscribeContasOfDay;
  printConta: typeof printConta;
  findContasByNumber: typeof findContasByNumber;
  reopenConta: typeof reopenConta;
  setContaTeste: typeof setContaTeste;
  setContaCpf: typeof setContaCpf;
  setContaCatedral: typeof setContaCatedral;
} & TestContasServices;

const when = (ms: number | null) =>
  ms === null ? "agora" : new Date(ms).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

const pct = (bps: number) => `${String(bps / 100).replace(".", ",")}%`;
const ADJUST: Record<string, string> = { cortesia: "cortesia", cancelar: "cancelado", valor: "desconto", percentual: "desconto" };

/** Lançada no Catedral, falta lançar ou corrigir lá (só nas contas que viram nota, ou que já foram lançadas). */
function CatedralTag({ conta }: { conta: Conta }) {
  const s = catedralStatus(conta);
  if (!s) return null;
  const [text, tone] =
    s.state === "lancada"
      ? ["no Catedral", "border-emerald-300/40 text-emerald-200"]
      : s.state === "corrigir"
        ? ["corrigir no Catedral", "border-orange-300/60 bg-orange-300/15 text-orange-100"]
        : ["falta no Catedral", "border-primary-gold/25 text-primary-gold/60"];
  return (
    <span title={s.state === "corrigir" ? s.problem : undefined} className={`rounded-full border px-2 py-0.5 font-sans text-[10px] font-semibold ${tone}`}>
      {text}
    </span>
  );
}

/** CPF na nota depois de fechada: mostra, põe, muda ou tira. */
function CpfNota({ conta, services }: { conta: Conta; services: ContasServices }) {
  const { addAlert } = useAlert();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const start = () => {
    setValue(conta.cpf ? formatCpf(conta.cpf) : "");
    setError("");
    setEditing(true);
  };
  const save = async () => {
    const problem = cpfProblem(value);
    if (problem) return setError(problem);
    const cpf = normalizeCpf(value);
    if (cpf === conta.cpf) return setEditing(false);
    setSaving(true);
    try {
      await services.setContaCpf(conta.id, cpf);
      addAlert(cpf ? "CPF na nota gravado." : "CPF tirado da conta.");
      setEditing(false);
    } catch (e) {
      console.error("Erro ao gravar o CPF:", e);
      setError("Não foi possível gravar. Confira a internet e se as regras do banco foram publicadas.");
    } finally {
      setSaving(false);
    }
  };
  if (!editing)
    return (
      <div className="flex flex-wrap items-center gap-2 border-t border-primary-gold/10 pt-2 text-xs">
        <LuIdCard size={14} className="text-primary-gold/60" aria-hidden />
        {conta.cpf ? (
          <>
            <span className="text-primary-gold/60">CPF na nota</span>
            <span className="font-mono text-primary-gold tabular-nums">{formatCpf(conta.cpf)}</span>
            <button type="button" onClick={start} className="h-8 cursor-pointer rounded-lg px-2 text-primary-gold/70 underline-offset-2 hover:text-primary-gold hover:underline">
              Mudar
            </button>
          </>
        ) : (
          <button type="button" onClick={start} className="h-8 cursor-pointer rounded-lg px-1 text-primary-gold/70 underline-offset-2 hover:text-primary-gold hover:underline">
            Pôr CPF na nota
          </button>
        )}
        {conta.catedral && (
          <span className="basis-full text-[11px] text-orange-200/85">
            Já lançada no Catedral {conta.catedral.cpf ? `com CPF ${formatCpf(conta.catedral.cpf)}` : "sem CPF"}: mudar aqui pede para corrigir a nota lá.
          </span>
        )}
      </div>
    );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      className="flex flex-col gap-1.5 border-t border-primary-gold/10 pt-2"
    >
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={`cpf-${conta.id}`} className="text-xs text-primary-gold/65">
          CPF na nota
        </label>
        <input
          id={`cpf-${conta.id}`}
          autoFocus
          value={value}
          inputMode="numeric"
          autoComplete="off"
          placeholder="000.000.000-00"
          aria-invalid={!!error}
          aria-describedby={error ? `cpf-erro-${conta.id}` : undefined}
          onChange={(e) => {
            setValue(maskCpf(e.target.value));
            setError("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              setEditing(false);
            }
          }}
          className="h-9 w-40 rounded-lg border border-primary-gold/30 bg-secondary-black px-2 font-mono text-base text-primary-gold tabular-nums outline-none focus:border-primary-gold sm:text-sm"
        />
        <button type="submit" disabled={saving} className="h-9 cursor-pointer rounded-lg bg-primary-gold px-3 text-xs font-bold text-primary-black hover:brightness-105 disabled:opacity-50">
          {saving ? "Gravando…" : "Gravar"}
        </button>
        <button type="button" onClick={() => setEditing(false)} className="h-9 cursor-pointer rounded-lg px-2 text-xs text-primary-gold/60 hover:text-primary-gold">
          Cancelar
        </button>
      </div>
      {error ? (
        <p id={`cpf-erro-${conta.id}`} role="alert" className="text-xs text-orange-300">
          {error}
        </p>
      ) : (
        <p className="text-[11px] text-primary-gold/60">Apagar tudo e gravar tira o CPF da conta.</p>
      )}
    </form>
  );
}

/** A conta aberta: itens, pagamentos, CPF, reabrir e reimprimir (aqui e na busca do Ao vivo). */
export function ContaDetail({ conta, sectors, billSector, services, canReopen }: { conta: Conta; sectors: string[]; billSector: string; services: ContasServices; canReopen: boolean }) {
  const { addAlert } = useAlert();
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const reopenBlock = reopenProblem(conta, Date.now());
  // Marcar como teste: no mesmo dia de trabalho (o master em qualquer dia)
  const { access } = usePermissions();
  const testeBlock = testeProblem(conta, Date.now(), access.kind === "master");
  const nums = conta.numbers.join(", ");
  const reopen = async () => {
    setBusy(true);
    try {
      await services.reopenConta(conta.id);
      addAlert(conta.numbers.length === 1 ? `Conta reaberta: a comanda ${nums} voltou para Ao vivo.` : `Conta reaberta: as comandas ${nums} voltaram para Ao vivo.`);
      setConfirming(false);
    } catch (e) {
      console.error("Erro ao reabrir a conta:", e);
      addAlert(e instanceof Error && !/permission|insufficient/i.test(e.message) ? e.message : "Não foi possível reabrir. Confira a internet e a permissão Dar desconto e cortesia.");
    } finally {
      setBusy(false);
    }
  };
  /** Conta de teste: apaga só esta (conta, comandas e envios), como o Comandas de teste faz com todas. */
  const removeTest = async () => {
    setBusy(true);
    try {
      await services.deleteTestContas(testCleanupPlan([conta]));
      addAlert("Conta de teste excluída.");
    } catch (e) {
      console.error("Erro ao excluir a conta de teste:", e);
      addAlert("Não foi possível excluir. Confira a internet e a permissão Dar desconto e cortesia.");
      setBusy(false);
    }
  };
  const toggleTeste = async () => {
    if (testeBlock) return addAlert(testeBlock);
    setBusy(true);
    try {
      await services.setContaTeste(conta.id, !conta.teste);
      addAlert(conta.teste ? "Conta voltou a contar no total e nas estatísticas." : "Conta marcada como teste: fora do total e das estatísticas.");
    } catch (e) {
      console.error("Erro ao marcar a conta de teste:", e);
      addAlert("Não foi possível mudar. Confira a internet, a permissão Dar desconto e cortesia e se ainda é o mesmo dia de trabalho do fechamento.");
    } finally {
      setBusy(false);
    }
  };
  const sector = findSector(sectors, billSector) ?? sectors[0] ?? "Bar";
  const reprint = async () => {
    setBusy(true);
    try {
      const rows = billPrintRows(conta, { serviceOn: conta.options.service, shares: conta.split.shares.length ? conta.split.shares : undefined, payments: conta.payments });
      await services.printConta({ sector, numbers: conta.numbers, tables: conta.tables, rows, contaId: conta.id });
      addAlert(`Conta reenviada para a impressora (${sector}).`);
    } catch (e) {
      console.error("Erro ao reimprimir a conta:", e);
      addAlert("Não foi possível reimprimir.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 border-t border-primary-gold/10 px-3.5 pb-3.5 pt-3 text-sm">
      <ul className="flex flex-col gap-1">
        {conta.rows.map((r) => (
          <li key={r.key} className="flex justify-between gap-3">
            <span className={`min-w-0 ${r.adjust === "cancelar" ? "text-primary-gold/60 line-through" : "text-primary-gold/85"}`}>
              {r.qty}x {r.label}
              {r.detail && <span className="text-primary-gold/60"> · {r.detail}</span>}
              {r.adjust && (
                <span className="text-sky-200/80">
                  {" "}
                  · {ADJUST[r.adjust]}
                  {r.adjust === "percentual" ? ` ${pct(r.adjustAmount)}` : ""}
                  {r.reason ? `: ${r.reason}` : ""}
                </span>
              )}
              {r.auto === "consumo" && <span className="text-emerald-300/80"> · desconto por consumo</span>}
              {r.auto === "aniversariante" && <span className="text-emerald-300/80"> · aniversariante</span>}
              {r.type === "combo" && <span className="text-emerald-300/80"> · combo automático</span>}
              {r.share && <span className="text-sky-200/80"> · {r.share.note}</span>}
            </span>
            <span className="shrink-0 tabular-nums text-primary-gold/70">{formatBRL(r.netCents)}</span>
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-0.5 border-t border-primary-gold/10 pt-2 text-primary-gold/70">
        <span className="flex justify-between">
          Subtotal <span className="tabular-nums">{formatBRL(conta.subtotalCents)}</span>
        </span>
        {conta.contaAdjustments.map((c, i) => (
          <span key={i} className="flex justify-between text-sky-200/85">
            Desconto na conta{c.reason ? `: ${c.reason}` : ""} <span className="tabular-nums">−{formatBRL(c.cents)}</span>
          </span>
        ))}
        <span className="flex justify-between">
          Serviço {conta.options.service ? pct(conta.serviceBps) : "(retirado)"} <span className="tabular-nums">{formatBRL(conta.serviceCents)}</span>
        </span>
        <span className="flex justify-between font-semibold text-primary-gold">
          Total <span className="tabular-nums">{formatBRL(conta.totalCents)}</span>
        </span>
      </div>
      <ul className="flex flex-col gap-0.5 border-t border-primary-gold/10 pt-2 text-primary-gold/75">
        {conta.payments.length ? (
          conta.payments.map((p) => (
            <li key={p.id} className="flex justify-between gap-3">
              <span>
                {p.methodName}
                {p.person && <span className="text-primary-gold/60"> · {p.person}</span>}
                {changeCents(p) > 0 && <span className="text-primary-gold/60"> · troco {formatBRL(changeCents(p))}</span>}
              </span>
              <span className="tabular-nums">{formatBRL(p.amountCents)}</span>
            </li>
          ))
        ) : (
          <li className="text-primary-gold/65">Sem pagamento (conta zerada).</li>
        )}
      </ul>
      {!conta.canceled && <CpfNota conta={conta} services={services} />}
      {conta.adjustments.length > 0 && (
        <p className="text-[11px] text-primary-gold/60">Ajustes por: {[...new Set(conta.adjustments.map((a) => a.byName).filter(Boolean))].join(", ") || "—"}</p>
      )}
      {conta.canceled && (
        <p className="rounded-lg border border-invalid-color/35 bg-invalid-color/[0.06] px-3 py-2 text-xs text-primary-gold/80">
          <strong className="text-invalid-color">Comanda cancelada</strong> por {conta.closedByName || "—"} em {when(conta.closedAt)}. Motivo: {conta.canceled.reason || "—"}.
        </p>
      )}
      {conta.reopenedAt !== null && (
        <p className="rounded-lg border border-orange-300/30 px-3 py-2 text-xs text-orange-200">
          Reaberta por {conta.reopenedByName || "—"} em {when(conta.reopenedAt)}. Não soma no total do dia; ao fechar de novo, entra outra conta.
        </p>
      )}
      {conta.teste && (
        <p className="flex items-start gap-2 rounded-lg border border-violet-300/40 bg-violet-300/[0.08] px-3 py-2 text-xs text-violet-100/90"><LuFlaskConical size={13} className="mt-0.5 shrink-0" aria-hidden /> Comanda de teste: fora do total do dia e das estatísticas{conta.testeByName ? `. Marcada por ${conta.testeByName} em ${when(conta.testeAt)}` : ""}. Excluir apaga só esta (fica um registro com o número e o valor); Comandas de teste, no fim da lista, apaga todas de uma vez.</p>
      )}
      {conta.comandaWorkday && (
        <p className="text-[11px] text-orange-200/85">
          Comanda de {dayLabel(conta.comandaWorkday)}, paga em {dayLabel(conta.workday)}: entra no Caixa de {dayLabel(conta.workday)}.
        </p>
      )}
      {!conta.teste && conta.testeByName && (
        <p className="text-[11px] text-primary-gold/60">
          Foi marcada como teste e voltou a contar: {conta.testeByName} em {when(conta.testeAt)}.
        </p>
      )}
      {conta.catedral && (
        <p className={`text-[11px] ${catedralStatus(conta)?.state === "corrigir" ? "text-orange-200" : "text-emerald-200/80"}`}>
          Lançada no Catedral: {conta.catedral.byName || "—"} em {when(conta.catedral.at)}, {conta.catedral.cpf ? `com CPF ${formatCpf(conta.catedral.cpf)}` : "sem CPF"}.
          {(() => {
            const s = catedralStatus(conta);
            return s?.state === "corrigir" ? ` ${s.problem} (resolver no Resumo do dia)` : "";
          })()}
        </p>
      )}
      {confirming && (
        <div role="alertdialog" aria-label="Reabrir a conta" className="flex flex-col gap-2 rounded-xl border border-orange-300/35 bg-orange-300/[0.05] p-3">
          <p className="text-xs text-orange-100/90">
            {conta.numbers.length === 1 ? `A comanda ${nums} volta` : `As comandas ${nums} voltam`} para Ao vivo com os pedidos de antes. Esta conta fica marcada como reaberta e sai do total do dia. Fechar de novo cria outra conta.
          </p>
          {conta.catedral && (
            <p className="text-xs font-semibold text-orange-100">Já foi lançada no Catedral ({conta.catedral.byName || "—"}): a nota de lá vai precisar ser cancelada.</p>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setConfirming(false)} className="h-9 cursor-pointer rounded-lg px-3 text-xs text-primary-gold/70 hover:text-primary-gold">
              Cancelar
            </button>
            <button
              type="button"
              autoFocus
              disabled={busy}
              onClick={() => void reopen()}
              className="h-9 cursor-pointer rounded-lg bg-orange-200 px-3 text-xs font-bold text-primary-black hover:brightness-105 disabled:opacity-50"
            >
              {busy ? "Reabrindo…" : "Reabrir a conta"}
            </button>
          </div>
        </div>
      )}
      {confirmDel && (
        <div role="alertdialog" aria-label="Excluir a conta de teste" className="flex flex-col gap-2 rounded-xl border border-invalid-color/40 bg-invalid-color/[0.06] p-3">
          <p className="text-xs text-primary-gold/85">
            Excluir de vez a conta de teste {conta.numbers.join(" + ")}? {conta.reopenedAt === null ? "Somem a conta, as comandas e os envios." : "Some só a conta (as comandas já foram reabertas)."} Não dá para desfazer.
          </p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setConfirmDel(false)} className="h-9 cursor-pointer rounded-lg px-3 text-xs text-primary-gold/70 hover:text-primary-gold">
              Cancelar
            </button>
            <button
              type="button"
              autoFocus
              disabled={busy}
              onClick={() => void removeTest()}
              className="flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-invalid-color px-3 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50"
            >
              <LuTrash2 size={13} aria-hidden /> {busy ? "Excluindo…" : "Excluir de vez"}
            </button>
          </div>
        </div>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        {canReopen && !confirming && !confirmDel && (
          <button
            type="button"
            disabled={busy}
            aria-disabled={!!testeBlock}
            title={testeBlock ?? undefined}
            onClick={() => void toggleTeste()}
            className="mr-auto flex h-9 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-xs text-primary-gold/65 transition-colors hover:text-primary-gold disabled:opacity-40 aria-disabled:cursor-not-allowed aria-disabled:opacity-45"
          >
            <LuFlaskConical size={13} /> {conta.teste ? "Não é teste" : "Marcar como teste"}
          </button>
        )}
        {canReopen && conta.teste && !confirming && !confirmDel && (
          <button
            type="button"
            disabled={busy}
            onClick={() => setConfirmDel(true)}
            className="flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-invalid-color/40 px-3 text-xs font-semibold text-invalid-color/90 transition-colors hover:border-invalid-color hover:text-invalid-color disabled:opacity-40"
          >
            <LuTrash2 size={13} aria-hidden /> Excluir
          </button>
        )}
        {canReopen && !reopenBlock && !confirming && !confirmDel && (
          <button
            type="button"
            disabled={busy}
            onClick={() => setConfirming(true)}
            className="flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-orange-300/35 px-3 text-xs font-semibold text-orange-200/90 transition-colors hover:border-orange-200 disabled:opacity-40"
          >
            <LuRotateCcw size={13} /> Reabrir
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={reprint}
          className="flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-primary-gold/30 px-3 text-xs font-semibold text-primary-gold/85 transition-colors hover:border-primary-gold disabled:opacity-40"
        >
          <LuPrinter size={13} /> Reimprimir
        </button>
      </div>
    </div>
  );
}

export default function ContasTab({
  services,
  sectors,
  billSector,
  active = true,
  canReopen = false,
  focus = null,
}: {
  /** Abrir já no dia e na conta (link de outra tela). */
  focus?: { day: string; contaId: string } | null;
  services: ContasServices;
  sectors: string[];
  billSector: string;
  active?: boolean;
  /** Gerente (Dar desconto e cortesia): reabre conta fechada por engano. */
  canReopen?: boolean;
}) {
  const { addAlert } = useAlert();
  const [contas, setContas] = useState<Conta[] | null>(null);
  const [search, setSearch] = useState("");
  /** Resultado de "todos os dias" para a comanda (null = olhando o dia). */
  const [everywhere, setEverywhere] = useState<{ number: number; list: Conta[] } | null>(null);
  const [searching, setSearching] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const searchKey = useShortcutLabel("contas.busca");
  useShortcut("contas.busca", () => searchRef.current?.focus(), active);
  const [failed, setFailed] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [showTests, setShowTests] = useState(false);
  const [showListing, setShowListing] = useState(false);
  const today = businessDate(new Date(), useWorkdayTurnHour());
  const [day, setDay] = useState(focus && focus.day <= today ? focus.day : today);
  // Conta para abrir assim que a lista do dia chegar (uma vez)
  const pendingFocus = useRef(focus?.contaId ?? null);
  const isToday = day === today;

  useEffect(() => {
    setContas(null);
    setOpenId(null);
    return services.subscribeContasOfDay(
      day,
      (list) => {
        setContas(list);
        setFailed(false);
        const want = pendingFocus.current;
        if (want && list.some((c) => c.id === want)) {
          pendingFocus.current = null;
          setOpenId(want);
          requestAnimationFrame(() => document.getElementById(`conta-${want}`)?.scrollIntoView({ block: "center", behavior: "smooth" }));
        }
      },
      (e) => {
        console.error("Erro ao ler as contas:", e);
        setFailed(true);
      },
    );
  }, [services, day]);

  const total = useMemo(() => dayTotalCents(contas ?? []), [contas]);
  const shown = useMemo(() => (everywhere ? everywhere.list : filterContas(contas ?? [], search)), [contas, search, everywhere]);
  const number = /^\d{1,6}$/.test(search.trim()) ? Number(search.trim()) : null;
  const searchAllDays = async () => {
    if (number === null) return;
    setSearching(true);
    try {
      setEverywhere({ number, list: await services.findContasByNumber(number) });
      setOpenId(null);
    } catch (e) {
      console.error("Erro ao procurar a comanda:", e);
      addAlert("Não foi possível procurar. Confira a internet.");
    } finally {
      setSearching(false);
    }
  };
  const go = (delta: number) => setDay((d) => (shiftDay(d, delta) > today ? today : shiftDay(d, delta)));
  const dayKeys = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).tagName === "INPUT") return;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      go(-1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      go(1);
    }
  };
  const arrow = "flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-primary-gold/25 text-primary-gold/80 transition-colors hover:border-primary-gold disabled:cursor-default disabled:opacity-30";

  return (
    <div className="flex flex-col gap-3">
      <div role="group" aria-label="Dia das contas" onKeyDown={dayKeys} className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => go(-1)} aria-label="Dia anterior" title="Dia anterior (←)" className={arrow}>
          <LuChevronLeft size={16} />
        </button>
        <input
          type="date"
          value={day}
          max={today}
          aria-label="Escolher o dia"
          onChange={(e) => e.target.value && setDay(e.target.value > today ? today : e.target.value)}
          className="h-9 rounded-lg border border-primary-gold/25 bg-secondary-black px-2 text-sm text-primary-gold [color-scheme:dark]"
        />
        <button type="button" onClick={() => go(1)} disabled={isToday} aria-label="Dia seguinte" title="Dia seguinte (→)" className={arrow}>
          <LuChevronRight size={16} />
        </button>
        {!isToday && (
          <button type="button" onClick={() => setDay(today)} className="h-9 cursor-pointer rounded-lg border border-primary-gold/25 px-3 text-xs font-semibold text-primary-gold/85 transition-colors hover:border-primary-gold">
            Voltar para hoje
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-lg border border-primary-gold/25 bg-secondary-black px-3 focus-within:border-primary-gold sm:max-w-sm">
          <LuSearch size={15} className="shrink-0 text-primary-gold/65" />
          <input
            ref={searchRef}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value.slice(0, 40));
              setEverywhere(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape" && search) {
                e.preventDefault();
                e.stopPropagation();
                setSearch("");
                setEverywhere(null);
              } else if (e.key === "Enter" && number !== null && !filterContas(contas ?? [], search).length) {
                e.preventDefault();
                void searchAllDays();
              }
            }}
            inputMode="search"
            placeholder="Comanda, m4 (mesa) ou nome"
            aria-label="Procurar conta"
            className="min-w-0 flex-1 bg-transparent text-base text-primary-gold outline-none placeholder:text-primary-gold/45 sm:text-sm"
          />
          {search ? (
            <button
              type="button"
              aria-label="Limpar a busca"
              onClick={() => {
                setSearch("");
                setEverywhere(null);
              }}
              className="cursor-pointer text-primary-gold/65 hover:text-primary-gold"
            >
              <LuX size={14} />
            </button>
          ) : (
            <kbd className="hidden rounded border border-primary-gold/20 px-1 text-[10px] text-primary-gold/60 lg:inline">{searchKey}</kbd>
          )}
        </label>
        {number !== null && !everywhere && (
          <button
            type="button"
            disabled={searching}
            onClick={() => void searchAllDays()}
            className="h-10 cursor-pointer rounded-lg border border-primary-gold/25 px-3 text-xs font-semibold text-primary-gold/85 transition-colors hover:border-primary-gold disabled:opacity-50"
          >
            {searching ? "Procurando…" : `Comanda ${number} em todos os dias`}
          </button>
        )}
      </div>
      {everywhere && (
        <p className="text-xs text-primary-gold/60">
          Comanda {everywhere.number} em todos os dias: {everywhere.list.length ? `${everywhere.list.length} ${everywhere.list.length === 1 ? "conta" : "contas"} (as mais novas primeiro)` : "nenhuma conta."}
        </p>
      )}
      <span className="flex items-center gap-2 text-sm text-primary-gold/80">
        <LuReceiptText size={15} className="text-primary-gold/60" />
        {contas === null ? (
          "Carregando…"
        ) : (
          <>
            {isToday ? "Hoje" : dayLabel(day).replace(/^./, (ch) => ch.toUpperCase())}: <strong className="text-primary-gold">{contas.length}</strong> {contas.length === 1 ? "conta" : "contas"} ·{" "}
            <strong className="text-primary-gold tabular-nums">{formatBRL(total)}</strong>
          </>
        )}
        {contas !== null && contas.length > 0 && (
          <button
            type="button"
            onClick={() => setShowListing(true)}
            className="ml-auto flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-primary-gold/30 px-3 text-xs font-semibold text-primary-gold/90 transition-colors hover:border-primary-gold"
          >
            <LuClipboardList size={14} /> Resumo do dia
          </button>
        )}
      </span>
      {showListing && contas !== null && (
        <DayListingModal
          contas={contas}
          dayName={isToday ? "Hoje" : dayLabel(day).replace(/^./, (ch) => ch.toUpperCase())}
          onClose={() => setShowListing(false)}
          onMark={(c, on) => services.setContaCatedral(c.id, on, c.cpf)}
        />
      )}
      {contas !== null && contas.length > 0 && !everywhere && !search.trim() && <DaySummaryPanel contas={contas} isToday={isToday} />}
      {failed && (
        <p className="rounded-xl border border-orange-300/30 px-3 py-2 text-xs text-orange-200">Não foi possível ler as contas. Confira a internet e se as regras do banco foram publicadas.</p>
      )}
      {contas === null && !failed && <LoadingSkeleton label="Carregando as contas…" />}
      {contas !== null && !!contas.length && !everywhere && !shown.length && (
        <p className="rounded-xl border border-dashed border-primary-gold/20 px-4 py-6 text-center text-sm text-primary-gold/65">Nenhuma conta neste dia com &ldquo;{search.trim()}&rdquo;.</p>
      )}
      {contas !== null && !contas.length && !everywhere && (
        <div className="rounded-xl border border-dashed border-primary-gold/20 px-4 py-8 text-center text-sm text-primary-gold/65">{isToday ? "Nenhuma conta fechada hoje ainda. As contas aparecem aqui ao fechar pela aba Ao vivo." : "Nenhuma conta fechada neste dia."}</div>
      )}
      <ul className="flex flex-col gap-2">
        {shown.map((c) => {
          const expanded = openId === c.id;
          return (
            <li
              key={c.id}
              id={`conta-${c.id}`}
              className={`relative overflow-hidden rounded-xl border ${
                // Teste: listras e borda tracejada roxas (cor só de teste), para não passar por venda de verdade
                c.teste
                  ? `border-dashed bg-[repeating-linear-gradient(135deg,rgba(196,181,253,0.07)_0_10px,transparent_10px_20px)] ${expanded ? "border-violet-300/70" : "border-violet-300/45"}`
                  : expanded ? "border-primary-gold/35 bg-secondary-black/60" : "border-primary-gold/12 bg-secondary-black/40"
              }`}
            >
              {c.teste && <span aria-hidden className="absolute inset-y-0 left-0 w-1 bg-violet-300/70" />}
              <button
                type="button"
                aria-expanded={expanded}
                onClick={() => setOpenId(expanded ? null : c.id)}
                className="flex w-full cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 px-3.5 py-3 text-left transition-colors hover:bg-primary-gold/[0.04] sm:flex-nowrap"
              >
                <span className="flex min-w-0 flex-1 flex-col leading-tight">
                  <span className="flex flex-wrap items-center gap-x-2 font-mono text-base font-bold text-primary-gold">
                    {c.numbers.join(" + ")}
                    {c.canceled && <span className="font-sans text-[9px] font-bold uppercase tracking-widest text-invalid-color">cancelada</span>}
                    {c.reopenedAt !== null && <span className="font-sans text-[9px] font-bold uppercase tracking-widest text-orange-200/90">reaberta</span>}
                    <CatedralTag conta={c} />
                    {c.teste && (
                      <span className="flex items-center gap-1 rounded-full border border-violet-300/50 bg-violet-300/15 px-2 py-0.5 font-sans text-[10px] font-bold uppercase tracking-wider text-violet-100">
                        <LuFlaskConical size={11} aria-hidden /> teste
                      </span>
                    )}
                  </span>
                  <span className="truncate text-[11px] text-primary-gold/65">
                    {when(c.closedAt)} · mesa {c.tables.join(", ")} · {c.closedByName || "—"} · {c.canceled ? c.canceled.reason || "cancelada" : [...new Set(c.payments.map((p) => p.methodName))].join(", ") || "sem pagamento"}
                  </span>
                </span>
                <span className="flex flex-col items-end leading-tight">
                  <span className={`text-base font-bold tabular-nums ${c.reopenedAt !== null ? "text-primary-gold/60 line-through" : c.teste ? "text-primary-gold/60" : "text-primary-gold"}`}>{formatBRL(c.totalCents)}</span>
                  {c.teste && <span className="text-[10px] font-semibold text-violet-200/90">fora do total</span>}
                  {c.savingsCents > 0 && <span className="text-[10px] text-emerald-300/80 tabular-nums">−{formatBRL(c.savingsCents)} em descontos</span>}
                </span>
                <LuChevronDown size={15} className={`shrink-0 text-primary-gold/60 transition-transform ${expanded ? "rotate-180" : ""}`} />
              </button>
              {expanded && <ContaDetail conta={c} sectors={sectors} billSector={billSector} services={services} canReopen={canReopen} />}
            </li>
          );
        })}
      </ul>
      {canReopen &&
        (showTests ? (
          <TestContasPanel services={services} onClose={() => setShowTests(false)} />
        ) : (
          <button
            type="button"
            onClick={() => setShowTests(true)}
            className="flex h-9 cursor-pointer items-center gap-1.5 self-start rounded-lg px-2 text-xs text-primary-gold/60 transition-colors hover:text-primary-gold"
          >
            <LuFlaskConical size={13} /> Comandas de teste
          </button>
        ))}
    </div>
  );
}
