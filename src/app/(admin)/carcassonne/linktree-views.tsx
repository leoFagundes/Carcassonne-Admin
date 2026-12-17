"use client";

/**
 * Estatísticas → Links: acessos à página /linktree no período escolhido, os
 * cliques nos links no mesmo período e quantos cliques sai por acesso.
 * Cada aba do navegador conta 1 acesso por dia (recarregar não soma).
 * Com a subaba aberta, os números chegam ao vivo (onSnapshot na página).
 */
import { useMemo } from "react";
import { LuEye, LuMousePointerClick, LuPercent } from "react-icons/lu";
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { LinkType, LinktreeStats } from "@/types";
import { firstDay, sumInRange, viewsSeries } from "@/utils/linktree";

const GOLD = "#e6c56b";
const GOLD_DIM = "#d4af37";

const brDate = (iso: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "");
const plural = (n: number, one: string, many: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? one : many}`;

function Tile({ icon, label, value, hint }: { icon: React.ReactNode; label: string; value: string; hint?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-lg border border-primary-gold/10 bg-primary-black/30 px-3 py-2.5">
      <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-widest text-primary-gold/45">
        {icon} {label}
      </span>
      <span className="text-xl font-semibold tabular-nums text-primary-gold">{value}</span>
      {hint && <span className="text-[10px] leading-tight text-primary-gold/40">{hint}</span>}
    </div>
  );
}

export default function LinktreeViews({
  live = false,
  stats,
  failed,
  links,
  start,
  end,
}: {
  /** Escutando o banco: acessos e cliques novos aparecem sozinhos. */
  live?: boolean;
  /** null = ainda carregando. */
  stats: LinktreeStats | null;
  failed: boolean;
  links: LinkType[];
  /** Período (AAAA-MM-DD, inclusivo); start nulo = desde sempre. */
  start: string | null;
  end: string;
}) {
  const since = firstDay(stats?.viewsByDay);
  const views = sumInRange(stats?.viewsByDay, start, end);
  const series = useMemo(() => viewsSeries(stats?.viewsByDay, start, end), [stats, start, end]);
  const byMonth = series.length > 0 && series[0].key.length === 7;

  // Cliques no período; para a taxa, só os cliques desde que os acessos passaram a ser contados
  const clicks = links.reduce((sum, l) => sum + sumInRange(l.clicksByDay, start, end), 0);
  const rateFrom = since && (!start || start < since) ? since : start;
  const clicksForRate = links.reduce((sum, l) => sum + sumInRange(l.clicksByDay, rateFrom, end), 0);
  const rate = views > 0 ? Math.round((clicksForRate / views) * 100) : null;
  const max = Math.max(0, ...series.map((p) => p.views));

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-primary-gold/15 bg-secondary-black/40 p-4">
      <div className="flex items-center gap-2">
        <LuEye size={14} className="text-primary-gold/50" />
        <span className="text-[11px] font-semibold uppercase tracking-widest text-primary-gold/45">
          Acessos à página de links
        </span>
        <span className="ml-auto flex items-center gap-2">
          {since && !start && <span className="text-[10px] text-primary-gold/25">desde {brDate(since)}</span>}
          {live && !failed && stats !== null && (
            <span
              title="Acessos e cliques novos aparecem aqui sem recarregar"
              className="flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-400/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300"
            >
              <span className="relative flex h-1.5 w-1.5" aria-hidden>
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-300/70" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-300" />
              </span>
              Ao vivo
            </span>
          )}
        </span>
      </div>

      {failed ? (
        <p className="text-xs text-orange-200/80">Não foi possível ler os acessos. Confira a internet e tente de novo.</p>
      ) : stats === null ? (
        <div className="h-24 animate-pulse rounded-lg bg-primary-gold/5" />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <Tile icon={<LuEye size={11} />} label="Acessos" value={views.toLocaleString("pt-BR")} hint="Aberturas da página (cada aba do navegador conta 1 vez por dia)" />
            <Tile icon={<LuMousePointerClick size={11} />} label="Cliques" value={clicks.toLocaleString("pt-BR")} hint="Toques em qualquer link no período" />
            <Tile
              icon={<LuPercent size={11} />}
              label="Cliques por acesso"
              value={rate === null ? "—" : `${rate}%`}
              hint={rate === null ? "Aparece quando houver acesso no período" : "Cliques ÷ acessos (100% = 1 clique por acesso, em média)"}
            />
          </div>

          {stats.views === 0 ? (
            <p className="px-1 text-xs text-primary-gold/40">Nenhum acesso registrado ainda.</p>
          ) : series.length > 1 ? (
            <ResponsiveContainer width="100%" height={160}>
              <BarChart data={series} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
                <XAxis
                  dataKey="label"
                  tick={{ fill: GOLD, fontSize: 10, opacity: 0.45 }}
                  axisLine={false}
                  tickLine={false}
                  interval="preserveStartEnd"
                  minTickGap={12}
                />
                <YAxis tick={{ fill: GOLD, fontSize: 10, opacity: 0.4 }} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip
                  cursor={{ fill: "rgba(230,197,107,0.05)" }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const p = payload[0].payload as (typeof series)[number];
                    return (
                      <div className="rounded-lg border border-primary-gold/20 bg-primary-black px-3 py-2 text-xs text-primary-gold shadow-lg">
                        <p className="mb-0.5 font-semibold">{byMonth ? `Mês ${p.label}` : p.label}</p>
                        <p>{plural(p.views, "acesso", "acessos")}</p>
                      </div>
                    );
                  }}
                />
                <Bar dataKey="views" radius={[3, 3, 0, 0]}>
                  {series.map((p) => (
                    <Cell key={p.key} fill={p.views === max && max > 0 ? GOLD : GOLD_DIM + "60"} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : null}
          {stats.views > 0 && series.length > 1 && (
            <p className="px-1 text-[10px] text-primary-gold/30">{byMonth ? "Acessos por mês." : "Acessos por dia."}</p>
          )}
        </>
      )}
    </div>
  );
}
