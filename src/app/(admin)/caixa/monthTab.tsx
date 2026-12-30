"use client";

import { useState } from "react";
import { LuCheck, LuLock, LuLockOpen, LuPencil, LuRotateCcw, LuTarget } from "react-icons/lu";
import { usePubInfo, useSiteConfig } from "@/contexts/siteConfigProvider";
import { pubCalendar, type PubCalendar } from "@/caixa/pubDays";
import { useAlert } from "@/contexts/alertProvider";
import { usePermissions } from "@/permissions/PermissionsProvider";
import CashRepository from "@/services/repositories/CashRepository";
import { amountToInput, formatPercent, parseAmountExpr } from "@/caixa/amounts";
import { goalPace, managerBonus, monthSummary, resolveGoal, resolveManagerBonus, splitRepique, type GoalSource, type MonthSummary } from "@/caixa/calc";
import { DEFAULT_MANAGER_BONUS } from "@/caixa/defaults";
import { businessDate, monthLabel, monthOf, shiftMonth, WEEKDAY_LONG } from "@/caixa/dates";
import { CASH_KINDS, type CashDay, type CashManagerBonus } from "@/caixa/types";
import { weekdayOf } from "@/rental/dates";
import type { ExtraSheet } from "@/caixa/workbook";
import CashSheets from "./cashSheets";
import ManagerBonusCard, { bonusRuleLabel } from "./managerBonusCard";
import CashResetDialog from "./cashReset";
import { CASH_TIPS } from "./cashTips";
import { Btn, ConfirmDialog } from "../mapa/ui";
import { Bar, brl, dayLabel, InfoTip, MonthPicker, Notice, stampLabel, StatCard, TableWrap, td, th, wideCol, useCashMonth, useCashSettings, useManagerBonusRule, useMonthDays } from "./cashShared";

const reais = (cents: number) => Math.round(cents) / 100;
// Tabela de Dias: 12 colunas ou mais. Sem o "R$" e com menos espaço, todas cabem no computador
const money = (cents: number) => brl(cents).replace(/R\$\s*/, "");
const thDay = `${th} lg:px-2`;
const tdDay = `${td} lg:px-2`;
const thWeek = `${th} max-sm:px-1.5`;
const tdWeek = `${td} max-sm:px-1.5`;
const shortDate = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}`;

export default function MonthTab({
  month,
  onMonth,
  onOpenDay,
}: {
  month: string | null;
  onMonth: (ym: string) => void;
  onOpenDay: (date: string) => void;
}) {
  const { can } = usePermissions();
  const { addAlert } = useAlert();
  const settings = useCashSettings();
  const current = monthOf(businessDate(new Date(), settings.data.dayTurnHour));
  const ym = month && month <= current ? month : current;
  const days = useMonthDays(ym);
  const cashMonth = useCashMonth(ym);
  const canConfig = can("caixa.config");
  const [confirmLock, setConfirmLock] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const previousMonth = useCashMonth(shiftMonth(ym, -1));
  const { goal, source: goalSource } = resolveGoal(cashMonth.data.goal, previousMonth.data.goal, settings.data.defaultGoal);
  const { hours } = usePubInfo();
  // Dias da semana em que o pub não abre (horário em Configurações → Geral); sem horário, conta todos
  const closedWeekdays = new Set(hours.some(Boolean) ? [0, 1, 2, 3, 4, 5, 6].filter((wd) => !hours[wd]) : []);
  // Dias fechados e abertos extras (Configurações → Geral) entram na conta dos dias que faltam
  const configs = useSiteConfig();
  const pub = pubCalendar(configs?.blockedDates, configs?.openDates);
  const s = monthSummary(days.data, {
    month: ym,
    goal,
    participations: settings.data.participations,
    weekStartsOn: settings.data.weekStartsOn,
  });
  const locked = cashMonth.data.locked === true;
  const savedBonus = useManagerBonusRule();
  const bonus = resolveManagerBonus(cashMonth.data, savedBonus.data, DEFAULT_MANAGER_BONUS);
  const loading = settings.loading || days.loading || cashMonth.loading || savedBonus.loading;
  const hasOther = s.byKind.outro > 0;

  const toggleLock = async () => {
    setConfirmLock(false);
    setBusy(true);
    try {
      // Ao travar, a regra do bônus de agora fica guardada no mês (mudar a regra geral depois não mexe nele)
      await CashRepository.saveMonth(ym, locked ? { locked: false } : { locked: true, managerBonus: bonus.rule });
      addAlert(locked ? "Mês destravado." : "Mês travado.", { tone: "success" });
    } catch (error) {
      console.error(error);
      addAlert("Não foi possível mudar a trava do mês.", { tone: "error" });
    } finally {
      setBusy(false);
    }
  };


  const resetMonth = async () => {
    setBusy(true);
    try {
      await CashRepository.deleteDays(days.data);
      setConfirmReset(false);
      addAlert(`${monthLabel(ym)} resetado: ${days.data.length} ${days.data.length === 1 ? "dia apagado" : "dias apagados"}.`, { tone: "success" });
    } catch (error) {
      console.error(error);
      addAlert("Não foi possível resetar o mês. Nenhum dia foi apagado.", { tone: "error" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <MonthPicker value={ym} onChange={onMonth} max={current} />
        <div className="flex flex-wrap items-center gap-2">
          {canConfig && days.data.length > 0 && (
            <Btn
              tone="danger"
              onClick={() => setConfirmReset(true)}
              disabled={busy || loading || locked}
              title={locked ? "Destrave o mês para resetar" : "Apagar todos os dias fechados deste mês"}
            >
              <LuRotateCcw size={13} /> Resetar o mês
            </Btn>
          )}
          {canConfig && (
            <Btn tone={locked ? "default" : "primary"} onClick={() => setConfirmLock(true)} disabled={busy || loading}>
              {locked ? <LuLockOpen size={13} /> : <LuLock size={13} />} {locked ? "Destravar o mês" : "Travar o mês"}
            </Btn>
          )}
        </div>
      </div>

      {locked && (
        <Notice tone="warn">
          <LuLock size={12} className="mr-1 inline" />
          Mês travado
          {cashMonth.data.lockedBy ? ` por ${cashMonth.data.lockedBy.name}` : ""}
          {cashMonth.data.lockedAt ? ` em ${stampLabel(cashMonth.data.lockedAt)}` : ""}. Os dias não podem ser lançados, corrigidos nem excluídos.
        </Notice>
      )}
      {(days.error || settings.error) && <Notice tone="error">Não foi possível carregar o mês. Confira a internet e a permissão.</Notice>}

      {!loading && (
        <GoalPanel
          ym={ym}
          summary={s}
          source={goalSource}
          today={businessDate(new Date(), settings.data.dayTurnHour)}
          closedWeekdays={closedWeekdays}
          pub={pub}
          canEdit={canConfig}
        />
      )}

      {loading ? (
        <p className="py-10 text-center text-sm text-primary-gold/50">Carregando…</p>
      ) : s.days.length === 0 ? (
        <Notice>Nenhum dia fechado em {monthLabel(ym)}.</Notice>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatCard
              label="Arrecadação"
              value={brl(s.total)}
              hint={`${s.openDays} ${s.openDays === 1 ? "dia fechado" : "dias fechados"} · média de ${brl(Math.round(s.total / Math.max(1, s.openDays)))} por dia`}
              info={CASH_TIPS.arrecadacao}
              tone="strong"
            />
            <StatCard label="Líquido depois das taxas" value={brl(s.net)} hint={`Taxas das maquininhas: ${brl(s.fees)}`} info={CASH_TIPS.liquido} />
            <StatCard label="Venda" value={brl(s.sales)} hint="Arrecadação − repique" info={CASH_TIPS.venda} />
            <StatCard label="Repique" value={brl(s.repique)} hint="Divisão na aba Repique" info={CASH_TIPS.repiqueMes} />
            <StatCard
              label="Clientes"
              value={s.customers.toLocaleString("pt-BR")}
              hint={customersHint(s)}
              info={CASH_TIPS.clientesMes}
              tone={s.customerDays < s.openDays ? "warn" : "default"}
            />
            <StatCard label="Ticket médio" value={s.ticket === null ? "—" : brl(s.ticket)} hint="Com repique" info={CASH_TIPS.ticketMes} />
            <StatCard label="Ticket real" value={s.ticketReal === null ? "—" : brl(s.ticketReal)} hint="Sem repique: o consumo" info={CASH_TIPS.ticketRealMes} />
            <ManagerBonusCard
              monthName={monthLabel(ym).split(" ")[0]}
              summary={s}
              rule={bonus.rule}
              source={bonus.source}
              canEdit={canConfig}
              isCurrent={ym === current}
            />
          </div>

          {s.participations.length > 0 && (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {s.participations.map((p) => (
                <StatCard key={p.id} label={p.name} value={brl(p.amount)} hint={`${formatPercent(p.bps)} da venda`} info={CASH_TIPS.participacao} />
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <section className="flex flex-col gap-3 rounded-2xl border border-primary-gold/15 bg-secondary-black/50 p-3.5">
              <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-primary-gold/60">Por tipo</span>
              {CASH_KINDS.filter((k) => s.byKind[k.id] > 0).map((k) => (
                <div key={k.id} className="flex flex-col gap-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-primary-gold/80">{k.label}</span>
                    <span className="tabular-nums text-primary-gold">
                      {brl(s.byKind[k.id])} <span className="text-primary-gold/45">· {Math.round((s.byKind[k.id] / s.total) * 100)}%</span>
                    </span>
                  </div>
                  <Bar ratio={s.byKind[k.id] / s.total} />
                </div>
              ))}
            </section>
            <section className="flex flex-col gap-2 rounded-2xl border border-primary-gold/15 bg-secondary-black/50 p-3.5">
              <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-primary-gold/60">Por forma de pagamento</span>
              <div className="flex flex-col divide-y divide-primary-gold/[0.07] text-xs">
                {s.byMethod.map((m) => (
                  <div key={m.id} className="flex items-center justify-between gap-2 py-1.5">
                    <span className="min-w-0 truncate text-primary-gold/80">{m.name}</span>
                    <span className="shrink-0 text-right tabular-nums">
                      <span className="text-primary-gold">{brl(m.gross)}</span>
                      {m.fee > 0 && <span className="block text-[10px] text-primary-gold/40">taxa {brl(m.fee)}</span>}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </div>

          <section className="flex flex-col gap-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-primary-gold/60">Dias</span>
              <span className="text-[11px] text-primary-gold/40">Valores em R$. Clique em um dia para abrir o fechamento<span className="lg:hidden">, com todos os valores</span>.</span>
            </div>
            <TableWrap>
              <thead>
                <tr>
                  <th className={thDay}>Dia</th>
                  <th className={`${thDay} text-right`}>Total</th>
                  <th className={`${thDay} text-right`}>Líquido</th>
                  <th className={`${thDay} ${wideCol} text-right`}>Venda</th>
                  <th className={`${thDay} text-right`}>Repique</th>
                  <th className={`${thDay} ${wideCol} text-right`}>Clientes</th>
                  <th className={`${thDay} ${wideCol} text-right`}>Ticket médio</th>
                  <th className={`${thDay} ${wideCol} text-right`}>Ticket real</th>
                  <th className={`${thDay} ${wideCol} text-right`}>Dinheiro</th>
                  <th className={`${thDay} ${wideCol} text-right`}>Crédito</th>
                  <th className={`${thDay} ${wideCol} text-right`}>Débito</th>
                  <th className={`${thDay} ${wideCol} text-right`}>Pix</th>
                  {hasOther && <th className={`${thDay} ${wideCol} text-right`}>Outros</th>}
                </tr>
              </thead>
              <tbody>
                {s.days.map((d) => (
                  <tr key={d.date} onClick={() => onOpenDay(d.date)} className="cursor-pointer transition-colors hover:bg-primary-gold/[0.06]">
                    <td className={`${tdDay} font-medium text-primary-gold`}>{dayLabel(d.date)}</td>
                    <td className={`${tdDay} text-right text-primary-gold`}>{money(d.total)}</td>
                    <td className={`${tdDay} text-right`}>{money(d.net)}</td>
                    <td className={`${tdDay} ${wideCol} text-right`}>{money(d.sales)}</td>
                    <td className={`${tdDay} text-right`}>
                      {money(d.repique)}
                      {d.repique > 0 && d.staff.length === 0 && <span className="ml-1 text-[#ffbd80]" title="Sem equipe marcada">!</span>}
                    </td>
                    <td className={`${tdDay} ${wideCol} text-right`}>{d.customers || "—"}</td>
                    <td className={`${tdDay} ${wideCol} text-right`}>{d.ticket === null ? "—" : money(d.ticket)}</td>
                    <td className={`${tdDay} ${wideCol} text-right`}>{d.ticketReal === null ? "—" : money(d.ticketReal)}</td>
                    <td className={`${tdDay} ${wideCol} text-right`}>{d.byKind.dinheiro ? money(d.byKind.dinheiro) : "—"}</td>
                    <td className={`${tdDay} ${wideCol} text-right`}>{d.byKind.credito ? money(d.byKind.credito) : "—"}</td>
                    <td className={`${tdDay} ${wideCol} text-right`}>{d.byKind.debito ? money(d.byKind.debito) : "—"}</td>
                    <td className={`${tdDay} ${wideCol} text-right`}>{d.byKind.pix ? money(d.byKind.pix) : "—"}</td>
                    {hasOther && <td className={`${tdDay} ${wideCol} text-right`}>{d.byKind.outro ? money(d.byKind.outro) : "—"}</td>}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-semibold text-primary-gold">
                  <td className={tdDay}>Mês</td>
                  <td className={`${tdDay} text-right`}>{money(s.total)}</td>
                  <td className={`${tdDay} text-right`}>{money(s.net)}</td>
                  <td className={`${tdDay} ${wideCol} text-right`}>{money(s.sales)}</td>
                  <td className={`${tdDay} text-right`}>{money(s.repique)}</td>
                  <td className={`${tdDay} ${wideCol} text-right`}>{s.customers || "—"}</td>
                  <td className={`${tdDay} ${wideCol} text-right`}>{s.ticket === null ? "—" : money(s.ticket)}</td>
                  <td className={`${tdDay} ${wideCol} text-right`}>{s.ticketReal === null ? "—" : money(s.ticketReal)}</td>
                  <td className={`${tdDay} ${wideCol} text-right`}>{money(s.byKind.dinheiro)}</td>
                  <td className={`${tdDay} ${wideCol} text-right`}>{money(s.byKind.credito)}</td>
                  <td className={`${tdDay} ${wideCol} text-right`}>{money(s.byKind.debito)}</td>
                  <td className={`${tdDay} ${wideCol} text-right`}>{money(s.byKind.pix)}</td>
                  {hasOther && <td className={`${tdDay} ${wideCol} text-right`}>{money(s.byKind.outro)}</td>}
                </tr>
              </tfoot>
            </TableWrap>
          </section>

          <section className="flex flex-col gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-primary-gold/60">Por semana <span className="font-normal normal-case tracking-normal text-primary-gold/40">· valores em R$</span></span>
            <TableWrap>
              <thead>
                <tr>
                  <th className={thWeek}>Semana</th>
                  <th className={`${thWeek} text-right`}>Dias</th>
                  <th className={`${thWeek} text-right`}>Total</th>
                  <th className={`${thWeek} text-right`}>Venda</th>
                  <th className={`${thWeek} text-right`}>Repique</th>
                </tr>
              </thead>
              <tbody>
                {s.weeks.map((w) => (
                  <tr key={w.start}>
                    <td className={tdWeek}>
                      {shortDate(w.start)}
                      {w.end !== w.start ? ` a ${shortDate(w.end)}` : ""}
                    </td>
                    <td className={`${tdWeek} text-right`}>{w.days || "—"}</td>
                    <td className={`${tdWeek} text-right`}>{w.total ? money(w.total) : "—"}</td>
                    <td className={`${tdWeek} text-right`}>{w.sales ? money(w.sales) : "—"}</td>
                    <td className={`${tdWeek} text-right text-primary-gold`}>{w.repique ? money(w.repique) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          </section>
        </>
      )}

      {!loading && (
        <CashSheets ym={ym} current={current} settings={settings.data} days={days.data} locked={locked} summarySheets={() => monthSheets(s, days.data, bonus.rule)} />
      )}

      <CashResetDialog
        open={confirmReset}
        title={`Resetar ${monthLabel(ym)}?`}
        confirmLabel={`Resetar ${days.data.length} ${days.data.length === 1 ? "dia" : "dias"}`}
        busy={busy}
        onClose={() => setConfirmReset(false)}
        onConfirm={() => void resetMonth()}
      >
        <p>
          Todos os <strong className="text-primary-gold">{days.data.length} dias fechados</strong> do mês ({brl(s.total)} de arrecadação, {brl(s.repique)} de
          repique) são apagados de uma vez. O mês fica em branco, pronto para lançar ou importar de novo.
        </p>
        <p className="text-xs text-primary-gold/50">
          A meta do mês e as configurações continuam. Nas Estatísticas, esses dias voltam a contar as pessoas das reservas. Cada dia apagado fica
          com uma cópia no histórico. Se algo falhar, nenhum dia é apagado.
        </p>
      </CashResetDialog>

      <ConfirmDialog
        open={confirmLock}
        title={locked ? "Destravar o mês?" : "Travar o mês?"}
        onClose={() => setConfirmLock(false)}
        actions={[{ label: locked ? "Destravar" : "Travar", tone: "primary", onClick: toggleLock }]}
      >
        {locked
          ? "Os dias deste mês voltam a aceitar lançamentos, correções e exclusões. Correções alteram o repique já calculado."
          : `Os dias de ${monthLabel(ym)} ficam bloqueados para lançamentos, correções e exclusões até o mês ser destravado.`}
      </ConfirmDialog>
    </div>
  );
}

/** "12,5 por dia", avisando os dias fechados sem o número de clientes (ficam fora das médias). */
function customersHint(s: MonthSummary): string | undefined {
  const missing = s.openDays - s.customerDays;
  const perDay = s.customersPerDay === null ? null : `${s.customersPerDay.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} por dia`;
  const warn = missing > 0 ? `${missing} ${missing === 1 ? "dia" : "dias"} sem clientes, fora das médias` : null;
  return [perDay, warn].filter(Boolean).join(" · ") || undefined;
}

const SOURCE_NOTE: Record<Exclude<GoalSource, "mes" | "nenhuma">, (prev: string) => string> = {
  anterior: (prev) => `Mesma meta de ${prev}, ainda não confirmada para este mês.`,
  padrao: () => "Meta padrão antiga das Configurações. Defina a meta deste mês.",
};

/**
 * Meta do mês: cada mês tem a sua. Mostra quanto já foi, quanto falta, quanto
 * precisa vender por dia nos dias de abertura que restam e, no ritmo atual,
 * onde o mês deve terminar. Quem configura define ou confirma ali mesmo.
 */
function GoalPanel({
  ym,
  summary,
  source,
  today,
  closedWeekdays,
  pub,
  canEdit,
}: {
  ym: string;
  summary: MonthSummary;
  source: GoalSource;
  today: string;
  closedWeekdays: ReadonlySet<number>;
  pub: PubCalendar;
  canEdit: boolean;
}) {
  const { addAlert } = useAlert();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const cents = parseAmountExpr(text);
  const monthName = monthLabel(ym).split(" ")[0];
  const prevName = monthLabel(shiftMonth(ym, -1)).split(" ")[0];

  const save = async (value: number) => {
    setSaving(true);
    try {
      await CashRepository.saveMonth(ym, { goal: value });
      setEditing(false);
      addAlert(value > 0 ? `Meta de ${monthName}: ${brl(value)}.` : `${monthName[0].toUpperCase()}${monthName.slice(1)} sem meta.`, { tone: "success" });
    } catch (error) {
      console.error(error);
      addAlert("Não foi possível salvar a meta.", { tone: "error" });
    } finally {
      setSaving(false);
    }
  };

  const goal = summary.goal;
  const ratio = summary.goalRatio;
  const pace = goalPace({
    goal,
    sales: summary.sales,
    ym,
    today,
    closedDates: summary.days.filter((d) => d.total > 0).map((d) => d.date),
    closedWeekdays,
    pub,
  });
  const isPast = ym < monthOf(today);
  const hit = ratio !== null && ratio >= 1;

  const editor = editing ? (
    <span className="flex items-center gap-1.5">
      <span className="relative flex items-center">
        <span className="pointer-events-none absolute left-2.5 text-[11px] text-primary-gold/40">R$</span>
        <input
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && cents !== null) void save(cents);
            if (e.key === "Escape") setEditing(false);
          }}
          inputMode="decimal"
          placeholder="65.000"
          aria-label={`Meta de venda de ${monthName}`}
          className={`w-36 rounded-lg border bg-primary-black/70 py-1.5 pl-8 pr-2 text-sm tabular-nums text-primary-gold outline-none ${cents === null ? "border-invalid-color/70" : "border-primary-gold/30 focus:border-primary-gold/70"}`}
        />
      </span>
      <Btn tone="primary" onClick={() => cents !== null && void save(cents)} disabled={cents === null || saving}>
        Salvar
      </Btn>
      <Btn onClick={() => setEditing(false)}>Cancelar</Btn>
    </span>
  ) : null;

  const startEdit = () => {
    setText(goal > 0 ? amountToInput(goal) : "");
    setEditing(true);
  };

  return (
    <section
      className={`flex flex-col gap-3 rounded-2xl border p-4 ${hit ? "border-[#7bd88f]/35 bg-[#7bd88f]/[0.05]" : "border-primary-gold/20 bg-secondary-black/50"}`}
      aria-label={`Meta de ${monthName}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-primary-gold/55">
            <LuTarget size={12} /> Meta de venda de {monthName}
            <InfoTip text={CASH_TIPS.meta} label="O que é a meta?" />
          </span>
          {goal > 0 ? (
            <span className="flex flex-wrap items-baseline gap-x-2">
              <span className={`text-2xl font-semibold tabular-nums ${hit ? "text-[#7bd88f]" : "text-primary-gold"}`}>{Math.round((ratio ?? 0) * 100)}%</span>
              <span className="text-sm tabular-nums text-primary-gold/60">
                {brl(summary.sales)} de {brl(goal)}
              </span>
            </span>
          ) : (
            <span className="text-sm text-primary-gold/60">Nenhuma meta para {monthName}.</span>
          )}
        </div>
        {canEdit && !editing && (
          <div className="flex flex-wrap items-center gap-2">
            {source === "anterior" && (
              <Btn tone="primary" onClick={() => void save(goal)} disabled={saving}>
                <LuCheck size={13} /> Confirmar {brl(goal)}
              </Btn>
            )}
            <Btn onClick={startEdit}>
              <LuPencil size={12} /> {goal > 0 ? (source === "mes" ? "Alterar a meta" : "Outro valor") : "Definir a meta"}
            </Btn>
          </div>
        )}
        {editor}
      </div>

      {ratio !== null && <Bar ratio={ratio} tone={hit ? "green" : "gold"} />}

      {(source === "anterior" || source === "padrao") && <p className="text-[11px] text-[#ffbd80]/90">{SOURCE_NOTE[source](prevName)}</p>}

      {pace && (
        <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-3">
          <PaceItem
            label={hit ? (isPast ? "Resultado" : "Meta batida") : isPast ? "Faltou" : "Falta"}
            value={hit ? `+${brl(summary.sales - goal)}` : brl(pace.remaining)}
            hint={hit ? "acima da meta" : "para bater a meta"}
          />
          {!isPast && !hit && (
            <PaceItem
              label="Por dia"
              value={pace.perDay === null ? "—" : brl(pace.perDay)}
              hint={pace.daysLeft ? `nos ${pace.daysLeft} ${pace.daysLeft === 1 ? "dia de abertura que falta" : "dias de abertura que faltam"}` : "sem dias de abertura no resto do mês"}
            />
          )}
          {!isPast && pace.projection !== null && (
            <PaceItem
              label="No ritmo atual"
              value={brl(pace.projection)}
              hint={`${Math.round((pace.projection / goal) * 100)}% da meta, pela média dos dias fechados`}
              tone={pace.projection >= goal ? "good" : "warn"}
            />
          )}
        </div>
      )}
    </section>
  );
}

function PaceItem({ label, value, hint, tone }: { label: string; value: string; hint: string; tone?: "good" | "warn" }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-xl border border-primary-gold/10 bg-primary-black/30 px-3 py-2">
      <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-primary-gold/45">{label}</span>
      <span className={`text-sm font-semibold tabular-nums ${tone === "good" ? "text-[#7bd88f]" : tone === "warn" ? "text-[#ffbd80]" : "text-primary-gold"}`}>{value}</span>
      <span className="text-[11px] leading-snug text-primary-gold/45">{hint}</span>
    </div>
  );
}

/** Abas do Excel do mês: resumo, dias, formas, semanas e repique por pessoa. */
function monthSheets(s: MonthSummary, days: CashDay[], bonusRule: CashManagerBonus): ExtraSheet[] {
  const repique = splitRepique(days.filter((d) => monthOf(d.date) === s.month));
  const bonus = managerBonus(s, bonusRule);
  return [
    {
      name: "Resumo",
      rows: [
        ["Item", "Valor (R$)"],
        ["Arrecadação", reais(s.total)],
        ["Taxas das maquininhas", reais(s.fees)],
        ["Líquido depois das taxas", reais(s.net)],
        ["Repique", reais(s.repique)],
        ["Venda", reais(s.sales)],
        ["Clientes", s.customers],
        ["Ticket médio (com repique)", s.ticket === null ? "" : reais(s.ticket)],
        ["Ticket real (sem repique)", s.ticketReal === null ? "" : reais(s.ticketReal)],
        ["Dias com fechamento", s.openDays],
        ["Dias com clientes", s.customerDays],
        ["Meta de venda", reais(s.goal)],
        ["Meta alcançada (%)", s.goalRatio === null ? "" : Math.round(s.goalRatio * 1000) / 10],
        ...s.participations.map((p): (string | number)[] => [`${p.name} (${formatPercent(p.bps)})`, reais(p.amount)]),
        // Pago de fato: regra que pede a meta e meta não batida sai zerada
        [`Bônus do gerente (${bonusRuleLabel(bonusRule)})${bonus.status === "nao-batida" ? ": meta não batida" : bonus.status === "sem-meta" ? ": mês sem meta" : ""}`, reais(bonus.paid)],
        ...(bonusRule.managers > 1 ? [["Bônus de cada gerente", reais(bonus.paidEach)]] : []),
      ],
      money: [1],
      // Clientes, Dias com fechamento, Dias com clientes, Meta alcançada (%)
      plain: [6, 9, 10, 12],
    },
    {
      name: "Resumo por dia",
      rows: [
        ["Data", "Dia da semana", "Total", "Taxas", "Líquido", "Venda", "Repique", "Clientes", "Ticket médio", "Ticket real", ...CASH_KINDS.map((k) => k.label), "Equipe"],
        ...s.days.map((d) => [
          shortDate(d.date) + "/" + d.date.slice(0, 4),
          WEEKDAY_LONG[weekdayOf(d.date)],
          reais(d.total),
          reais(d.fees),
          reais(d.net),
          reais(d.sales),
          reais(d.repique),
          d.customers,
          d.ticket === null ? "" : reais(d.ticket),
          d.ticketReal === null ? "" : reais(d.ticketReal),
          ...CASH_KINDS.map((k) => reais(d.byKind[k.id])),
          d.staff.map((p) => p.name).join(", "),
        ]),
      ],
      money: [2, 3, 4, 5, 6, 8, 9, ...CASH_KINDS.map((_, i) => 10 + i)],
    },
    {
      name: "Formas de pagamento",
      rows: [["Forma", "Tipo", "Bruto", "Taxa", "Líquido"], ...s.byMethod.map((m) => [m.name, CASH_KINDS.find((k) => k.id === m.kind)?.label ?? "", reais(m.gross), reais(m.fee), reais(m.gross - m.fee)])],
      money: [2, 3, 4],
    },
    {
      name: "Semanas",
      rows: [["Início", "Fim", "Dias", "Total", "Venda", "Repique"], ...s.weeks.map((w) => [shortDate(w.start), shortDate(w.end), w.days, reais(w.total), reais(w.sales), reais(w.repique)])],
      money: [3, 4, 5],
    },
    {
      name: "Repique por pessoa",
      rows: [
        ["Pessoa", "Dias", "Valor (R$)"],
        ...repique.staff.map((p) => [p.name, p.days, reais(p.amount)]),
        ...(repique.unassigned ? [["Sem divisão (dias sem equipe)", "", reais(repique.unassigned)]] : []),
      ],
      money: [2],
    },
  ];
}
