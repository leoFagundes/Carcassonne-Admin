"use client";

import { useState } from "react";
import { LuFileSpreadsheet } from "react-icons/lu";
import { useAlert } from "@/contexts/alertProvider";
import { splitRepique, type RepiqueDay } from "@/caixa/calc";
import { businessDate, monthLabel, monthOf, shiftMonth, weeksOfMonth, WEEKDAY_LONG } from "@/caixa/dates";
import { carriedInto, monthStaffCharges, repiqueBalances, staffChargesOf } from "@/caixa/staffCharges";
import StaffChargeDetail from "./staffChargeDetail";
import { usePermissions } from "@/permissions/PermissionsProvider";
import CashRepository from "@/services/repositories/CashRepository";
import StaffBalanceDecisions from "./staffBalanceDecisions";
import { weekdayOf } from "@/rental/dates";
import { downloadXlsx } from "../carcassonne/stats-export";
import { Btn, Seg } from "../mapa/ui";
import { brl, InfoTip, MonthPicker, Notice, StatCard, TableWrap, td, th, useCashMonth, useCashSettings, useMonthDays } from "./cashShared";
import { CASH_TIPS } from "./cashTips";

const shortDate = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "Sexta 06/11: R$ 463,81 ÷ 6 = R$ 77,30 cada". */
function explain(day: RepiqueDay): string {
  const head = `${cap(WEEKDAY_LONG[weekdayOf(day.date)])} ${shortDate(day.date)}: ${brl(day.repique)}`;
  if (day.unassigned) return `${head}, sem equipe marcada (não dividido)`;
  const even = day.parts.every((p) => p.shares === day.parts[0].shares);
  if (even) {
    const min = Math.min(...day.parts.map((p) => p.amount));
    const extra = day.parts.filter((p) => p.amount > min).length;
    return `${head} ÷ ${day.parts.length} = ${brl(min)} cada${extra ? ` (+1 centavo para ${extra === 1 ? "1 pessoa" : `${extra} pessoas`})` : ""}`;
  }
  const total = day.parts.reduce((s, p) => s + p.shares, 0);
  return `${head} em ${String(total).replace(".", ",")} partes`;
}

export default function RepiqueTab({ month, onMonth }: { month: string | null; onMonth: (ym: string) => void }) {
  const { addAlert } = useAlert();
  const settings = useCashSettings();
  const today = businessDate(new Date(), settings.data.dayTurnHour);
  const current = monthOf(today);
  const ym = month && month <= current ? month : current;
  const days = useMonthDays(ym);
  const weeks = weeksOfMonth(ym, settings.data.weekStartsOn);
  const [period, setPeriod] = useState<"mes" | "semana">("mes");
  const [weekStart, setWeekStart] = useState<string | null>(null);
  // Janela "o que foi consumido" de uma pessoa (coluna Consumo)
  const [consumoOf, setConsumoOf] = useState<{ id: string; name: string } | null>(null);
  const week =
    weeks.find((w) => w.start === weekStart) ?? weeks.find((w) => today >= w.start && today <= w.end) ?? weeks[weeks.length - 1];
  const inPeriod = period === "mes" ? days.data : days.data.filter((d) => d.date >= week.start && d.date <= week.end);
  const split = splitRepique(inPeriod);
  // Consumo da equipe (só na visão do mês): repique − consumo − o que veio do mês anterior
  const { can } = usePermissions();
  const monthDoc = useCashMonth(ym);
  const prevDoc = useCashMonth(shiftMonth(ym, -1));
  const consumo = monthStaffCharges(days.data);
  const carried = carriedInto(prevDoc.data);
  const balances = repiqueBalances(split.staff, consumo, carried);
  const consumoTotal = balances.reduce((t, b) => t + b.consumo, 0);
  const carriedTotal = balances.reduce((t, b) => t + b.carried, 0);
  const withDeductions = period === "mes" && (consumoTotal > 0 || carriedTotal > 0);
  const decide = async (staffId: string, decision: { action: "carry" | "settled"; cents: number; name: string } | null) => {
    try {
      await CashRepository.saveStaffBalance(ym, staffId, decision);
    } catch (error) {
      console.error(error);
      addAlert("Não foi possível salvar. Confira a internet e a permissão.", { tone: "error" });
    }
  };
  const label = period === "mes" ? monthLabel(ym) : `semana de ${shortDate(week.start)} a ${shortDate(week.end)}`;

  const exportExcel = async () => {
    try {
      await downloadXlsx(
        [
          {
            name: "Por pessoa",
            rows: withDeductions
              ? [
                  ["Pessoa", "Dias", "Repique (R$)", "Consumo (R$)", "Do mês anterior (R$)", "Recebe (R$)"],
                  ...balances.map((b) => [b.name, b.days, b.repique / 100, b.consumo / 100, b.carried / 100, b.net / 100]),
                ]
              : [
              ["Pessoa", "Dias", "Valor (R$)"],
              ...split.staff.map((p) => [p.name, p.days, p.amount / 100]),
              ...(split.unassigned ? [["Sem divisão", "", split.unassigned / 100]] : []),
              ["Total", "", split.total / 100],
            ],
          },
          ...(withDeductions
            ? [
                {
                  name: "Consumo da equipe",
                  rows: [
                    ["Data", "Pessoa", "Valor (R$)"],
                    ...days.data
                      .flatMap((d) => (d.staffCharges ?? []).map((c) => ({ date: d.date, ...c })))
                      .sort((a, b) => (a.date < b.date ? -1 : 1))
                      .map((c) => [shortDate(c.date), c.name, c.cents / 100]),
                  ],
                },
              ]
            : []),
          {
            name: "Por dia",
            rows: [
              ["Data", "Repique", "Pessoa", "Partes", "Valor (R$)"],
              ...split.days.flatMap((d) =>
                d.unassigned
                  ? [[shortDate(d.date), d.repique / 100, "(sem equipe)", "", ""]]
                  : d.parts.map((p) => [shortDate(d.date), d.repique / 100, p.name, p.shares, p.amount / 100]),
              ),
            ],
          },
        ],
        `repique-${period === "mes" ? ym : week.start}.xlsx`,
      );
    } catch (error) {
      console.error(error);
      addAlert("Não foi possível gerar o Excel. Tente novamente.", { tone: "error" });
    }
  };

  const loading = settings.loading || days.loading;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <MonthPicker value={ym} onChange={(m) => { setWeekStart(null); onMonth(m); }} max={current} />
        <div className="flex flex-wrap items-center gap-2">
          <Seg
            label="Período"
            value={period}
            onChange={setPeriod}
            options={[
              { id: "mes", label: "Mês" },
              { id: "semana", label: "Semana" },
            ]}
          />
          <Btn onClick={exportExcel} disabled={loading || split.days.length === 0}>
            <LuFileSpreadsheet size={13} /> Exportar Excel
          </Btn>
        </div>
      </div>

      {period === "semana" && (
        <div className="flex flex-wrap gap-1.5">
          {weeks.map((w) => (
            <button
              key={w.start}
              type="button"
              onClick={() => setWeekStart(w.start)}
              aria-pressed={w.start === week.start}
              className={`rounded-full border px-3 py-1.5 text-xs tabular-nums transition-colors cursor-pointer ${
                w.start === week.start
                  ? "border-primary-gold bg-primary-gold text-primary-black font-semibold"
                  : "border-primary-gold/20 text-primary-gold/55 hover:border-primary-gold/50 hover:text-primary-gold"
              }`}
            >
              {shortDate(w.start)}
              {w.end !== w.start ? ` a ${shortDate(w.end)}` : ""}
            </button>
          ))}
        </div>
      )}

      {days.error && <Notice tone="error">Não foi possível carregar os dias. Confira a internet e a permissão.</Notice>}

      {loading ? (
        <p className="py-10 text-center text-sm text-primary-gold/50">Carregando…</p>
      ) : split.days.length === 0 && !withDeductions ? (
        <Notice>Nenhum repique lançado {period === "mes" ? `em ${label}` : `na ${label}`}.</Notice>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            <StatCard label="Repique do período" value={brl(split.total)} hint={cap(label)} info={CASH_TIPS.repiqueDivisao} tone="strong" />
            <StatCard label="Dias com repique" value={split.days.length} />
            {withDeductions && (
              <StatCard
                label="Consumo da equipe"
                value={brl(consumoTotal)}
                hint={carriedTotal ? `+ ${brl(carriedTotal)} vindo do mês anterior` : "Descontado de cada um"}
                info="O que a equipe consumiu no mês (lançado no Fechar o dia ou pelo Descontar do repique de Pedidos). Sai do repique de cada um."
              />
            )}
            {split.unassigned > 0 ? (
              <StatCard
                label="Sem divisão"
                value={brl(split.unassigned)}
                hint="Dias sem equipe marcada"
                info="Repique de dias em que ninguém foi marcado na equipe. Para dividir, abra o dia em Fechar o dia e marque quem trabalhou."
                tone="warn"
              />
            ) : (
              <StatCard label="Pessoas" value={split.staff.length} />
            )}
          </div>

          {split.unassigned > 0 && (
            <Notice tone="warn">
              Há repique sem divisão em{" "}
              {split.days
                .filter((d) => d.unassigned)
                .map((d) => shortDate(d.date))
                .join(", ")}
              . A equipe desses dias é marcada em &quot;Fechar o dia&quot;.
            </Notice>
          )}

          <section className="flex flex-col gap-2">
            <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-primary-gold/60">
              Por pessoa <InfoTip text="Quanto cada pessoa recebe no período: a soma da parte dela em cada dia que trabalhou. Freelancers não entram: são pagos à parte." />
            </span>
            <TableWrap>
              <thead>
                <tr>
                  <th className={th}>Pessoa</th>
                  <th className={`${th} ${withDeductions ? "max-sm:hidden" : ""} text-right`}>Dias trabalhados</th>
                  {withDeductions && <th className={`${th} text-right`}>Repique</th>}
                  {withDeductions && <th className={`${th} text-right`}>Consumo</th>}
                  {withDeductions && carriedTotal > 0 && <th className={`${th} max-sm:hidden text-right`}>Do mês anterior</th>}
                  <th className={`${th} text-right`}>Recebe</th>
                </tr>
              </thead>
              <tbody>
                {withDeductions && balances.map((b) => (
                  <tr key={b.id}>
                    <td className={`${td} font-medium text-primary-gold`}>
                      {b.name}
                      {/* Celular: os dias e o saldo do mês anterior ficam embaixo do nome e do consumo */}
                      <span className="block text-[10px] font-normal text-primary-gold/50 sm:hidden">{b.days} {b.days === 1 ? "dia" : "dias"}</span>
                    </td>
                    <td className={`${td} max-sm:hidden text-right`}>{b.days}</td>
                    <td className={`${td} text-right`}>{brl(b.repique)}</td>
                    <td className={`${td} text-right`}>
                      {b.consumo ? (
                        <button
                          type="button"
                          onClick={() => setConsumoOf({ id: b.id, name: b.name })}
                          title="Ver o que foi consumido"
                          className="rounded-md px-1.5 py-0.5 underline decoration-primary-gold/30 underline-offset-4 hover:bg-primary-gold/[0.08] hover:decoration-primary-gold cursor-pointer"
                        >
                          − {brl(b.consumo)}
                        </button>
                      ) : (
                        "—"
                      )}
                      {b.carried > 0 && <span className="block text-[10px] text-primary-gold/50 sm:hidden">− {brl(b.carried)} do mês anterior</span>}
                    </td>
                    {carriedTotal > 0 && <td className={`${td} max-sm:hidden text-right`}>{b.carried ? `− ${brl(b.carried)}` : "—"}</td>}
                    <td className={`${td} text-right text-sm font-semibold sm:text-base ${b.net < 0 ? "text-[#ffbd80]" : "text-primary-gold"}`}>
                      {b.net < 0 ? `deve ${brl(-b.net)}` : brl(b.net)}
                    </td>
                  </tr>
                ))}
                {!withDeductions && split.staff.map((p) => (
                  <tr key={p.id}>
                    <td className={`${td} font-medium text-primary-gold`}>{p.name}</td>
                    <td className={`${td} text-right`}>{p.days}</td>
                    <td className={`${td} text-right text-base font-semibold text-primary-gold`}>{brl(p.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          </section>

          {withDeductions && (
            <StaffBalanceDecisions
              ym={ym}
              balances={balances}
              decisions={monthDoc.data.staffBalances ?? {}}
              canDecide={can("caixa.config")}
              onDecide={decide}
            />
          )}
          {consumoOf && (
            <StaffChargeDetail
              title={`Consumo de ${consumoOf.name} em ${monthLabel(ym)}`}
              entries={staffChargesOf(days.data, consumoOf.id)}
              onClose={() => setConsumoOf(null)}
            />
          )}
          {period === "semana" && Object.keys(consumo).length > 0 && (
            <Notice>O consumo da equipe é descontado na visão do mês.</Notice>
          )}

          <section className="flex flex-col gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-primary-gold/60">Dia a dia</span>
            <div className="flex flex-col divide-y divide-primary-gold/[0.07] rounded-2xl border border-primary-gold/15 bg-secondary-black/40">
              {split.days.map((d) => (
                <div key={d.date} className="flex flex-col gap-1 px-3.5 py-2.5">
                  <span className={`text-xs ${d.unassigned ? "text-[#ffbd80]" : "text-primary-gold/85"}`}>{explain(d)}</span>
                  {!d.unassigned && (
                    <span className="text-[11px] leading-relaxed text-primary-gold/45">
                      {d.parts
                        .map((p) => `${p.name}${p.shares !== 1 ? ` (×${String(p.shares).replace(".", ",")})` : ""} ${brl(p.amount)}`)
                        .join(" · ")}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
