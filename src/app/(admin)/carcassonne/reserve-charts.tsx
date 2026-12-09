"use client";

/**
 * Gráficos da subaba Estatísticas → Reservas. Cada pergunta tem a sua forma:
 * quando o pub enche (mapa de calor dia × hora), quanto cancela (barra
 * dividida), tamanho dos grupos (lista de barras) e o ano mês a mês (linha,
 * com o ano anterior para comparar).
 */
import { useMemo, useState, type ReactNode } from "react";
import { LuCalendar, LuCalendarX, LuFlame, LuUsers } from "react-icons/lu";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { ReserveType } from "@/types";
import { groupSizes, HEAT_DAYS, monthlyReserveCounts, reserveHeatmap } from "@/utils/reserveStats";

const GOLD = "#e6c56b";
/** Ano anterior: cinza quente, recuado (o ano escolhido é o destaque). */
const PAST = "#8a8070";
const CANCEL = "#cc5826";
const MONTHS = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

export function ChartCard({ icon, title, aside, children, foot }: { icon: ReactNode; title: string; aside?: ReactNode; children: ReactNode; foot?: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-xl border border-primary-gold/15 bg-secondary-black/40 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-primary-gold/50">{icon}</span>
        <h3 className="text-[11px] font-semibold uppercase tracking-widest text-primary-gold/55">{title}</h3>
        {aside && <div className="ml-auto flex items-center gap-1 text-[10px] text-primary-gold/35">{aside}</div>}
      </div>
      {children}
      {foot && <p className="text-[10px] leading-relaxed text-primary-gold/35">{foot}</p>}
    </section>
  );
}

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? one : many}`;

// ── Quando o pub enche ──

/** Mapa de calor: dia da semana × hora de chegada. Mais reservas = dourado mais forte. */
export function ReserveHeatmap({ reserves, since }: { reserves: ReserveType[]; since?: string }) {
  const h = useMemo(() => reserveHeatmap(reserves), [reserves]);
  const [hover, setHover] = useState<{ row: number; col: number } | null>(null);
  const peak = useMemo(() => {
    let best: { row: number; col: number } | null = null;
    h.counts.forEach((r, i) => r.forEach((v, j) => (!best || v > h.counts[best.row][best.col]) && v > 0 && (best = { row: i, col: j })));
    return best as { row: number; col: number } | null;
  }, [h]);
  const busiestDay = h.rowTotals.indexOf(Math.max(...h.rowTotals));

  const focus = hover ?? peak;
  const line = focus
    ? `${HEAT_DAYS[focus.row].long}, ${h.hours[focus.col]}h: ${plural(h.counts[focus.row][focus.col], "reserva", "reservas")}${h.total ? ` (${Math.round((h.counts[focus.row][focus.col] / h.total) * 100)}% do período)` : ""}`
    : null;

  return (
    <ChartCard icon={<LuFlame size={14} />} title="Quando o pub enche" aside={since && `desde ${since}`} foot="Reservas confirmadas por dia da semana e hora de chegada. Os totais ficam na última coluna e na última linha.">
      {h.total === 0 ? (
        <p className="py-8 text-center text-xs text-primary-gold/40">Nenhuma reserva confirmada no período.</p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full border-separate border-spacing-[3px] text-center text-[11px] tabular-nums" onMouseLeave={() => setHover(null)}>
              <thead>
                <tr>
                  <th className="w-10" />
                  {h.hours.map((hour) => (
                    <th key={hour} scope="col" className="px-0.5 pb-1 font-normal text-primary-gold/50">
                      {hour}h
                    </th>
                  ))}
                  <th scope="col" className="pb-1 pl-1 font-normal text-primary-gold/35">
                    Total
                  </th>
                </tr>
              </thead>
              <tbody>
                {HEAT_DAYS.map((day, row) => (
                  <tr key={day.wd}>
                    <th scope="row" className={`pr-1 text-left font-normal ${row === busiestDay ? "font-semibold text-primary-gold" : "text-primary-gold/55"}`}>
                      {day.short}
                    </th>
                    {h.hours.map((hour, col) => {
                      const v = h.counts[row][col];
                      const t = h.max ? v / h.max : 0;
                      const strong = t > 0.55;
                      const on = hover?.row === row && hover.col === col;
                      return (
                        <td
                          key={hour}
                          onMouseEnter={() => setHover({ row, col })}
                          title={`${day.long}, ${hour}h: ${plural(v, "reserva", "reservas")}`}
                          className={`h-8 min-w-8 rounded-md transition-shadow ${on ? "ring-2 ring-primary-gold" : ""} ${strong ? "font-semibold text-primary-black" : "text-primary-gold/70"}`}
                          style={{ backgroundColor: v ? `rgba(230,197,107,${(0.1 + 0.85 * t).toFixed(2)})` : "rgba(230,197,107,0.03)" }}
                        >
                          {v || ""}
                        </td>
                      );
                    })}
                    <td className="pl-1 text-primary-gold/45">{h.rowTotals[row] || ""}</td>
                  </tr>
                ))}
                <tr>
                  <th scope="row" className="pr-1 pt-1 text-left font-normal text-primary-gold/35">
                    Total
                  </th>
                  {h.colTotals.map((v, col) => (
                    <td key={col} className="pt-1 text-primary-gold/45">
                      {v || ""}
                    </td>
                  ))}
                  <td className="pl-1 pt-1 font-semibold text-primary-gold/70">{h.total}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="text-primary-gold/70" aria-live="polite">
              {hover ? line : peak ? `Mais cheio: ${line}` : ""}
            </span>
            <span className="flex items-center gap-1.5 text-primary-gold/40">
              menos
              {[0.15, 0.4, 0.65, 0.95].map((a) => (
                <span key={a} className="h-2.5 w-4 rounded-sm" style={{ backgroundColor: `rgba(230,197,107,${a})` }} />
              ))}
              mais
            </span>
          </div>
        </>
      )}
    </ChartCard>
  );
}

// ── Confirmadas × canceladas ──

/** Faixa compacta: taxa de cancelamento em destaque ao lado da divisão numa barra só. */
export function CancelSplit({ confirmed, canceled, since }: { confirmed: number; canceled: number; since?: string }) {
  const total = confirmed + canceled;
  const rate = total ? canceled / total : 0;
  return (
    <ChartCard icon={<LuCalendarX size={14} />} title="Cancelamentos" aside={since && `desde ${since}`}>
      {total === 0 ? (
        <p className="py-3 text-center text-xs text-primary-gold/40">Nenhuma reserva no período.</p>
      ) : (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">
          <div className="flex shrink-0 items-baseline gap-2">
            <span className={`text-4xl font-semibold tabular-nums ${rate > 0.2 ? "text-invalid-color" : "text-primary-gold"}`}>{Math.round(rate * 100)}%</span>
            <span className="text-xs leading-tight text-primary-gold/50">
              das {plural(total, "reserva", "reservas")}
              <br className="hidden sm:block" /> foram canceladas
            </span>
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex h-7 w-full gap-[2px] overflow-hidden rounded-md" role="img" aria-label={`${confirmed} confirmadas e ${canceled} canceladas`}>
            {confirmed > 0 && (
              <div className="flex items-center rounded-l-md px-2 text-[11px] font-semibold text-primary-black" style={{ width: `${(confirmed / total) * 100}%`, backgroundColor: GOLD }}>
                {confirmed / total > 0.15 && confirmed}
              </div>
            )}
            {canceled > 0 && (
              <div className="flex items-center justify-end rounded-r-md px-2 text-[11px] font-semibold text-white" style={{ width: `${(canceled / total) * 100}%`, backgroundColor: CANCEL }}>
                {canceled / total > 0.12 && canceled}
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-4 text-[11px] text-primary-gold/60">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: GOLD }} /> Confirmadas: {confirmed}
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: CANCEL }} /> Canceladas: {canceled}
            </span>
          </div>
          </div>
        </div>
      )}
    </ChartCard>
  );
}

// ── Tamanho dos grupos ──

/** Uma linha por tamanho de grupo, em ordem: barra, quantidade e parcela. */
export function GroupSizeList({ reserves, since }: { reserves: ReserveType[]; since?: string }) {
  const g = useMemo(() => groupSizes(reserves), [reserves]);
  const max = Math.max(0, ...g.rows.map((r) => r.count));
  return (
    <ChartCard
      icon={<LuUsers size={14} />}
      title="Tamanho dos grupos"
      aside={since && `desde ${since}`}
      foot={g.average !== null ? `Média de ${g.average.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} pessoas por reserva. Passe o mouse numa linha para ver os códigos.` : undefined}
    >
      {g.rows.length === 0 ? (
        <p className="py-8 text-center text-xs text-primary-gold/40">Nenhuma reserva confirmada no período.</p>
      ) : (
        <ul className="gap-x-8 lg:columns-2">
          {g.rows.map((r) => (
            <li
              key={r.size}
              title={`${r.codes.slice(0, 12).map((c) => `#${c}`).join(", ")}${r.codes.length > 12 ? ` e mais ${r.codes.length - 12}` : ""}`}
              className="mb-1.5 grid break-inside-avoid grid-cols-[5.5rem_1fr_4.5rem] items-center gap-2 text-[11px]"
            >
              <span className={r.size === g.mostCommon ? "font-semibold text-primary-gold" : "text-primary-gold/60"}>{plural(r.size, "pessoa", "pessoas")}</span>
              <span className="h-3 overflow-hidden rounded-r-[4px] bg-primary-gold/[0.06]">
                <span
                  className="block h-full rounded-r-[4px]"
                  style={{ width: `${max ? Math.max(2, (r.count / max) * 100) : 0}%`, backgroundColor: r.size === g.mostCommon ? GOLD : "rgba(230,197,107,0.45)" }}
                />
              </span>
              <span className="text-right tabular-nums text-primary-gold/70">
                {r.count} <span className="text-primary-gold/35">· {Math.round(r.share * 100)}%</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </ChartCard>
  );
}

// ── O ano mês a mês ──

/** Linha das reservas confirmadas por mês, com o ano anterior em cinza para comparar. */
export function MonthlyTrend({ reserves, year, onYear }: { reserves: ReserveType[]; year: number; onYear: (y: number) => void }) {
  const thisYear = new Date().getFullYear();
  const data = useMemo(() => {
    const cur = monthlyReserveCounts(reserves, year);
    const prev = monthlyReserveCounts(reserves, year - 1);
    // Meses que ainda não chegaram ficam sem ponto (não é zero)
    const lastMonth = year === thisYear ? new Date().getMonth() : 11;
    return MONTHS.map((name, i) => ({ name, atual: i <= lastMonth ? cur[i] : null, anterior: prev[i] }));
  }, [reserves, year, thisYear]);
  const total = data.reduce((s, d) => s + (d.atual ?? 0), 0);
  const prevSame = data.reduce((s, d) => s + (d.atual === null ? 0 : d.anterior), 0);
  const delta = prevSame ? (total - prevSame) / prevSame : null;
  const hasPrev = data.some((d) => d.anterior > 0);

  return (
    <ChartCard
      icon={<LuCalendar size={14} />}
      title="Reservas por mês"
      aside={
        <>
          <button type="button" onClick={() => onYear(year - 1)} aria-label="Ano anterior" className="cursor-pointer rounded border border-primary-gold/15 px-1.5 py-0.5 text-primary-gold/40 hover:border-primary-gold/30 hover:text-primary-gold/70">
            ‹
          </button>
          <span className="min-w-[38px] px-1 text-center text-[11px] font-semibold text-primary-gold/60">{year}</span>
          <button
            type="button"
            onClick={() => onYear(Math.min(year + 1, thisYear))}
            disabled={year >= thisYear}
            aria-label="Próximo ano"
            className="cursor-pointer rounded border border-primary-gold/15 px-1.5 py-0.5 text-primary-gold/40 hover:border-primary-gold/30 hover:text-primary-gold/70 disabled:cursor-not-allowed disabled:opacity-30"
          >
            ›
          </button>
        </>
      }
    >
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-2xl font-semibold tabular-nums text-primary-gold">{total.toLocaleString("pt-BR")}</span>
        <span className="text-xs text-primary-gold/50">reservas confirmadas em {year}</span>
        {delta !== null && (
          <span className={`text-xs font-semibold ${delta >= 0 ? "text-[#7bd88f]" : "text-[#ffbd80]"}`}>
            {delta >= 0 ? "▲" : "▼"} {Math.abs(Math.round(delta * 100))}% em relação ao mesmo período de {year - 1}
          </span>
        )}
      </div>
      <div className="flex gap-4 text-[11px] text-primary-gold/60">
        <span className="flex items-center gap-1.5">
          <span className="h-[2px] w-4 rounded" style={{ backgroundColor: GOLD }} /> {year}
        </span>
        {hasPrev && (
          <span className="flex items-center gap-1.5">
            <span className="h-0 w-4 border-t-2 border-dashed" style={{ borderColor: PAST }} /> {year - 1}
          </span>
        )}
      </div>
      <ResponsiveContainer width="100%" height={200}>
        <LineChart data={data} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="rgba(230,197,107,0.07)" />
          <XAxis dataKey="name" tick={{ fill: GOLD, fontSize: 11, opacity: 0.6 }} axisLine={false} tickLine={false} />
          <YAxis tick={{ fill: GOLD, fontSize: 10, opacity: 0.4 }} axisLine={false} tickLine={false} allowDecimals={false} />
          <Tooltip
            cursor={{ stroke: "rgba(230,197,107,0.25)" }}
            content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null;
              const d = payload[0].payload as (typeof data)[number];
              return (
                <div className="rounded-lg border border-primary-gold/20 bg-primary-black px-3 py-2 text-xs text-primary-gold shadow-lg">
                  <p className="mb-0.5 font-semibold">{label}</p>
                  {d.atual !== null && (
                    <p>
                      {year}: {plural(d.atual, "reserva", "reservas")}
                    </p>
                  )}
                  {hasPrev && (
                    <p className="text-primary-gold/55">
                      {year - 1}: {plural(d.anterior, "reserva", "reservas")}
                    </p>
                  )}
                </div>
              );
            }}
          />
          {hasPrev && <Line type="monotone" dataKey="anterior" stroke={PAST} strokeWidth={2} strokeDasharray="5 4" dot={false} activeDot={{ r: 4, fill: PAST }} isAnimationActive={false} />}
          <Line
            type="monotone"
            dataKey="atual"
            stroke={GOLD}
            strokeWidth={2}
            connectNulls={false}
            dot={{ r: 4, fill: GOLD, stroke: "#1a1a1a", strokeWidth: 2 }}
            activeDot={{ r: 6, fill: GOLD, stroke: "#1a1a1a", strokeWidth: 2 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
