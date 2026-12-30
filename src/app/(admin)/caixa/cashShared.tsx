"use client";

import { useEffect, useState, type ReactNode } from "react";
import { LuChevronLeft, LuChevronRight, LuInfo } from "react-icons/lu";
import Tooltip from "@/components/Tooltip";
import CashRepository from "@/services/repositories/CashRepository";
import DayAttendanceRepository from "@/services/repositories/DayAttendanceRepository";
import ReserveRepository from "@/services/repositories/ReserveRepository";
import { reservedPeopleByDay } from "@/utils/attendance";
import { DEFAULT_CASH_SETTINGS } from "@/caixa/defaults";
import { monthLabel, shiftMonth, WEEKDAY_SHORT } from "@/caixa/dates";
import type { CashDay, CashManagerBonus, CashMonth, CashSettings } from "@/caixa/types";
import { formatBRL } from "@/rental/money";
import { weekdayOf } from "@/rental/dates";
import type { Conta } from "@/pedidos/contas";
import { workdayDate } from "@/pedidos/workday";
import { subscribeContasOfDay } from "@/services/repositories/ContaRepository";
import { subscribeOpenComandas } from "@/services/repositories/ComandaRepository";

// Peças comuns das abas do Caixa: dados ao vivo do banco, cartões e seletor de mês.

export const brl = formatBRL;

/** "2026-11-04" → "qua, 04/11". */
export function dayLabel(date: string, withYear = false): string {
  const [y, m, d] = date.split("-");
  return `${WEEKDAY_SHORT[weekdayOf(date)]}, ${d}/${m}${withYear ? `/${y}` : ""}`;
}

/** Data e hora curtas em Brasília (para "fechado por… em…"). */
export function stampLabel(ms: number): string {
  return new Date(ms).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

type Live<T> = { data: T; loading: boolean; error: boolean };

export function useCashSettings(): Live<CashSettings> {
  const [state, setState] = useState<Live<CashSettings>>({ data: DEFAULT_CASH_SETTINGS, loading: true, error: false });
  useEffect(
    () =>
      CashRepository.subscribeSettings(
        (data) => setState({ data, loading: false, error: false }),
        () => setState((s) => ({ ...s, loading: false, error: true })),
      ),
    [],
  );
  return state;
}

/**
 * Público já gravado por dia (dayAttendance): o Caixa grava ali os Clientes de
 * cada fechamento, para o gráfico de Estatísticas. Dias antigos podem ter um
 * número anotado em Reservas antes de o campo passar para o Caixa.
 */
export function useMonthAttendance(ym: string): Live<Map<string, number>> {
  const [state, setState] = useState<Live<Map<string, number>> & { ym: string }>({ data: new Map(), loading: true, error: false, ym });
  useEffect(
    () =>
      DayAttendanceRepository.subscribeMonth(
        ym,
        (data) => setState({ data, loading: false, error: false, ym }),
        // Sem o público, o Caixa segue com o número salvo no próprio dia
        () => setState({ data: new Map(), loading: false, error: true, ym }),
      ),
    [ym],
  );
  return state.ym === ym ? state : { data: new Map(), loading: true, error: false };
}

/** Pessoas das reservas confirmadas de cada dia do mês (ponto de partida de Clientes). */
export function useMonthReservedPeople(ym: string): Live<Map<string, number>> {
  const [state, setState] = useState<Live<Map<string, number>> & { ym: string }>({ data: new Map(), loading: true, error: false, ym });
  useEffect(() => {
    let alive = true;
    ReserveRepository.getByMonth(Number(ym.slice(0, 4)), Number(ym.slice(5, 7))).then((reserves) => {
      if (alive) setState({ data: reservedPeopleByDay(reserves), loading: false, error: false, ym });
    });
    return () => {
      alive = false;
    };
  }, [ym]);
  return state.ym === ym ? state : { data: new Map(), loading: true, error: false };
}

/** Dias fechados do mês. */
export function useMonthDays(ym: string): Live<CashDay[]> {
  const [state, setState] = useState<Live<CashDay[]> & { ym: string }>({ data: [], loading: true, error: false, ym });
  useEffect(
    () =>
      CashRepository.subscribeMonthDays(
        ym,
        (data) => setState({ data, loading: false, error: false, ym }),
        () => setState({ data: [], loading: false, error: true, ym }),
      ),
    [ym],
  );
  // Trocou de mês e o novo ainda não chegou: não mostra os dias do anterior
  return state.ym === ym ? state : { data: [], loading: true, error: false };
}

/** Regra geral do bônus do gerente (null = nunca salva). */
export function useManagerBonusRule(): Live<CashManagerBonus | null> {
  const [state, setState] = useState<Live<CashManagerBonus | null>>({ data: null, loading: true, error: false });
  useEffect(
    () =>
      CashRepository.subscribeManagerBonus(
        (data) => setState({ data, loading: false, error: false }),
        () => setState({ data: null, loading: false, error: true }),
      ),
    [],
  );
  return state;
}

/**
 * Contas de Pedidos de um dia de trabalho, ao vivo (Caixa → Fechar dia): para
 * trazer os valores e conferir com o que foi salvo, em qualquer aparelho e
 * qualquer dia. `open`: comandas desse dia ainda abertas. Sem permissão de ler
 * as contas (Pedidos → Fechar conta ou Caixa → Lançar), fica null.
 */
export function usePedidosDay(date: string, enabled: boolean): Live<{ contas: Conta[]; open: number } | null> {
  const [state, setState] = useState<{ date: string; contas: Conta[] | null; open: number; error: boolean }>({ date, contas: null, open: 0, error: false });
  useEffect(() => {
    if (!enabled) return;
    setState({ date, contas: null, open: 0, error: false });
    const offContas = subscribeContasOfDay(
      date,
      (contas) => setState((s) => (s.date === date ? { ...s, contas, error: false } : s)),
      (e) => {
        console.error("Erro ao ler as contas de Pedidos:", e);
        setState((s) => (s.date === date ? { ...s, error: true } : s));
      },
    );
    // Comandas abertas desse dia (o que elas vão pagar ainda não está nas contas)
    const offOpen = subscribeOpenComandas(
      (list) => setState((s) => (s.date === date ? { ...s, open: list.filter((c) => c.openedAt !== null && workdayDate(c.openedAt) === date).length } : s)),
      (e) => console.warn("Sem as comandas abertas de Pedidos:", e),
    );
    return () => {
      offContas();
      offOpen();
    };
  }, [date, enabled]);
  if (!enabled) return { data: null, loading: false, error: false };
  const current = state.date === date;
  return { data: current && state.contas ? { contas: state.contas, open: state.open } : null, loading: !current || (state.contas === null && !state.error), error: current && state.error };
}

export function useCashMonth(ym: string): Live<CashMonth> {
  const [state, setState] = useState<Live<CashMonth> & { ym: string }>({ data: {}, loading: true, error: false, ym });
  useEffect(
    () =>
      CashRepository.subscribeMonth(
        ym,
        (data) => setState({ data, loading: false, error: false, ym }),
        () => setState({ data: {}, loading: false, error: true, ym }),
      ),
    [ym],
  );
  return state.ym === ym ? state : { data: {}, loading: true, error: false };
}

/** Mês anterior / seguinte, sem passar do mês atual. */
export function MonthPicker({ value, onChange, max }: { value: string; onChange: (ym: string) => void; max: string }) {
  const btn =
    "flex h-8 w-8 items-center justify-center rounded-lg border border-primary-gold/20 text-primary-gold/60 transition-colors hover:border-primary-gold/50 hover:text-primary-gold disabled:pointer-events-none disabled:opacity-30 cursor-pointer";
  return (
    <div className="flex items-center gap-2">
      <button type="button" className={btn} onClick={() => onChange(shiftMonth(value, -1))} aria-label="Mês anterior">
        <LuChevronLeft size={16} />
      </button>
      <span className="min-w-[150px] text-center text-sm font-semibold text-primary-gold first-letter:uppercase">{monthLabel(value)}</span>
      <button
        type="button"
        className={btn}
        onClick={() => onChange(shiftMonth(value, 1))}
        disabled={value >= max}
        aria-label="Próximo mês"
      >
        <LuChevronRight size={16} />
      </button>
    </div>
  );
}

/** Ícone "i": passar o mouse (ou tocar, no celular) mostra uma explicação curta. */
export function InfoTip({ text, label = "O que é isso?" }: { text: ReactNode; label?: string }) {
  return (
    <Tooltip content={text} textWrap direction="top" className="inline-flex shrink-0">
      <span
        tabIndex={0}
        aria-label={label}
        className="inline-flex h-4 w-4 cursor-help items-center justify-center rounded-full text-primary-gold/40 outline-none transition-colors hover:text-primary-gold focus-visible:text-primary-gold focus-visible:ring-1 focus-visible:ring-primary-gold/60"
      >
        <LuInfo size={12} />
      </span>
    </Tooltip>
  );
}

/** Cartão de número (valor grande, nome, uma linha de explicação e, se quiser, o "i" com a explicação completa). */
export function StatCard({
  label,
  value,
  hint,
  info,
  tone = "default",
  children,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  info?: ReactNode;
  tone?: "default" | "strong" | "warn";
  children?: ReactNode;
}) {
  const ring =
    tone === "strong"
      ? "border-primary-gold/45 bg-primary-gold/[0.07]"
      : tone === "warn"
        ? "border-[#ff9a3c]/40 bg-[#ff9a3c]/[0.06]"
        : "border-primary-gold/15 bg-secondary-black/50";
  return (
    <div className={`flex min-w-0 flex-col gap-1 rounded-2xl border p-3.5 ${ring}`}>
      <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-primary-gold/55">
        {label}
        {info && <InfoTip text={info} label={"O que é " + label + "?"} />}
      </span>
      <span className="text-lg font-semibold tabular-nums text-primary-gold sm:text-xl">{value}</span>
      {hint && <span className="text-[11px] leading-snug text-primary-gold/45">{hint}</span>}
      {children}
    </div>
  );
}

/** Aviso em faixa (mês travado, sem permissão, erro ao carregar…). */
export function Notice({ tone = "info", children }: { tone?: "info" | "warn" | "error"; children: ReactNode }) {
  const cls =
    tone === "error"
      ? "border-invalid-color/40 bg-invalid-color/10 text-invalid-color"
      : tone === "warn"
        ? "border-[#ff9a3c]/40 bg-[#ff9a3c]/[0.07] text-[#ffbd80]"
        : "border-primary-gold/20 bg-primary-gold/[0.05] text-primary-gold/75";
  return <div className={`rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed ${cls}`}>{children}</div>;
}

/** Barra de proporção (0–1). */
export function Bar({ ratio, tone = "gold" }: { ratio: number; tone?: "gold" | "green" }) {
  const pct = Math.max(0, Math.min(1, ratio)) * 100;
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-primary-gold/10">
      <div className={`h-full rounded-full ${tone === "green" ? "bg-[#7bd88f]" : "bg-primary-gold"}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Contêiner de tabela. No celular, cada tabela mostra só as colunas que cabem (`wideCol` nas outras); a rolagem lateral é a reserva. */
export function TableWrap({ children }: { children: ReactNode }) {
  return (
    <div className="w-full overflow-x-auto rounded-2xl border border-primary-gold/15 bg-secondary-black/40">
      <table className="w-full min-w-max border-collapse text-xs tabular-nums text-primary-gold/85">{children}</table>
    </div>
  );
}

/** Coluna que só aparece em tela larga. */
export const wideCol = "max-lg:hidden";

export const th = "px-2 sm:px-3 py-2 text-left text-[10px] font-semibold uppercase tracking-[0.1em] text-primary-gold/55 border-b border-primary-gold/15 whitespace-nowrap";
export const td = "px-2 sm:px-3 py-2 border-b border-primary-gold/[0.07] whitespace-nowrap";
