"use client";

import type { ReactNode } from "react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";

/** Peças comuns das abas de Estatísticas (cartão, número em destaque, rosca, barras). */

export const GOLD = "#e6c56b";
export const GOLD_DIM = "#d4af37";

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function Panel({ icon, title, children, aside }: { icon?: ReactNode; title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="bg-secondary-black/40 border border-primary-gold/15 rounded-xl p-4 flex flex-col gap-3 min-w-0">
      <div className="flex items-center gap-2">
        {icon && <span className="text-primary-gold/50">{icon}</span>}
        <span className="text-[11px] font-semibold uppercase tracking-widest text-primary-gold/45">{title}</span>
        {aside && <span className="ml-auto">{aside}</span>}
      </div>
      {children}
    </div>
  );
}

export function Kpi({ icon, label, value, sub, red }: { icon: ReactNode; label: string; value: ReactNode; sub: string; red?: boolean }) {
  return (
    <div className="flex flex-col gap-1 bg-secondary-black/40 border border-primary-gold/15 rounded-xl p-3 min-w-0">
      <div className={`flex items-center gap-1.5 text-[10px] uppercase tracking-widest ${red ? "text-invalid-color/60" : "text-primary-gold/40"}`}>
        {icon}
        {label}
      </div>
      <span className={`text-2xl font-bold truncate ${red ? "text-invalid-color" : "text-primary-gold"}`}>{value}</span>
      <span className="text-[11px] text-primary-gold/35">{sub}</span>
    </div>
  );
}

/** Rosca com legenda (valor e %) ao lado. */
export function Donut({ data, format = String }: { data: { name: string; value: number; fill: string }[]; format?: (value: number) => string }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  if (total === 0) return <p className="text-xs text-primary-gold/40 py-6 text-center">Sem dados no período.</p>;
  return (
    <div className="flex items-center gap-4">
      <ResponsiveContainer width="55%" height={170}>
        <PieChart>
          <Pie data={data} cx="50%" cy="50%" innerRadius={48} outerRadius={72} paddingAngle={3} dataKey="value" strokeWidth={0}>
            {data.map((d) => (
              <Cell key={d.name} fill={d.fill} />
            ))}
          </Pie>
          <Tooltip
            content={({ active, payload }) =>
              active && payload?.length ? (
                <div className="bg-primary-black border border-primary-gold/20 rounded-lg px-3 py-2 text-xs shadow-lg">
                  <p style={{ color: (payload[0].payload as { fill: string }).fill }} className="font-semibold">
                    {payload[0].name}: {format(Number(payload[0].value))}
                  </p>
                </div>
              ) : null
            }
          />
        </PieChart>
      </ResponsiveContainer>
      <div className="flex flex-col gap-2.5 min-w-0">
        {data.map((d) => (
          <div key={d.name} className="flex flex-col">
            <span className="flex items-center gap-2 text-xs text-primary-gold/60">
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: d.fill }} />
              {d.name}
            </span>
            <span className="ml-[18px] text-base font-bold" style={{ color: d.fill }}>
              {format(d.value)}
              <span className="ml-1.5 text-[10px] font-normal text-primary-gold/30">{Math.round((d.value / total) * 100)}%</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export const barFill = (value: number, max: number) => (value === max && max > 0 ? GOLD : GOLD_DIM + "60");


/** Dicas dos gráficos de barras: o rótulo e o valor já formatado (mais linhas opcionais). */
export function ValueTooltip({
  active,
  payload,
  label,
  format,
  extra,
}: {
  active?: boolean;
  payload?: { value: number; payload: Record<string, unknown> }[];
  label?: string;
  format: (value: number) => string;
  extra?: (row: Record<string, unknown>) => string | null;
}) {
  if (!active || !payload?.length) return null;
  const more = extra?.(payload[0].payload);
  return (
    <div className="bg-primary-black border border-primary-gold/20 rounded-lg px-3 py-2 text-xs text-primary-gold shadow-lg">
      <p className="font-semibold mb-0.5">{label}</p>
      <p>{format(payload[0].value)}</p>
      {more && <p className="text-primary-gold/50">{more}</p>}
    </div>
  );
}

/** Botões de período (um só escolhido), acessíveis por teclado. */
export function PeriodPicker<K extends string>({ options, value, onChange, note }: { options: { key: K; label: string }[]; value: K; onChange: (k: K) => void; note?: string }) {
  return (
    <div className="flex items-center gap-1.5 flex-wrap" role="radiogroup" aria-label="Período">
      {options.map(({ key, label }) => (
        <button
          key={key}
          type="button"
          role="radio"
          aria-checked={value === key}
          onClick={() => onChange(key)}
          className={`text-[10px] px-2.5 py-1 rounded-lg border transition-all cursor-pointer ${
            value === key ? "border-primary-gold/50 text-primary-gold bg-primary-gold/10" : "border-primary-gold/15 text-primary-gold/30 hover:border-primary-gold/30 hover:text-primary-gold/60"
          }`}
        >
          {label}
        </button>
      ))}
      {note && <span className="text-[10px] text-primary-gold/35 ml-auto whitespace-nowrap">{note}</span>}
    </div>
  );
}

/** Seg → Dom (dias de 0 = domingo). */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
export const WEEKDAY_SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

/** Rótulo curto de dinheiro para eixos (R$ 1,2 mil). */
export const compactBRL = (cents: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", notation: "compact", maximumFractionDigits: 1 }).format(cents / 100);

export function StatsState({ loading, error, empty }: { loading: boolean; error: string | null; empty: boolean }) {
  if (error) return <p className="text-xs text-invalid-color/80 py-6 text-center">{error}</p>;
  if (loading) return <p className="text-xs text-primary-gold/40 py-6 text-center">Carregando…</p>;
  if (empty) return <p className="text-xs text-primary-gold/40 py-6 text-center">Sem movimento no período.</p>;
  return null;
}
