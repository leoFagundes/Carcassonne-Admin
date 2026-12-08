"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { LuCalendarDays, LuReceipt, LuTrophy, LuUsers, LuWallet } from "react-icons/lu";
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import CashRepository from "@/services/repositories/CashRepository";
import { monthLabel, shiftMonth } from "@/caixa/dates";
import { cashStats } from "@/caixa/stats";
import type { CashDay } from "@/caixa/types";
import { formatBRL } from "@/rental/money";
import { formatDateBR, todaySP } from "@/rental/dates";
import { useExportSheets } from "./stats-export";
import { barFill, compactBRL, Donut, GOLD, Kpi, Panel, PeriodPicker, plural, StatsState, ValueTooltip, WEEK_ORDER, WEEKDAY_SHORT } from "./stats-ui";

type Period = "3m" | "6m" | "12m";
const PERIODS: { key: Period; label: string; months: number }[] = [
  { key: "3m", label: "3 meses", months: 3 },
  { key: "6m", label: "6 meses", months: 6 },
  { key: "12m", label: "12 meses", months: 12 },
];
const KIND_COLORS: Record<string, string> = { dinheiro: "#6ee7b7", credito: "#e6c56b", debito: "#7dd3fc", pix: "#c4b5fd", outro: "#a8a29e" };
const reais = (cents: number) => Math.round(cents) / 100;
const MONTHS_SHORT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
/** "2026-11" → "nov/26". */
const shortMonth = (ym: string) => `${MONTHS_SHORT[Number(ym.slice(5, 7)) - 1]}/${ym.slice(2, 4)}`;

/** Estatísticas → Caixa: os fechamentos de dia num período (meses inteiros até hoje). */
export default function CashStats({ load = CashRepository.loadDaysBetween }: { load?: (from: string, to: string) => Promise<CashDay[]> }) {
  const [period, setPeriod] = useState<Period>("6m");
  const [days, setDays] = useState<CashDay[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const today = todaySP();
  const months = PERIODS.find((p) => p.key === period)!.months;
  const from = `${shiftMonth(today.slice(0, 7), -(months - 1))}-01`;

  useEffect(() => {
    let alive = true;
    setDays(null);
    setError(null);
    load(from, today)
      .then((list) => alive && setDays(list))
      .catch((e) => {
        console.error("Erro ao ler o caixa:", e);
        if (alive) setError("Não foi possível ler o caixa.");
      });
    return () => {
      alive = false;
    };
  }, [from, today, load]);

  const s = useMemo(() => cashStats(days ?? []), [days]);
  const monthly = s.byMonth.map((m) => ({ name: shortMonth(m.ym), total: m.total, customers: m.customers, days: m.days }));
  const weekly = WEEK_ORDER.map((w) => s.byWeekday[w]).map((w) => ({ name: WEEKDAY_SHORT[w.weekday], total: w.avgTotal, customers: w.avgCustomers, days: w.days }));
  const monthMax = Math.max(0, ...monthly.map((m) => m.total));
  const weekMax = Math.max(0, ...weekly.map((w) => w.total));
  const periodName = PERIODS.find((p) => p.key === period)!.label;

  useExportSheets("caixa", [
    {
      name: `Resumo (${periodName})`,
      rows: [
        ["Indicador", "Valor"],
        ["Arrecadação (R$)", reais(s.total)],
        ["Venda sem repique (R$)", reais(s.sales)],
        ["Repique (R$)", reais(s.repique)],
        ["Taxas das maquininhas (R$)", reais(s.fees)],
        ["Clientes", s.customers],
        ["Ticket médio (R$)", s.ticket === null ? "" : reais(s.ticket)],
        ["Dias com movimento", s.openDays],
      ],
    },
    { name: "Por mês", rows: [["Mês", "Arrecadação (R$)", "Venda (R$)", "Clientes", "Dias", "Ticket médio (R$)"], ...s.byMonth.map((m) => [monthLabel(m.ym), reais(m.total), reais(m.sales), m.customers, m.days, m.ticket === null ? "" : reais(m.ticket)])] },
    { name: "Por dia da semana", rows: [["Dia", "Dias com movimento", "Média (R$)", "Média de clientes"], ...WEEK_ORDER.map((w) => s.byWeekday[w]).map((w) => [WEEKDAY_SHORT[w.weekday], w.days, reais(w.avgTotal), w.avgCustomers])] },
    { name: "Tipos de pagamento", rows: [["Tipo", "Valor (R$)"], ...s.byKind.map((k) => [k.label, reais(k.cents)])] },
  ]);

  const loading = days === null && !error;
  return (
    <div className="flex flex-col gap-4">
      <PeriodPicker options={PERIODS} value={period} onChange={setPeriod} note={`desde ${formatDateBR(from, true)} · pelos fechamentos do dia`} />
      <StatsState loading={loading} error={error} empty={!loading && !error && s.openDays === 0} />
      {!loading && !error && s.openDays > 0 && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Kpi icon={<LuWallet size={16} />} label="Arrecadação" value={formatBRL(s.total)} sub={`${plural(s.openDays, "dia", "dias")} com movimento`} />
            <Kpi icon={<LuUsers size={16} />} label="Clientes" value={s.customers.toLocaleString("pt-BR")} sub={`média de ${Math.round(s.customers / s.openDays)} por dia`} />
            <Kpi icon={<LuReceipt size={16} />} label="Ticket médio" value={s.ticket === null ? "—" : formatBRL(s.ticket)} sub="com repique, por cliente" />
            <Kpi icon={<LuCalendarDays size={16} />} label="Repique" value={formatBRL(s.repique)} sub={`taxas das maquininhas: ${formatBRL(s.fees)}`} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Panel title="Arrecadação por mês" aside={<Link href="/caixa" className="text-[11px] text-primary-gold/50 underline hover:text-primary-gold">Abrir o Caixa</Link>}>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={monthly} margin={{ top: 4, right: 4, left: 4, bottom: 0 }}>
                  <XAxis dataKey="name" tick={{ fill: GOLD, fontSize: 11, opacity: 0.6 }} axisLine={false} tickLine={false} />
                  <YAxis tickFormatter={compactBRL} width={64} tick={{ fill: GOLD, fontSize: 10, opacity: 0.4 }} axisLine={false} tickLine={false} />
                  <Tooltip content={<ValueTooltip format={formatBRL} extra={(r) => `${r.customers} clientes · ${plural(Number(r.days), "dia", "dias")}`} />} cursor={{ fill: "rgba(230,197,107,0.05)" }} />
                  <Bar dataKey="total" radius={[4, 4, 0, 0]} maxBarSize={36}>
                    {monthly.map((m) => (
                      <Cell key={m.name} fill={barFill(m.total, monthMax)} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </Panel>

            <Panel title="Média por dia da semana">
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={weekly} margin={{ top: 4, right: 4, left: 4, bottom: 0 }}>
                  <XAxis dataKey="name" tick={{ fill: GOLD, fontSize: 11, opacity: 0.6 }} axisLine={false} tickLine={false} />
                  <YAxis tickFormatter={compactBRL} width={64} tick={{ fill: GOLD, fontSize: 10, opacity: 0.4 }} axisLine={false} tickLine={false} />
                  <Tooltip content={<ValueTooltip format={formatBRL} extra={(r) => (Number(r.days) ? `${String(r.customers).replace(".", ",")} clientes em média · ${plural(Number(r.days), "dia", "dias")}` : "nenhum dia com movimento")} />} cursor={{ fill: "rgba(230,197,107,0.05)" }} />
                  <Bar dataKey="total" radius={[4, 4, 0, 0]} maxBarSize={36}>
                    {weekly.map((w) => (
                      <Cell key={w.name} fill={barFill(w.total, weekMax)} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </Panel>

            <Panel title="Como pagaram">
              <Donut format={formatBRL} data={s.byKind.filter((k) => k.cents > 0).map((k) => ({ name: k.label, value: k.cents, fill: KIND_COLORS[k.kind] }))} />
            </Panel>

            <Panel icon={<LuTrophy size={14} />} title="Melhores dias">
              <ol className="flex flex-col gap-1.5">
                {s.bestDays.map((d, i) => (
                  <li key={d.date} className="flex items-center gap-3 text-xs">
                    <span className="w-5 text-right text-primary-gold/35 tabular-nums">{i + 1}</span>
                    <span className="text-primary-gold/75">
                      {WEEKDAY_SHORT[new Date(`${d.date}T12:00:00Z`).getUTCDay()]}, {formatDateBR(d.date)}
                    </span>
                    <span className="ml-auto text-primary-gold/40">{plural(d.customers, "cliente", "clientes")}</span>
                    <span className="w-24 text-right font-semibold text-primary-gold tabular-nums">{formatBRL(d.total)}</span>
                  </li>
                ))}
              </ol>
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
