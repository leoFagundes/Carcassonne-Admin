"use client";

import { useEffect, useMemo, useState } from "react";
import { LuUsers } from "react-icons/lu";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { ReserveType } from "@/types";
import DayAttendanceRepository, { type DayAttendanceType } from "@/services/repositories/DayAttendanceRepository";
import { monthlyVisitors } from "@/utils/attendance";
import { useExportSheets } from "./stats-export";

const GOLD = "#e6c56b";
/** Duas origens dos números (paleta validada para o fundo escuro). */
const FROM_CASH = "#4a9fd8";
const FROM_RESERVES = "#b8952c";

/**
 * Clientes por mês: soma o público de cada dia (Clientes do fechamento do
 * Caixa) e, nos dias sem ele, as pessoas das reservas confirmadas.
 */
export default function VisitorsChart({ reserves }: { reserves: ReserveType[] }) {
  const [attendance, setAttendance] = useState<DayAttendanceType[]>([]);
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);

  useEffect(() => {
    DayAttendanceRepository.getAll().then(setAttendance);
  }, []);

  const months = useMemo(
    () => monthlyVisitors(reserves, attendance, year).map((m) => ({ ...m, caixa: m.anotado, reservas: m.pessoas - m.anotado })),
    [reserves, attendance, year],
  );
  const total = months.reduce((s, m) => s + m.pessoas, 0);
  const noted = months.reduce((s, m) => s + m.diasAnotados, 0);
  const best = months.reduce((b, m) => (m.pessoas > b.pessoas ? m : b), months[0]);
  useExportSheets("visitantes", [
    {
      name: `Clientes por mês ${year}`,
      rows: [["Mês", "Pessoas", "De dias anotados", "Dias anotados"], ...months.map((m) => [m.name, m.pessoas, m.anotado, m.diasAnotados])],
    },
  ]);

  return (
    <div className="bg-secondary-black/40 border border-primary-gold/15 rounded-xl p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <LuUsers size={14} className="text-primary-gold/50" />
        <span className="text-[11px] font-semibold uppercase tracking-widest text-primary-gold/45">Clientes por mês</span>
        <span className="text-[10px] text-primary-gold/35">
          {total.toLocaleString("pt-BR")} em {year}
          {noted ? ` · ${noted} ${noted === 1 ? "dia anotado" : "dias anotados"}` : ""}
        </span>
        <div className="flex items-center gap-1 ml-auto">
          <button
            onClick={() => setYear((y) => y - 1)}
            aria-label="Ano anterior"
            className="text-[10px] px-1.5 py-0.5 rounded border border-primary-gold/15 text-primary-gold/40 hover:border-primary-gold/30 hover:text-primary-gold/70 transition-all cursor-pointer"
          >
            ‹
          </button>
          <span className="text-[11px] font-semibold text-primary-gold/60 px-1 min-w-[38px] text-center">{year}</span>
          <button
            onClick={() => setYear((y) => Math.min(y + 1, thisYear))}
            disabled={year >= thisYear}
            aria-label="Próximo ano"
            className="text-[10px] px-1.5 py-0.5 rounded border border-primary-gold/15 text-primary-gold/40 hover:border-primary-gold/30 hover:text-primary-gold/70 transition-all cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
          >
            ›
          </button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-primary-gold/60">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: FROM_CASH }} /> Clientes do fechamento do Caixa
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: FROM_RESERVES }} /> Pessoas das reservas (dias sem fechamento)
        </span>
        {best && best.pessoas > 0 && (
          <span className="ml-auto text-primary-gold/45">
            Melhor mês: <strong className="text-primary-gold/80">{best.name}</strong> ({best.pessoas.toLocaleString("pt-BR")})
          </span>
        )}
      </div>
      <ResponsiveContainer width="100%" height={200}>
        <BarChart data={months} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="rgba(230,197,107,0.07)" />
          <XAxis dataKey="name" tick={{ fill: GOLD, fontSize: 11, opacity: 0.6 }} axisLine={false} tickLine={false} />
          <YAxis tick={{ fill: GOLD, fontSize: 10, opacity: 0.4 }} axisLine={false} tickLine={false} allowDecimals={false} />
          <Tooltip
            cursor={{ fill: "rgba(230,197,107,0.05)" }}
            content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null;
              const m = payload[0].payload as (typeof months)[number];
              return (
                <div className="bg-primary-black border border-primary-gold/20 rounded-lg px-3 py-2 text-xs text-primary-gold shadow-lg">
                  <p className="font-semibold mb-0.5">{label}</p>
                  <p>{m.pessoas.toLocaleString("pt-BR")} pessoas</p>
                  {m.caixa > 0 && (
                    <p className="text-primary-gold/60">
                      Caixa: {m.caixa.toLocaleString("pt-BR")} em {m.diasAnotados} {m.diasAnotados === 1 ? "dia" : "dias"}
                    </p>
                  )}
                  {m.reservas > 0 && <p className="text-primary-gold/60">Reservas: {m.reservas.toLocaleString("pt-BR")}</p>}
                </div>
              );
            }}
          />
          {/* Traço da cor do fundo: separa as duas partes da coluna */}
          <Bar dataKey="caixa" stackId="p" fill={FROM_CASH} stroke="#1a1a1a" strokeWidth={2} isAnimationActive={false} />
          <Bar dataKey="reservas" stackId="p" fill={FROM_RESERVES} stroke="#1a1a1a" strokeWidth={2} radius={[4, 4, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
      <p className="text-[10px] text-primary-gold/35">
        Dias fechados no Caixa usam o número de Clientes do fechamento, que inclui quem veio sem reserva. Os outros dias
        contam as pessoas das reservas confirmadas.
      </p>
    </div>
  );
}
