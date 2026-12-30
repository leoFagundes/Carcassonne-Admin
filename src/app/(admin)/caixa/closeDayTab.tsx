"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { LuCalendarPlus, LuCheck, LuChevronLeft, LuChevronRight, LuLock, LuMoon, LuPencilLine, LuRefreshCw, LuSave, LuRotateCcw, LuUsers } from "react-icons/lu";
import { useSiteConfig } from "@/contexts/siteConfigProvider";
import { useAlert } from "@/contexts/alertProvider";
import { usePermissions } from "@/permissions/PermissionsProvider";
import CashRepository from "@/services/repositories/CashRepository";
import { amountToInput, formatPercent, parseAmountExpr } from "@/caixa/amounts";
import { dayTotals, dayTurn, splitByShares, staffForDate } from "@/caixa/calc";
import { businessDate, monthDates, monthLabel, monthOf, shiftMonth, WEEKDAY_LONG, WEEKDAY_SHORT } from "@/caixa/dates";
import { cashPrefill, clearPrefill, listingLate, readPrefill, splitProgress, type CashPrefill, type LateConta } from "@/pedidos/cashPrefill";
import { CASH_KINDS, type CashDay, type CashMethodSnap, type CashSettings, type CashStaffCharge, type CashStaffSnap } from "@/caixa/types";
import { weekdayOf } from "@/rental/dates";
import { Btn } from "../mapa/ui";
import CashResetDialog from "./cashReset";
import { CASH_TIPS } from "./cashTips";
import QuickLaunch from "./quickLaunch";
import StaffChargesSection from "./staffChargesSection";
import { canCloseDay, staffChargesTotal } from "@/caixa/staffCharges";
import type { CashDayDraft } from "@/caixa/dayDraft";
import { dropDayDraft, loadDayDraft, saveDayDraft, useDraftDates } from "./dayDraftStore";
import { missingCloseDays, pubCalendar, pubDayStatus, type PubCalendar, type PubDayStatus } from "@/caixa/pubDays";
import {
  brl,
  dayLabel,
  InfoTip,
  Notice,
  stampLabel,
  useCashMonth,
  useCashSettings,
  useMonthAttendance,
  useMonthDays,
  useMonthReservedPeople,
  usePedidosDay,
} from "./cashShared";

const fieldCls =
  "w-full min-w-0 rounded-lg border bg-primary-black/70 px-2.5 py-2 text-sm tabular-nums text-primary-gold outline-none transition-colors placeholder:text-primary-gold/25 focus:border-primary-gold/60 disabled:opacity-60";

/** Enter vai para o próximo campo do formulário (como na planilha). */
function nextOnEnter(e: KeyboardEvent<HTMLInputElement>) {
  if (e.key !== "Enter") return;
  e.preventDefault();
  const all = [...document.querySelectorAll<HTMLInputElement>("[data-cash-field]")].filter((el) => !el.disabled);
  const i = all.indexOf(e.currentTarget);
  all[i + 1]?.focus();
  all[i + 1]?.select();
}

const LATE_WHAT: Record<LateConta["what"], string> = { fechada: "fechada", reaberta: "reaberta", teste: "marcada como teste", "nao-teste": "voltou a contar (não é teste)" };
const hourLabel = (ms: number) => new Date(ms).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });

/** Aviso dos valores de Pedidos: trazidos para o dia novo, ou conferidos com o dia já salvo. */
function PedidosNotice({
  prefill,
  existing,
  readOnly,
  onUse,
  onDismiss,
  late = [],
}: {
  prefill: CashPrefill;
  existing: CashDay | null;
  readOnly: boolean;
  onUse: () => void;
  onDismiss: () => void;
  /** O que mudou em Pedidos depois de o dia ser salvo no Caixa. */
  late?: LateConta[];
}) {
  const [used, setUsed] = useState(false);
  // Total das contas (inclui forma que o Caixa não tem, que vai à mão)
  const pedidosTotal = prefill.totalCents;
  // Consumo da equipe (Descontar do repique) está no total de Pedidos, mas não nas formas do Caixa
  const caixaTotal = existing ? Object.values(existing.amounts).reduce((s, c) => s + c, 0) + staffChargesTotal(existing.staffCharges) : 0;
  const same = !!existing && caixaTotal === pedidosTotal && existing.repique === prefill.repique && existing.customers === prefill.customers && !prefill.unmatched.length;
  const link = "cursor-pointer font-semibold underline underline-offset-2";
  const extra = (
    <>
      {prefill.unmatched.length > 0 && (
        <span className="mt-1 block">
          Formas que o Caixa não tem: {prefill.unmatched.map((u) => `${u.name} ${brl(u.cents)}`).join(", ")}. Lance à mão na forma certa.
        </span>
      )}
      {prefill.staffCharges.length > 0 && (
        <span className="mt-1 block">
          Consumo da equipe (Descontar do repique): {prefill.staffCharges.map((c) => `${c.name} ${brl(c.cents)}`).join(", ")}. Vai para o consumo da equipe, fora do total do dia.
        </span>
      )}
      {prefill.openComandas > 0 && (
        <span className="mt-1 block">
          {prefill.openComandas === 1 ? "Ainda há 1 comanda aberta deste dia em Pedidos: o que ela vai pagar não está aqui." : `Ainda há ${prefill.openComandas} comandas abertas deste dia em Pedidos: o que elas vão pagar não está aqui.`}
        </span>
      )}
      {existing && late.length > 0 && (
        <span className="mt-1 block">
          Depois de salvo no Caixa{existing.updatedAt ? ` (${stampLabel(existing.updatedAt)})` : ""}:{" "}
          {late
            .slice(0, 8)
            .map((l) => `${l.numbers.join(" + ")} ${LATE_WHAT[l.what]} às ${hourLabel(l.at)} (${brl(l.totalCents)})`)
            .join("; ")}
          {late.length > 8 ? `; e mais ${late.length - 8}` : ""}.
        </span>
      )}
    </>
  );
  if (!existing)
    return (
      <Notice tone={prefill.unmatched.length || prefill.openComandas ? "warn" : "info"}>
        <strong>Preenchido com os valores de Pedidos</strong> ({prefill.contas} {prefill.contas === 1 ? "conta" : "contas"}, {brl(prefill.totalCents)}): cada forma de pagamento, repique = serviço das contas, clientes = comandas.{prefill.toSplit.length > 0 && " O que foi lançado só pelo tipo fica em Separar por forma."} Confira e toque em Salvar.
        {extra}
        {!readOnly && (
          <button type="button" onClick={onDismiss} className={`${link} mt-1 block`}>
            Descartar e lançar à mão
          </button>
        )}
      </Notice>
    );
  if (same)
    return (
      <Notice>
        Os valores deste dia batem com os de Pedidos ({brl(pedidosTotal)}, repique {brl(prefill.repique)}, {prefill.customers} clientes).{" "}
        <button type="button" onClick={onDismiss} className={link}>
          Ok
        </button>
      </Notice>
    );
  return (
    <Notice tone="warn">
      {used ? (
        <>Valores de Pedidos colocados no formulário. Confira e toque em Salvar para trocar o fechamento.</>
      ) : (
        <>
          Este dia já foi fechado no Caixa com <strong>{brl(caixaTotal)}</strong> (repique {brl(existing.repique)}, {existing.customers} clientes). Pedidos tem <strong>{brl(pedidosTotal)}</strong> (repique {brl(prefill.repique)},{" "}
          {prefill.customers} clientes).
        </>
      )}
      {extra}
      {!readOnly && !used && (
        <span className="mt-1.5 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => {
              onUse();
              setUsed(true);
            }}
            className={link}
          >
            Trocar pelos valores de Pedidos
          </button>
          <button type="button" onClick={onDismiss} className={link}>
            Manter o do Caixa
          </button>
        </span>
      )}
    </Notice>
  );
}

export default function CloseDayTab({ date: asked, onDate }: { date: string | null; onDate: (date: string) => void }) {
  const { can } = usePermissions();
  const settings = useCashSettings();
  const today = businessDate(new Date(), settings.data.dayTurnHour);
  const date = asked && asked <= today ? asked : today;
  const ym = monthOf(date);
  const days = useMonthDays(ym);
  const month = useCashMonth(ym);
  const attendance = useMonthAttendance(ym);
  const reserved = useMonthReservedPeople(ym);
  const existing = days.data.find((d) => d.date === date) ?? null;
  const locked = month.data.locked === true;
  const canWrite = can("caixa.lancar");
  // Contas de Pedidos deste dia, ao vivo (trazer os valores e conferir o que foi salvo)
  const canPedidos = can("pedidos.fechar") || can("caixa.lancar");
  const pedidosDay = usePedidosDay(date, canPedidos);
  const loading = settings.loading || days.loading || month.loading || attendance.loading || reserved.loading || pedidosDay.loading;
  // Dias fechados e abertos extras (Configurações → Geral)
  const configs = useSiteConfig();
  const pub = useMemo(() => pubCalendar(configs?.blockedDates, configs?.openDates), [configs?.blockedDates, configs?.openDates]);
  // Valores de Pedidos deste dia, calculados agora das contas
  const live = useMemo(
    () =>
      pedidosDay.data
        ? cashPrefill(
            date,
            pedidosDay.data.contas,
            settings.data.methods.filter((m) => m.active).sort((a, b) => a.order - b.order),
            pedidosDay.data.open,
          )
        : null,
    [pedidosDay.data, date, settings.data.methods],
  );
  // Veio do Levar para o Caixa (Fechamento da noite) ou tocou em Trazer de Pedidos: preenche
  // o dia novo com os valores de agora (a cópia guardada só vale sem acesso às contas)
  const [stored, setStored] = useState<CashPrefill | null>(null);
  useEffect(() => setStored(readPrefill(date)), [date]);
  const [pulled, setPulled] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const prefill = stored ? (live ?? stored) : pulled === date ? live : null;
  // Dia já salvo: confere com Pedidos (sempre à vista, até tocar em Manter o do Caixa)
  const compare = !prefill && existing && live && live.contas > 0 && dismissed !== `${date}:${existing.updatedAt ?? ""}` ? live : null;
  // Contas que fecharam (ou foram reabertas) depois de o dia ser salvo no Caixa
  const late = useMemo(() => {
    const at = existing?.updatedAt;
    if (!at || !pedidosDay.data) return [];
    return listingLate(pedidosDay.data.contas, at);
  }, [existing?.updatedAt, pedidosDay.data]);
  const prefillDone = () => {
    clearPrefill();
    setStored(null);
    setPulled(null);
    if (existing) setDismissed(`${date}:${existing.updatedAt ?? ""}`);
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[300px_minmax(0,1fr)] lg:items-start">
      <MonthCalendar ym={ym} date={date} today={today} days={days.data} attendance={attendance.data} settings={settings.data} pub={pub} onDate={onDate} />
      <div className="flex min-w-0 flex-col gap-4">
        {settings.error || days.error ? (
          <Notice tone="error">Não foi possível carregar o caixa.</Notice>
        ) : loading ? (
          <p className="py-10 text-center text-sm text-primary-gold/50">Carregando…</p>
        ) : (
          <DayForm
            // Recomeça ao trocar de dia ou quando o dia salvo muda no banco
            key={`${date}:${existing ? (existing.updatedAt ?? "salvando") : "novo"}:${prefill && !existing ? "pedidos" : ""}`}
            date={date}
            existing={existing}
            attendance={attendance.data.get(date) ?? null}
            reserved={reserved.data.get(date) ?? 0}
            settings={settings.data}
            locked={locked}
            canWrite={canWrite}
            prefill={prefill ?? compare}
            onPrefillDone={prefillDone}
            offer={!existing && !prefill && live && live.contas > 0 ? live : null}
            onPull={() => setPulled(date)}
            late={compare ? late : []}
            pedidosBlocked={!canPedidos}
            pubDay={pubDayStatus(pub, date)}
          />
        )}
      </div>
    </div>
  );
}

/** Calendário do mês: ✓ nos dias fechados, laranja nos dias de escala sem fechamento. */
function MonthCalendar({
  ym,
  date,
  today,
  days,
  attendance,
  settings,
  pub,
  onDate,
}: {
  ym: string;
  date: string;
  today: string;
  days: CashDay[];
  /** Clientes já salvos por dia (de um fechamento ou salvos sozinhos). */
  attendance: Map<string, number>;
  settings: CashSettings;
  pub: PubCalendar;
  onDate: (d: string) => void;
}) {
  const closed = new Set(days.map((d) => d.date));
  const drafts = useDraftDates();
  const draftsInMonth = monthDates(ym).filter((d) => drafts.has(d)).length;
  // Dias da semana em que alguém da equipe trabalha (ex.: quarta a domingo)
  const workWeekdays = new Set(settings.staff.filter((s) => s.active).flatMap((s) => s.weekdays));
  const dates = monthDates(ym);
  const start = settings.weekStartsOn;
  const lead = (weekdayOf(dates[0]) - start + 7) % 7;
  const header = Array.from({ length: 7 }, (_, i) => WEEKDAY_SHORT[(start + i) % 7]);
  // Dia fechado (Configurações → Geral) não falta; dia aberto extra falta mesmo fora da escala
  const missing = missingCloseDays({ dates, today, done: closed, workWeekdays, cal: pub });
  const pubClosedInMonth = dates.filter((d) => pub.closed.has(d) && !closed.has(d)).length;
  const pubExtraInMonth = dates.filter((d) => pub.extra.has(d)).length;
  // Só os clientes salvos: o dia ainda sem os valores
  const peopleOnly = dates.filter((d) => !closed.has(d) && (attendance.get(d) ?? 0) > 0);
  const goMonth = (delta: number) => {
    const next = shiftMonth(ym, delta);
    const last = monthDates(next).at(-1)!;
    onDate(last < today ? last : today);
  };
  const arrow =
    "flex h-7 w-7 items-center justify-center rounded-lg border border-primary-gold/20 text-primary-gold/60 hover:border-primary-gold/50 hover:text-primary-gold disabled:pointer-events-none disabled:opacity-30 cursor-pointer";
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-primary-gold/15 bg-secondary-black/50 p-3.5">
      <div className="flex items-center justify-between gap-2">
        <button type="button" className={arrow} onClick={() => goMonth(-1)} aria-label="Mês anterior">
          <LuChevronLeft size={14} />
        </button>
        <span className="text-sm font-semibold text-primary-gold first-letter:uppercase">
          {monthLabel(ym)}
        </span>
        <button type="button" className={arrow} onClick={() => goMonth(1)} disabled={ym >= monthOf(today)} aria-label="Próximo mês">
          <LuChevronRight size={14} />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {header.map((h) => (
          <span key={h} className="pb-1 text-[10px] font-semibold uppercase tracking-wider text-primary-gold/40">
            {h}
          </span>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <span key={`v${i}`} />
        ))}
        {dates.map((d) => {
          const future = d > today;
          const isClosed = closed.has(d);
          const isMissing = missing.includes(d);
          const onlyPeople = peopleOnly.includes(d);
          const selected = d === date;
          const pubDay = pubDayStatus(pub, d);
          const isDraft = drafts.has(d);
          const pubNote = pubDay ? ` (${pubDay.kind === "closed" ? "pub fechado" : "aberto fora da escala"}${pubDay.reason ? `: ${pubDay.reason}` : ""})` : "";
          const pubClosed = pubDay?.kind === "closed" && !isClosed;
          return (
            <button
              key={d}
              type="button"
              disabled={future}
              onClick={() => onDate(d)}
              aria-label={`${dayLabel(d)}${isClosed ? " (fechado)" : onlyPeople ? " (só os clientes)" : isMissing ? " (sem fechamento)" : ""}${isDraft ? " (rascunho)" : ""}${pubNote}`}
              title={pubNote ? pubNote.slice(2, -1) : undefined}
              aria-pressed={selected}
              className={`relative flex h-9 flex-col items-center justify-center rounded-lg border text-xs tabular-nums transition-colors cursor-pointer disabled:cursor-default disabled:opacity-25 ${
                selected
                  ? "border-primary-gold bg-primary-gold text-primary-black font-bold"
                  : isClosed
                    ? "border-primary-gold/30 bg-primary-gold/[0.08] text-primary-gold"
                    : isMissing
                      ? "border-[#ff9a3c]/45 text-[#ffbd80] hover:border-[#ff9a3c]"
                      : pubClosed
                        ? "border-transparent text-primary-gold/25 line-through hover:border-primary-gold/30"
                        : "border-transparent text-primary-gold/55 hover:border-primary-gold/30"
              }`}
            >
              {Number(d.slice(8))}
              {isClosed && (
                <LuCheck size={9} className={`absolute right-0.5 top-0.5 ${selected ? "text-primary-black" : "text-[#7bd88f]"}`} />
              )}
              {onlyPeople && (
                <LuUsers size={9} aria-hidden className={`absolute right-0.5 top-0.5 ${selected ? "text-primary-black" : "text-primary-gold/80"}`} />
              )}
              {isDraft && (
                <LuPencilLine size={8} aria-hidden className={`absolute bottom-0.5 right-0.5 ${selected ? "text-primary-black" : "text-[#ffd36b]"}`} />
              )}
              {pubClosed && (
                <LuMoon size={8} aria-hidden className={`absolute left-0.5 top-0.5 ${selected ? "text-primary-black" : "text-primary-gold/40"}`} />
              )}
              {pubDay?.kind === "extra" && (
                <LuCalendarPlus size={8} aria-hidden className={`absolute left-0.5 top-0.5 ${selected ? "text-primary-black" : "text-[#8fc7ff]"}`} />
              )}
            </button>
          );
        })}
      </div>
      <div className="flex flex-col gap-1 text-[11px] leading-snug text-primary-gold/50">
        <span>
          <LuCheck size={10} className="inline text-[#7bd88f]" /> fechado · {closed.size} {closed.size === 1 ? "dia" : "dias"} no mês
        </span>
        {peopleOnly.length > 0 && (
          <span>
            <LuUsers size={10} className="inline text-primary-gold/80" /> só os clientes · {peopleOnly.length} {peopleOnly.length === 1 ? "dia" : "dias"}, falta lançar os valores
          </span>
        )}
        {draftsInMonth > 0 && (
          <span>
            <LuPencilLine size={10} className="inline text-[#ffd36b]" /> rascunho neste aparelho · {draftsInMonth} {draftsInMonth === 1 ? "dia" : "dias"}, falta salvar
          </span>
        )}
        {pubClosedInMonth > 0 && (
          <span>
            <LuMoon size={10} className="inline text-primary-gold/40" /> pub fechado · {pubClosedInMonth} {pubClosedInMonth === 1 ? "dia" : "dias"} (Configurações → Geral)
          </span>
        )}
        {pubExtraInMonth > 0 && (
          <span>
            <LuCalendarPlus size={10} className="inline text-[#8fc7ff]" /> aberto fora da escala · {pubExtraInMonth} {pubExtraInMonth === 1 ? "dia" : "dias"}
          </span>
        )}
        {missing.length > 0 && (
          <span className="text-[#ffbd80]">
            {missing.length} {missing.length === 1 ? "dia com equipe e sem fechamento" : "dias com equipe e sem fechamento"}
          </span>
        )}
      </div>
    </div>
  );
}

type Row = CashMethodSnap & { active: boolean; current?: CashMethodSnap; snap?: CashMethodSnap };

/** O que se digita no dia (o rascunho guarda isso, do jeito que está nos campos). */
type FormValues = Pick<CashDayDraft, "amounts" | "repique" | "customers" | "staff" | "staffCharges">;

/** Assinatura dos campos (sem as formas em branco), para saber se há rascunho. */
function formSignature(v: FormValues): string {
  const amounts = Object.fromEntries(Object.entries(v.amounts).filter(([, t]) => t.trim() !== "").sort(([a], [b]) => a.localeCompare(b)));
  return JSON.stringify({ amounts, repique: v.repique, customers: v.customers, staff: v.staff, staffCharges: v.staffCharges });
}

function DayForm({
  date,
  existing,
  attendance,
  reserved,
  settings,
  locked,
  canWrite,
  prefill,
  onPrefillDone,
  offer,
  onPull,
  late,
  pedidosBlocked,
  pubDay,
}: {
  date: string;
  existing: CashDay | null;
  /** Público já gravado para o dia (de um fechamento ou anotado antes em Reservas). */
  attendance: number | null;
  /** Pessoas das reservas confirmadas do dia: o ponto de partida de Clientes. */
  reserved: number;
  settings: CashSettings;
  locked: boolean;
  canWrite: boolean;
  /** Valores trazidos de Pedidos (Fechamento da noite): preenchem o dia novo; num dia já fechado, só comparam. */
  prefill: CashPrefill | null;
  onPrefillDone: () => void;
  /** Dia novo com contas em Pedidos: oferece trazer os valores. */
  offer: CashPrefill | null;
  onPull: () => void;
  /** Dia salvo que não bate: o que mudou em Pedidos depois de salvar. */
  late: LateConta[];
  /** Sem permissão de ler as contas de Pedidos (só a cópia do Levar para o Caixa). */
  pedidosBlocked: boolean;
  /** Dia fechado ou aberto extra em Configurações → Geral. */
  pubDay: PubDayStatus | null;
}) {
  const { addAlert } = useAlert();
  const readOnly = locked || !canWrite;
  const fromPedidos = prefill && !existing ? prefill : null;
  // Rascunho guardado neste aparelho: volta sozinho se o fechamento não mudou desde então
  // (e se os valores não vieram agora dos Pedidos); senão, fica à escolha
  const basedOn = existing?.updatedAt ?? null;
  // Celular: o resumo fixo mostra só Total e Líquido, para não cobrir os campos
  const [allSums, setAllSums] = useState(false);
  const [stored] = useState(() => (readOnly ? null : loadDayDraft(date)));
  const restored = stored && stored.basedOn === basedOn && !fromPedidos ? stored : null;
  const [pendingDraft, setPendingDraft] = useState<CashDayDraft | null>(stored && !restored ? stored : null);
  // Como o dia abre sem rascunho (o que está salvo, os Pedidos ou o padrão)
  const [base] = useState<FormValues>(() => ({
    amounts: Object.fromEntries(Object.entries(fromPedidos?.amounts ?? existing?.amounts ?? {}).map(([id, c]) => [id, amountToInput(c)])),
    repique: amountToInput(fromPedidos?.repique ?? existing?.repique ?? 0),
    customers: String(existing?.customers || fromPedidos?.customers || attendance || reserved || ""),
    staff: existing?.staff ?? staffForDate(settings.staff, date),
    staffCharges: fromPedidos ? fromPedidos.staffCharges.map((c, i) => ({ id: `p${i}-${c.staffId}`, ...c })) : (existing?.staffCharges ?? []),
  }));
  const [amounts, setAmounts] = useState<Record<string, string>>(restored?.amounts ?? base.amounts);
  const [repique, setRepique] = useState(restored?.repique ?? base.repique);
  // Clientes começa pelo que já existe; num dia novo, pelas pessoas das reservas confirmadas
  const customersFrom: "salvo" | "pedidos" | "anotado" | "reservas" | null = existing?.customers
    ? "salvo"
    : fromPedidos?.customers
      ? "pedidos"
    : attendance
      ? "anotado"
      : reserved
        ? "reservas"
        : null;
  const [customers, setCustomers] = useState(restored?.customers ?? base.customers);
  const [staff, setStaff] = useState<CashStaffSnap[]>(restored?.staff ?? base.staff);
  // Consumo da equipe: sai do repique de cada um no fim do mês (não entra no total do dia)
  const [staffCharges, setStaffCharges] = useState<CashStaffCharge[]>(restored?.staffCharges ?? base.staffCharges);
  const applyValues = (v: FormValues) => {
    setAmounts(v.amounts);
    setRepique(v.repique);
    setCustomers(v.customers);
    setStaff(v.staff);
    setStaffCharges(v.staffCharges);
  };
  // Rascunho = o que foi digitado e difere de como o dia abriu
  const formSig = formSignature({ amounts, repique, customers, staff, staffCharges });
  const [baseSig] = useState(() => formSignature(base));
  const hasDraft = !readOnly && formSig !== baseSig;
  useEffect(() => {
    if (readOnly) return;
    if (formSig !== baseSig) saveDayDraft({ date, basedOn, savedAt: Date.now(), ...(JSON.parse(formSig) as FormValues) });
    else if (!pendingDraft) dropDayDraft(date);
  }, [formSig, baseSig, date, basedOn, readOnly, pendingDraft]);
  const discardDraft = () => {
    applyValues(base);
    dropDayDraft(date);
  };
  const [useCurrentFees, setUseCurrentFees] = useState(!existing);
  const repiqueRef = useRef<HTMLInputElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Formas na ordem da configuração: as ativas e as que já têm valor neste dia;
  // no fim, formas que só existem no instantâneo (removidas da configuração).
  const rows: Row[] = useMemo(() => {
    const snaps = new Map((existing?.methods ?? []).map((m) => [m.id, m]));
    const out: Row[] = [];
    for (const m of settings.methods) {
      const snap = snaps.get(m.id);
      if (!m.active && !snap && !existing?.amounts[m.id]) continue;
      const current: CashMethodSnap = { id: m.id, name: m.name, ...(m.code !== undefined ? { code: m.code } : {}), kind: m.kind, feeBps: m.feeBps };
      const use = snap && !useCurrentFees ? snap : current;
      out.push({ ...use, active: m.active, current, snap });
      snaps.delete(m.id);
    }
    for (const snap of snaps.values()) out.push({ ...snap, active: false, snap });
    return out;
  }, [settings.methods, existing, useCurrentFees]);

  const parsed = rows.map((r) => ({ row: r, cents: parseAmountExpr(amounts[r.id] ?? "") }));
  const repiqueCents = parseAmountExpr(repique);
  const customersN = customers.trim() === "" ? 0 : /^\d+$/.test(customers.trim()) ? Number(customers.trim()) : null;
  const invalid = parsed.some((p) => p.cents === null) || repiqueCents === null || customersN === null;
  // Pagos só pelo tipo em Pedidos: quanto de cada tipo já foi posto nas formas dele
  const toSplit = prefill ? splitProgress(prefill.toSplit, parsed.map((p) => ({ kind: p.row.kind, cents: p.cents }))) : [];

  const buildDay = (v: FormValues): Omit<CashDay, "createdBy" | "updatedBy" | "createdAt" | "updatedAt"> => {
    const cents = rows.map((row) => ({ row, cents: parseAmountExpr(v.amounts[row.id] ?? "") }));
    const people = v.customers.trim();
    return {
      date,
      amounts: Object.fromEntries(cents.filter((p) => p.cents).map((p) => [p.row.id, p.cents!])),
      methods: cents
        .filter((p) => p.cents)
        .map(({ row }) => ({ id: row.id, name: row.name, ...(row.code !== undefined ? { code: row.code } : {}), kind: row.kind, feeBps: row.feeBps })),
      repique: parseAmountExpr(v.repique) ?? 0,
      customers: /^\d+$/.test(people) ? Number(people) : 0,
      staff: v.staff,
      ...(v.staffCharges.length ? { staffCharges: v.staffCharges } : {}),
    };
  };
  const draft = buildDay({ amounts, repique, customers, staff, staffCharges });
  const totals = dayTotals(draft);
  const signature = JSON.stringify(draft);
  // Como o dia abriu sem rascunho; diferente disso = alteração não salva
  const [initialSignature] = useState(() => JSON.stringify(buildDay(base)));
  const dirty = signature !== initialSignature;
  const repiqueTooBig = draft.repique > totals.total;
  const feesDiffer = !!existing && rows.some((r) => r.snap && r.current && r.snap.feeBps !== r.current.feeBps && amounts[r.id]);
  const canSave = !readOnly && !busy && !invalid && !repiqueTooBig && canCloseDay({ total: totals.total, staffCharges }) && (dirty || !existing);

  const scheduled = staffForDate(settings.staff, date);
  const chips: CashStaffSnap[] = [
    ...settings.staff.filter((s) => s.active).map((s) => ({ id: s.id, name: s.name, shares: s.shares })),
    ...staff.filter((s) => !settings.staff.some((p) => p.id === s.id && p.active)),
  ];
  const onIds = new Set(staff.map((s) => s.id));
  const toggleStaff = (p: CashStaffSnap) =>
    setStaff((cur) => (cur.some((s) => s.id === p.id) ? cur.filter((s) => s.id !== p.id) : [...cur, p]));
  const shareSplit = splitByShares(draft.repique, staff.map((s) => s.shares), dayTurn(date));
  const evenShares = staff.every((s) => s.shares === staff[0]?.shares);

  const save = async () => {
    if (!canSave) return;
    setBusy(true);
    // O rascunho sai antes (a tela recomeça assim que o banco responde) e volta se der erro
    dropDayDraft(date);
    try {
      await CashRepository.saveDay(draft, existing);
      addAlert(existing ? "Fechamento atualizado." : "Dia fechado.", { tone: "success" });
      if (prefill) onPrefillDone();
    } catch (error) {
      console.error(error);
      saveDayDraft({ date, basedOn, savedAt: Date.now(), ...(JSON.parse(formSig) as FormValues) });
      addAlert("Não foi possível salvar o fechamento.", { tone: "error" });
    } finally {
      setBusy(false);
    }
  };

  // Só os clientes (dia ainda sem os valores): o dia continua sem fechamento
  const canSavePeople = !readOnly && !existing && !busy && !!customersN && customersN > 0 && customersN !== attendance;
  const savePeople = async () => {
    if (!canSavePeople || !customersN) return;
    setBusy(true);
    try {
      await CashRepository.saveCustomersOnly(date, customersN);
      addAlert(`${customersN} ${customersN === 1 ? "cliente salvo" : "clientes salvos"}. O dia fica completo quando os valores forem lançados.`, { tone: "success" });
    } catch (error) {
      console.error(error);
      addAlert("Não foi possível salvar os clientes.", { tone: "error" });
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!existing) return;
    setBusy(true);
    try {
      await CashRepository.deleteDay(existing);
      dropDayDraft(date);
      setConfirmDelete(false);
      addAlert("Dia resetado.", { tone: "success" });
    } catch (error) {
      console.error(error);
      addAlert("Não foi possível resetar o dia.", { tone: "error" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div className="flex flex-col">
          <h2 className="text-lg font-semibold text-primary-gold">
            {existing ? "Fechamento de" : "Fechar"} {WEEKDAY_LONG[weekdayOf(date)]}, {date.slice(8)}/{date.slice(5, 7)}/{date.slice(0, 4)}
          </h2>
          {existing?.createdBy && (
            <span className="text-[11px] text-primary-gold/45">
              Fechado por {existing.createdBy.name}
              {existing.createdAt ? ` em ${stampLabel(existing.createdAt)}` : ""}
              {existing.updatedBy && existing.updatedAt && existing.updatedAt !== existing.createdAt
                ? ` · alterado por ${existing.updatedBy.name} em ${stampLabel(existing.updatedAt)}`
                : ""}
            </span>
          )}
        </div>
        {hasDraft && (
          <div className="flex items-center gap-2 rounded-xl border border-[#ffd36b]/40 bg-[#ffd36b]/[0.08] px-2.5 py-1.5 text-xs text-[#ffd36b]">
            <LuPencilLine size={13} aria-hidden />
            <span>
              <strong className="font-semibold">Rascunho</strong> guardado neste aparelho · ainda não salvo no caixa
            </span>
            <button type="button" onClick={discardDraft} className="ml-1 rounded-md px-1.5 py-0.5 text-[11px] underline underline-offset-2 hover:bg-[#ffd36b]/15 cursor-pointer">
              Descartar
            </button>
          </div>
        )}
        {existing && !readOnly && (
          <Btn tone="danger" onClick={() => setConfirmDelete(true)} disabled={busy}>
            <LuRotateCcw size={13} /> Resetar o dia
          </Btn>
        )}
      </header>

      {locked && (
        <Notice tone="warn">
          <LuLock size={12} className="mr-1 inline" />
          Mês travado: os dias não podem ser alterados. Para destravar, use a aba Mês.
        </Notice>
      )}
      {pendingDraft && !readOnly && (
        <Notice tone="warn">
          <LuPencilLine size={12} className="mr-1 inline" />
          Há um rascunho deste dia guardado neste aparelho ({stampLabel(pendingDraft.savedAt)}) que não foi aberto
          {fromPedidos ? ", porque os valores vieram agora dos Pedidos." : ", porque o fechamento foi alterado depois dele."}
          <span className="mt-2 flex flex-wrap gap-2">
            <Btn
              onClick={() => {
                applyValues(pendingDraft);
                setPendingDraft(null);
              }}
            >
              Usar o rascunho
            </Btn>
            <Btn
              onClick={() => {
                dropDayDraft(date);
                setPendingDraft(null);
              }}
            >
              Descartar o rascunho
            </Btn>
          </span>
        </Notice>
      )}
      {pubDay?.kind === "closed" && !existing && (
        <Notice tone="warn">
          <LuMoon size={12} className="mr-1 inline" />
          Dia marcado como pub fechado em Configurações → Geral{pubDay.reason ? ` (${pubDay.reason})` : ""}. Se o pub abriu mesmo assim, o fechamento pode ser feito normalmente.
        </Notice>
      )}
      {pubDay?.kind === "extra" && !existing && (
        <Notice>
          <LuCalendarPlus size={12} className="mr-1 inline" />
          Dia aberto fora da escala{pubDay.reason ? ` (${pubDay.reason})` : ""}: a equipe não vem marcada sozinha. Marcar abaixo quem trabalhou, para dividir o repique.
        </Notice>
      )}
      {!canWrite && !locked && <Notice>Somente leitura: o perfil não tem a permissão &quot;Fechar o dia&quot;.</Notice>}
      {prefill && (
        <PedidosNotice
          prefill={prefill}
          existing={existing}
          readOnly={readOnly}
          onUse={() => {
            setAmounts(Object.fromEntries(Object.entries(prefill.amounts).map(([id, c]) => [id, amountToInput(c)])));
            setRepique(amountToInput(prefill.repique));
            setCustomers(prefill.customers ? String(prefill.customers) : "");
            setStaffCharges(prefill.staffCharges.map((c, i) => ({ id: `p${i}-${c.staffId}`, ...c })));
          }}
          onDismiss={onPrefillDone}
          late={late}
        />
      )}
      {offer && !readOnly && (
        <Notice tone={offer.openComandas ? "warn" : "info"}>
          Pedidos tem <strong>{offer.contas} {offer.contas === 1 ? "conta" : "contas"}</strong> neste dia ({brl(offer.totalCents)}, repique {brl(offer.repique)}, {offer.customers} {offer.customers === 1 ? "cliente" : "clientes"}).
          {offer.openComandas > 0 && (
            <span className="mt-1 block">
              {offer.openComandas === 1 ? "Ainda há 1 comanda aberta deste dia em Pedidos." : `Ainda há ${offer.openComandas} comandas abertas deste dia em Pedidos.`}
            </span>
          )}
          <button type="button" onClick={onPull} className="mt-1 block cursor-pointer font-semibold underline underline-offset-2">
            Trazer de Pedidos
          </button>
        </Notice>
      )}
      {pedidosBlocked && !existing && !prefill && (
        <p className="text-[11px] text-primary-gold/50">Os valores de Pedidos aparecem aqui para quem pode fechar contas ou fechar o dia no Caixa.</p>
      )}

      {!readOnly && (
        <QuickLaunch
          rows={rows}
          amounts={amounts}
          setAmounts={setAmounts}
          onEmptyEnter={() => {
            repiqueRef.current?.focus();
            repiqueRef.current?.select();
          }}
        />
      )}

      <section className="flex flex-col gap-2 rounded-2xl border border-primary-gold/15 bg-secondary-black/50 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-primary-gold/60">Formas de pagamento</span>
          <span className="text-[11px] text-primary-gold/40">Aceita soma: 100+52,30</span>
        </div>
        {feesDiffer && !useCurrentFees && (
          <Notice>
            Este dia usa as taxas da data do fechamento.{" "}
            {!readOnly && (
              <button type="button" onClick={() => setUseCurrentFees(true)} className="font-semibold underline underline-offset-2 cursor-pointer">
                <LuRefreshCw size={11} className="mr-0.5 inline" />
                Usar as taxas atuais
              </button>
            )}
          </Notice>
        )}
        {toSplit.length > 0 && (
          <div className="flex flex-col gap-1.5 rounded-xl border border-sky-300/30 bg-sky-300/[0.05] px-3 py-2.5" aria-live="polite">
            <span className="text-xs font-semibold text-sky-100">Separar por forma</span>
            <span className="text-[11px] leading-relaxed text-sky-100/65">
              Em Pedidos, estes valores foram lançados só pelo tipo. Digite abaixo quanto foi em cada forma do tipo.
            </span>
            <ul className="flex flex-col gap-0.5 text-xs">
              {toSplit.map((t) => (
                <li key={t.kind} className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="text-primary-gold/85">
                    {t.label}: <span className="tabular-nums">{brl(t.cents)}</span>
                  </span>
                  {t.left === 0 ? (
                    <span className="flex items-center gap-1 text-[#7bd88f]">
                      <LuCheck size={12} /> separado
                    </span>
                  ) : t.left > 0 ? (
                    <span className="tabular-nums text-orange-200">falta separar {brl(t.left)}</span>
                  ) : (
                    <span className="tabular-nums text-orange-200">{brl(-t.left)} a mais que Pedidos (venda fora de Pedidos?)</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="flex flex-col divide-y divide-primary-gold/[0.07]">
          {parsed.map(({ row, cents }) => (
            <label key={row.id} className="grid grid-cols-[2.5rem_minmax(0,1fr)_minmax(7rem,10rem)] items-center gap-2 py-1.5">
              <span className="text-right text-xs font-semibold tabular-nums text-primary-gold/45">{row.code ?? "—"}</span>
              <span className="flex min-w-0 flex-col">
                <span className={`truncate text-sm ${row.active ? "text-primary-gold/90" : "text-primary-gold/50"}`}>
                  {row.name}
                  {!row.active && <span className="ml-1 text-[10px] text-primary-gold/40">(desativada)</span>}
                </span>
                <span className="text-[10px] text-primary-gold/35">
                  {CASH_KINDS.find((k) => k.id === row.kind)?.label}
                  {row.feeBps > 0 ? ` · taxa ${formatPercent(row.feeBps)}` : ""}
                  {cents ? ` · ${brl(cents)}` : ""}
                </span>
              </span>
              <span className="flex flex-col">
                <input
                  data-cash-field
                  value={amounts[row.id] ?? ""}
                  onChange={(e) => setAmounts((a) => ({ ...a, [row.id]: e.target.value }))}
                  onKeyDown={nextOnEnter}
                  disabled={readOnly}
                  inputMode="decimal"
                  placeholder="0,00"
                  aria-invalid={cents === null}
                  className={`${fieldCls} text-right ${cents === null ? "border-invalid-color/70" : "border-primary-gold/20"}`}
                />
                {cents === null && <span className="text-right text-[10px] text-invalid-color">Valor inválido</span>}
              </span>
            </label>
          ))}
        </div>
      </section>

      <section className="grid grid-cols-1 gap-3 rounded-2xl border border-primary-gold/15 bg-secondary-black/50 p-3.5 sm:grid-cols-2">
        <label className="flex flex-col gap-1">
          <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-primary-gold/60">
            Repique <InfoTip text={CASH_TIPS.repique} />
          </span>
          <input
            ref={repiqueRef}
            data-cash-field
            value={repique}
            onChange={(e) => setRepique(e.target.value)}
            onKeyDown={nextOnEnter}
            disabled={readOnly}
            inputMode="decimal"
            placeholder="0,00"
            className={`${fieldCls} ${repiqueCents === null || repiqueTooBig ? "border-invalid-color/70" : "border-primary-gold/20"}`}
          />
          <span className={`text-[11px] ${repiqueCents === null || repiqueTooBig ? "text-invalid-color" : "text-primary-gold/40"}`}>
            {repiqueCents === null
              ? "Valor inválido"
              : repiqueTooBig
                ? "O repique não pode ser maior que o total do dia."
                : "Incluído nos valores das formas de pagamento."}
          </span>
        </label>
        <label className="flex flex-col gap-1">
          <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-primary-gold/60">
            Clientes <InfoTip text={CASH_TIPS.clientes} />
          </span>
          <input
            data-cash-field
            value={customers}
            onChange={(e) => setCustomers(e.target.value)}
            onKeyDown={(e) => {
              // Último campo: Enter leva ao Salvar (mais um Enter salva)
              if (e.key !== "Enter") return;
              e.preventDefault();
              saveRef.current?.focus();
            }}
            disabled={readOnly}
            inputMode="numeric"
            placeholder="0"
            className={`${fieldCls} ${customersN === null ? "border-invalid-color/70" : "border-primary-gold/20"}`}
          />
          <span className={`text-[11px] ${customersN === null ? "text-invalid-color" : "text-primary-gold/40"}`}>
            {customersN === null
              ? "Só números inteiros."
              : customersFrom === "pedidos" && !existing && customersN === prefill?.customers
                ? `Comandas fechadas em Pedidos (uma por pessoa). Reservas confirmadas: ${reserved} ${reserved === 1 ? "pessoa" : "pessoas"}.`
                : customersFrom === "reservas" && !existing && customersN === reserved
                ? `Veio das reservas confirmadas (${reserved} pessoas). No fim do dia, ajuste para quem veio de fato, com e sem reserva.`
                : customersFrom === "anotado" && !existing && customersN === attendance
                  ? `Número já anotado para este dia. Reservas confirmadas: ${reserved} pessoas.`
                  : `Quem veio no dia, com e sem reserva. Reservas confirmadas: ${reserved} ${reserved === 1 ? "pessoa" : "pessoas"}.`}
          </span>
        </label>
      </section>

      <section className="flex flex-col gap-2.5 rounded-2xl border border-primary-gold/15 bg-secondary-black/50 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-primary-gold/60">
            Equipe do dia <InfoTip text={CASH_TIPS.equipe} />
          </span>
          {!readOnly && JSON.stringify(staff) !== JSON.stringify(scheduled) && (
            <button type="button" onClick={() => setStaff(scheduled)} className="text-[11px] text-primary-gold/55 underline underline-offset-2 hover:text-primary-gold cursor-pointer">
              Restaurar a escala
            </button>
          )}
        </div>
        {chips.length === 0 && (
          <p className="text-xs text-primary-gold/45">
            Nenhuma pessoa cadastrada. A equipe é cadastrada em Configurações.
          </p>
        )}
        <div className="flex flex-wrap gap-1.5">
          {chips.map((p) => {
            const on = onIds.has(p.id);
            const shares = staff.find((s) => s.id === p.id)?.shares ?? p.shares;
            return (
              <button
                key={p.id}
                type="button"
                role="checkbox"
                aria-checked={on}
                disabled={readOnly}
                onClick={() => toggleStaff(p)}
                className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer disabled:cursor-default ${
                  on
                    ? "border-primary-gold bg-primary-gold text-primary-black"
                    : "border-primary-gold/20 text-primary-gold/50 hover:border-primary-gold/50 hover:text-primary-gold"
                }`}
              >
                {p.name}
                {shares !== 1 && <span className="ml-1 opacity-70">×{String(shares).replace(".", ",")}</span>}
              </button>
            );
          })}
        </div>
        {draft.repique > 0 && staff.length > 0 && (
          <p className="text-[11px] leading-relaxed text-primary-gold/55">
            {evenShares
              ? `${brl(draft.repique)} ÷ ${staff.length} = ${brl(Math.min(...shareSplit))} cada${new Set(shareSplit).size > 1 ? " (diferença de centavos distribuída entre a equipe)" : ""}.`
              : staff.map((s, i) => `${s.name} ${brl(shareSplit[i])}`).join(" · ")}
          </p>
        )}
        {draft.repique > 0 && staff.length === 0 && (
          <Notice tone="warn">Sem equipe marcada, o repique deste dia fica sem divisão.</Notice>
        )}
      </section>

      <StaffChargesSection date={date} charges={staffCharges} onChange={setStaffCharges} staff={settings.staff} readOnly={readOnly} />

      <section className="sticky bottom-0 z-10 flex flex-col gap-3 rounded-2xl border border-primary-gold/30 bg-primary-black/95 p-3.5 backdrop-blur">
        <div className={`grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs sm:grid-cols-4 ${allSums ? "" : "max-sm:[&>*:nth-child(n+3)]:hidden"}`}>
          <Sum label="Total" value={brl(totals.total)} info={CASH_TIPS.total} strong />
          <Sum label="Líquido depois das taxas" value={brl(totals.net)} info={CASH_TIPS.liquido} />
          <Sum label="Taxas das maquininhas" value={brl(totals.fees)} info={CASH_TIPS.taxas} />
          <Sum label="Venda (sem repique)" value={brl(totals.sales)} info={CASH_TIPS.venda} />
          <Sum label="Repique" value={brl(totals.repique)} info={CASH_TIPS.repique} />
          <Sum label="Ticket médio" value={totals.ticket === null ? "—" : brl(totals.ticket)} info={CASH_TIPS.ticket} />
          <Sum label="Ticket real" value={totals.ticketReal === null ? "—" : brl(totals.ticketReal)} info={CASH_TIPS.ticketReal} />
        </div>
        <button
          type="button"
          aria-expanded={allSums}
          onClick={() => setAllSums((v) => !v)}
          className="-my-1 cursor-pointer self-start py-1 text-[11px] text-primary-gold/65 underline decoration-primary-gold/30 underline-offset-4 sm:hidden"
        >
          {allSums ? "Mostrar menos" : "Taxas, venda, repique e ticket"}
        </button>
        {!readOnly && (
          <div className="flex flex-wrap items-center justify-end gap-2">
            <span className="mr-auto text-[11px] text-primary-gold/45">
              {invalid
                ? "Corrija os campos em vermelho."
                : totals.total === 0 && staffCharges.length > 0
                  ? existing && !dirty
                    ? "Dia fechado só com o consumo da equipe."
                    : "Sem valores: o dia fecha só com o consumo da equipe."
                : totals.total === 0
                  ? !existing && attendance
                    ? `Clientes salvos (${attendance}). Falta lançar os valores para fechar o dia.`
                    : !existing
                      ? "Nenhum valor lançado. Dá para salvar só os clientes e fechar o dia depois."
                      : "Nenhum valor lançado."
                  : existing && !dirty
                    ? "Nenhuma alteração."
                    : existing
                      ? "Alterações não salvas (rascunho guardado neste aparelho)."
                      : hasDraft
                        ? "Rascunho guardado neste aparelho. Falta salvar o dia."
                        : ""}
            </span>
            {!existing && (
              <Btn onClick={savePeople} disabled={!canSavePeople} className="px-4 py-2 text-sm" title="Guarda só o número de clientes; o dia continua sem fechamento até lançar os valores">
                <LuUsers size={14} /> {attendance && customersN === attendance ? "Clientes salvos" : "Salvar só os clientes"}
              </Btn>
            )}
            <Btn ref={saveRef} tone="primary" onClick={save} disabled={!canSave} className="px-4 py-2 text-sm">
              <LuSave size={14} /> {busy ? "Salvando…" : existing ? "Salvar correção" : "Salvar o dia"}
            </Btn>
          </div>
        )}
      </section>

      <CashResetDialog
        open={confirmDelete}
        title="Resetar este dia?"
        confirmLabel="Resetar o dia"
        busy={busy}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => void remove()}
      >
        <p>
          O fechamento de {dayLabel(date, true)} ({brl(existing ? dayTotals(existing).total : 0)}) é apagado: valores, repique, clientes e equipe
          saem do mês e da divisão do repique. O dia fica em branco para lançar de novo.
        </p>
        <p className="text-xs text-primary-gold/50">Nas Estatísticas, o dia volta a contar as pessoas das reservas.</p>
        <p className="text-xs text-primary-gold/50">Uma cópia fica registrada no histórico.</p>
      </CashResetDialog>
    </div>
  );
}

function Sum({ label, value, info, strong }: { label: string; value: string; info?: ReactNode; strong?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col">
      <span className="flex min-w-0 items-center gap-1 text-[10px] uppercase tracking-[0.1em] text-primary-gold/45">
        <span className="leading-tight">{label}</span>
        {info && <InfoTip text={info} label={"O que é " + label + "?"} />}
      </span>
      <span className={`tabular-nums ${strong ? "text-lg font-bold text-primary-gold" : "text-sm font-semibold text-primary-gold/85"}`}>{value}</span>
    </div>
  );
}
