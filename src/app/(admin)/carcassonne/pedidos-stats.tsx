"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { LuBan, LuChefHat, LuClipboardList, LuReceipt, LuTicketPercent, LuUserCheck, LuWallet } from "react-icons/lu";
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useWorkdayTurnHour, workdayTurnHour } from "@/pedidos/turnHour";
import type { Conta } from "@/pedidos/contas";
import type { ComandaOrder } from "@/pedidos/orders";
import { pedidosStats } from "@/pedidos/stats";
import { monthRange, shiftDay, workdayDate } from "@/pedidos/workday";
import { contasExportSheets } from "@/pedidos/contasExport";
import { formatBRL } from "@/rental/money";
import { formatDateBR } from "@/rental/dates";
import { loadOrdersBetween } from "@/services/repositories/ComandaRepository";
import { loadContasBetween } from "@/services/repositories/ContaRepository";
import { useExportSheets } from "./stats-export";
import { barFill, compactBRL, Donut, GOLD, Kpi, Panel, PeriodPicker, plural, StatsState, ValueTooltip, WEEK_ORDER, WEEKDAY_SHORT } from "./stats-ui";

type Period = "7d" | "30d" | "90d" | "mes" | "mes-passado";
const PERIODS: { key: Period; label: string; range: (today: string) => { from: string; to: string } }[] = [
  { key: "7d", label: "7 dias", range: (t) => ({ from: shiftDay(t, -6), to: t }) },
  { key: "30d", label: "30 dias", range: (t) => ({ from: shiftDay(t, -29), to: t }) },
  { key: "90d", label: "90 dias", range: (t) => ({ from: shiftDay(t, -89), to: t }) },
  { key: "mes", label: "Este mês", range: (t) => monthRange(t, 0) },
  { key: "mes-passado", label: "Mês passado", range: (t) => monthRange(t, -1) },
];
const PAY_COLORS = ["#e6c56b", "#6ee7b7", "#7dd3fc", "#c4b5fd", "#fca5a5", "#a8a29e"];
const reais = (cents: number) => Math.round(cents) / 100;
const pad = (n: number) => String(n).padStart(2, "0");
/** Início do dia de trabalho (na virada do Caixa, em Brasília). */
const workdayStart = (date: string) => new Date(`${date}T${pad(workdayTurnHour())}:00:00-03:00`).getTime();
/** Só as horas entre a primeira e a última com movimento. */
function hourWindow<T extends { hour: number }>(list: T[], count: (x: T) => number) {
  // O dia de trabalho começa na virada (padrão 6h): as horas antes dela vêm depois das 23h
  const turn = workdayTurnHour();
  const ordered = [...list.filter((h) => h.hour >= turn), ...list.filter((h) => h.hour < turn)];
  const first = ordered.findIndex((h) => count(h) > 0);
  if (first < 0) return [];
  const last = ordered.length - 1 - [...ordered].reverse().findIndex((h) => count(h) > 0);
  return ordered.slice(first, last + 1).map((h) => ({ ...h, name: `${pad(h.hour)}h` }));
}

type Loaded = { contas: Conta[]; orders: ComandaOrder[]; truncated: boolean };
async function loadPeriod(from: string, to: string): Promise<Loaded> {
  const [c, o] = await Promise.all([loadContasBetween(from, to), loadOrdersBetween(workdayStart(from), workdayStart(shiftDay(to, 1)))]);
  return { contas: c.contas.filter((x) => !x.treino), orders: o.orders, truncated: c.truncated || o.truncated };
}

/** Estatísticas → Pedidos: contas fechadas e envios do Lançar num período. */
export default function PedidosStats({ load = loadPeriod }: { load?: (from: string, to: string) => Promise<Loaded> }) {
  const [period, setPeriod] = useState<Period>("30d");
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const turnHour = useWorkdayTurnHour();
  const today = workdayDate(Date.now());
  const { from, to } = PERIODS.find((p) => p.key === period)!.range(today);

  useEffect(() => {
    let alive = true;
    setData(null);
    setError(null);
    load(from, to)
      .then((d) => alive && setData(d))
      .catch((e) => {
        console.error("Erro ao ler os pedidos:", e);
        if (alive) setError("Não foi possível ler os pedidos.");
      });
    return () => {
      alive = false;
    };
  }, [from, to, load, turnHour]); // virada mudou: lê de novo com o novo começo do dia

  const s = useMemo(() => pedidosStats(data?.contas ?? [], data?.orders ?? []), [data]);
  const sum = s.summary;
  const discountCents = sum.discounts.reduce((t, d) => t + d.cents, 0);
  const canceledCents = sum.canceledItems.reduce((t, i) => t + i.cents, 0);
  const daily = s.byDay.map((d) => ({ name: formatDateBR(d.date), total: d.totalCents, comandas: d.comandas }));
  const weekly = WEEK_ORDER.map((w) => s.byWeekday[w]).map((w) => ({ name: WEEKDAY_SHORT[w.weekday], total: w.avgCents, comandas: w.avgComandas, days: w.days }));
  const closeHours = hourWindow(s.closeByHour, (h) => h.contas);
  const launchHours = hourWindow(s.launchByHour, (h) => h.orders);
  const [dayMax, weekMax] = [Math.max(0, ...daily.map((d) => d.total)), Math.max(0, ...weekly.map((w) => w.total))];
  const [closeMax, launchMax] = [Math.max(0, ...closeHours.map((h) => h.contas)), Math.max(0, ...launchHours.map((h) => h.orders))];
  const periodName = PERIODS.find((p) => p.key === period)!.label;

  const exportContas = useMemo(() => contasExportSheets(data?.contas ?? []), [data]);
  useExportSheets("pedidos", [
    {
      name: `Resumo (${periodName})`,
      rows: [
        ["Indicador", "Valor"],
        ["Faturamento (R$)", reais(sum.totalCents)],
        ["Contas", sum.contas],
        ["Comandas", sum.comandas],
        ["Ticket médio por comanda (R$)", reais(sum.ticketCents)],
        ["Serviço (R$)", reais(sum.serviceCents)],
        ["Descontos e cortesias (R$)", reais(discountCents)],
        ["Desconto da entrada por consumo (R$)", reais(sum.consumoCents)],
        ["Comandas canceladas", sum.canceledComandas.length],
        ["Itens cancelados (R$)", reais(canceledCents)],
        ["Dias com movimento", s.days],
      ],
    },
    { name: "Por dia", rows: [["Dia", "Faturamento (R$)", "Comandas"], ...s.byDay.map((d) => [formatDateBR(d.date, true), reais(d.totalCents), d.comandas])] },
    { name: "Mais pedidos", rows: [["Item", "Quantidade", "Valor (R$)"], ...sum.topItems.map((i) => [i.label, i.qty, reais(i.cents)])] },
    { name: "Garçons", rows: [["Pessoa", "Envios", "Itens", "Comandas"], ...s.waiters.map((w) => [w.name, w.orders, w.items, w.comandas])] },
    { name: "Quem fechou", rows: [["Pessoa", "Contas", "Total (R$)"], ...s.closers.map((c) => [c.name, c.contas, reais(c.totalCents)])] },
    { name: "Formas de pagamento", rows: [["Forma", "Pagamentos", "Valor (R$)"], ...sum.payments.map((p) => [p.name, p.count, reais(p.cents)])] },
    // Para o contador: cada conta, cada item (com código e CPF) e o período somado por código
    ...exportContas,
  ]);

  const loading = data === null && !error;
  const empty = !loading && !error && sum.contas === 0 && s.waiters.length === 0;
  const axis = { tick: { fill: GOLD, fontSize: 10, opacity: 0.4 }, axisLine: false, tickLine: false } as const;
  const xAxis = { tick: { fill: GOLD, fontSize: 11, opacity: 0.6 }, axisLine: false, tickLine: false } as const;
  const cursor = { fill: "rgba(230,197,107,0.05)" };

  return (
    <div className="flex flex-col gap-4">
      <PeriodPicker options={PERIODS} value={period} onChange={setPeriod} note={`${period === "mes-passado" ? `${formatDateBR(from, true)} a ${formatDateBR(to, true)}` : `desde ${formatDateBR(from, true)}`} · dia de trabalho vira às ${turnHour}h`} />
      <p className="text-[11px] text-primary-gold/40">O Excel traz, além destes números, cada conta e cada item (com código e CPF) e os itens somados por código, para o contador.</p>
      {data?.truncated && <p className="text-[11px] text-[#ff9a3c]">Período com movimento demais para ler de uma vez: os números podem estar incompletos. Escolha um período menor.</p>}
      <StatsState loading={loading} error={error} empty={empty} />
      {!loading && !error && !empty && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Kpi icon={<LuWallet size={16} />} label="Faturamento" value={formatBRL(sum.totalCents)} sub={`${plural(sum.contas, "conta", "contas")} · serviço ${formatBRL(sum.serviceCents)}`} />
            <Kpi icon={<LuReceipt size={16} />} label="Comandas" value={sum.comandas.toLocaleString("pt-BR")} sub={`ticket médio ${formatBRL(sum.ticketCents)}`} />
            <Kpi icon={<LuTicketPercent size={16} />} label="Descontos" value={formatBRL(discountCents)} sub={`entrada por consumo: ${formatBRL(sum.consumoCents)}`} />
            <Kpi icon={<LuBan size={16} />} label="Cancelamentos" value={formatBRL(canceledCents)} sub={plural(sum.canceledComandas.length, "comanda cancelada", "comandas canceladas")} red={canceledCents > 0 || sum.canceledComandas.length > 0} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Panel title="Faturamento por dia" aside={<Link href="/pedidos?aba=contas" className="text-[11px] text-primary-gold/50 underline hover:text-primary-gold">Abrir Contas</Link>}>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={daily} margin={{ top: 4, right: 4, left: 4, bottom: 0 }}>
                  <XAxis dataKey="name" {...xAxis} minTickGap={12} />
                  <YAxis tickFormatter={compactBRL} width={64} {...axis} />
                  <Tooltip content={<ValueTooltip format={formatBRL} extra={(r) => plural(Number(r.comandas), "comanda", "comandas")} />} cursor={cursor} />
                  <Bar dataKey="total" radius={[4, 4, 0, 0]} maxBarSize={28}>
                    {daily.map((d) => (
                      <Cell key={d.name} fill={barFill(d.total, dayMax)} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </Panel>

            <Panel title="Média por dia da semana">
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={weekly} margin={{ top: 4, right: 4, left: 4, bottom: 0 }}>
                  <XAxis dataKey="name" {...xAxis} />
                  <YAxis tickFormatter={compactBRL} width={64} {...axis} />
                  <Tooltip content={<ValueTooltip format={formatBRL} extra={(r) => (Number(r.days) ? `${String(r.comandas).replace(".", ",")} comandas em média · ${plural(Number(r.days), "dia", "dias")}` : "nenhum dia com movimento")} />} cursor={cursor} />
                  <Bar dataKey="total" radius={[4, 4, 0, 0]} maxBarSize={36}>
                    {weekly.map((w) => (
                      <Cell key={w.name} fill={barFill(w.total, weekMax)} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </Panel>

            <Panel icon={<LuClipboardList size={14} />} title="Envios do Lançar por hora">
              {launchHours.length === 0 ? (
                <p className="text-xs text-primary-gold/40 py-6 text-center">Nenhum envio no período.</p>
              ) : (
                <ResponsiveContainer width="100%" height={180}>
                  <BarChart data={launchHours} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
                    <XAxis dataKey="name" {...xAxis} />
                    <YAxis allowDecimals={false} {...axis} />
                    <Tooltip content={<ValueTooltip format={(n) => plural(n, "envio", "envios")} />} cursor={cursor} />
                    <Bar dataKey="orders" radius={[4, 4, 0, 0]} maxBarSize={28}>
                      {launchHours.map((h) => (
                        <Cell key={h.name} fill={barFill(h.orders, launchMax)} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </Panel>

            <Panel icon={<LuReceipt size={14} />} title="Contas fechadas por hora">
              {closeHours.length === 0 ? (
                <p className="text-xs text-primary-gold/40 py-6 text-center">Nenhuma conta no período.</p>
              ) : (
                <ResponsiveContainer width="100%" height={180}>
                  <BarChart data={closeHours} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
                    <XAxis dataKey="name" {...xAxis} />
                    <YAxis allowDecimals={false} {...axis} />
                    <Tooltip content={<ValueTooltip format={(n) => plural(n, "conta", "contas")} />} cursor={cursor} />
                    <Bar dataKey="contas" radius={[4, 4, 0, 0]} maxBarSize={28}>
                      {closeHours.map((h) => (
                        <Cell key={h.name} fill={barFill(h.contas, closeMax)} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </Panel>

            <Panel icon={<LuChefHat size={14} />} title="Mais pedidos">
              {sum.topItems.length === 0 ? (
                <p className="text-xs text-primary-gold/40 py-6 text-center">Sem itens no período.</p>
              ) : (
                <ol className="flex flex-col gap-1.5">
                  {sum.topItems.map((i, n) => (
                    <li key={i.label} className="flex items-center gap-3 text-xs">
                      <span className="w-5 text-right text-primary-gold/35 tabular-nums">{n + 1}</span>
                      <span className="min-w-0 truncate text-primary-gold/75">{i.label}</span>
                      <span className="ml-auto text-primary-gold/40 tabular-nums">{i.qty.toLocaleString("pt-BR")}×</span>
                      <span className="w-24 text-right font-semibold text-primary-gold tabular-nums">{formatBRL(i.cents)}</span>
                    </li>
                  ))}
                </ol>
              )}
            </Panel>

            <Panel title="Formas de pagamento">
              <Donut format={formatBRL} data={sum.payments.map((p, i) => ({ name: p.name, value: p.cents, fill: PAY_COLORS[Math.min(i, PAY_COLORS.length - 1)] }))} />
            </Panel>

            <Panel icon={<LuClipboardList size={14} />} title="Garçons (Lançar)">
              <PeopleTable
                head={["Pessoa", "Envios", "Itens", "Comandas"]}
                rows={s.waiters.map((w) => [w.name, String(w.orders), String(w.items), String(w.comandas)])}
                empty="Nenhum envio no período."
              />
            </Panel>

            <Panel icon={<LuUserCheck size={14} />} title="Quem fechou as contas">
              <PeopleTable head={["Pessoa", "Contas", "Total"]} rows={s.closers.map((c) => [c.name, String(c.contas), formatBRL(c.totalCents)])} empty="Nenhuma conta no período." />
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}

function PeopleTable({ head, rows, empty }: { head: string[]; rows: string[][]; empty: string }) {
  if (rows.length === 0) return <p className="text-xs text-primary-gold/40 py-6 text-center">{empty}</p>;
  return (
    <table className="w-full text-xs">
      <thead>
        <tr className="text-[10px] uppercase tracking-widest text-primary-gold/35">
          {head.map((h, i) => (
            <th key={h} scope="col" className={`pb-1.5 font-normal ${i === 0 ? "text-left" : "text-right"}`}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r[0]} className="border-t border-primary-gold/10">
            {r.map((v, i) => (
              <td key={i} className={`py-1.5 tabular-nums ${i === 0 ? "text-left text-primary-gold/75" : "text-right text-primary-gold"}`}>
                {v}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
