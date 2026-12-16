"use client";

/**
 * Calendário expandido das reservas: o mês inteiro com o que tem em cada dia
 * (pessoas, reservas ativas e canceladas, freelas), a lotação, os dias
 * fechados e os próximos dias. Tocar num dia abre esse dia na página.
 * Teclado: setas andam pelos dias, PageUp/PageDown trocam o mês, Enter abre.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { LuBan, LuCalendarCheck, LuCalendarPlus, LuChevronLeft, LuChevronRight, LuStar, LuUserCheck, LuUsers, LuX } from "react-icons/lu";
import { dayInfo, EMPTY_DAY, monthGrid, monthSummary, occupancyLevel, summarizeByDay, upcomingDays, type DayInfo, type DayStats, type GridDay } from "@/utils/reserveMonth";
import type { FreelancerBookingType, GeneralConfigsType, ReserveType } from "@/types";

const WEEK_SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const WEEK_LONG = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const parseKey = (key: string) => key.split("-").map(Number) as [number, number, number];
const shiftKey = (key: string, days: number) => {
  const [y, m, d] = parseKey(key);
  const date = new Date(y, m - 1, d + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

const weekdayOf = (key: string) => {
  const [y, m, d] = parseKey(key);
  return new Date(y, m - 1, d).getDay();
};

/** Fundo do dia pela lotação (0 = vazio, 4 = lotado). */
const HEAT = ["", "bg-primary-gold/[0.04]", "bg-primary-gold/[0.08]", "bg-primary-gold/[0.14]", "bg-orange-400/[0.13]"];
const BAR = ["bg-primary-gold/40", "bg-primary-gold/55", "bg-primary-gold/75", "bg-primary-gold", "bg-orange-400"];

function describe(day: { key: string; weekday: number }, s: DayStats, info: DayInfo, capacity: number): string {
  const [, m, d] = parseKey(day.key);
  const parts = [`${WEEK_LONG[day.weekday]}, ${d} de ${MONTHS[m - 1]}`];
  if (info.closed) parts.push(info.closed.all ? `fechado${info.closed.reason ? ` (${info.closed.reason})` : ""}` : `sem reservas de mesa${info.closed.reason ? ` (${info.closed.reason})` : ""}`);
  if (info.opened) parts.push(`aberto à parte${info.opened !== "Aberto à parte" ? ` (${info.opened})` : ""}`);
  if (info.special) parts.push(info.special);
  if (s.active) parts.push(`${plural(s.people, "pessoa", "pessoas")}${capacity > 0 ? ` de ${capacity}` : ""}, ${plural(s.active, "reserva ativa", "reservas ativas")}`);
  else parts.push("nenhuma reserva ativa");
  if (s.canceled) parts.push(plural(s.canceled, "cancelada", "canceladas"));
  if (s.freelas) parts.push(`${plural(s.freelas, "freela", "freelas")}${s.freelasStandby ? ` (${s.freelasStandby} de sobreaviso)` : ""}`);
  return parts.join(" · ");
}

function OccupancyBar({ people, capacity, level }: { people: number; capacity: number; level: number }) {
  const pct = capacity > 0 ? Math.min(100, Math.round((people / capacity) * 100)) : null;
  if (pct === null && !people) return null;
  return (
    <span className="block h-1 w-full overflow-hidden rounded-full bg-primary-gold/10">
      <span className={`block h-full rounded-full ${BAR[level]}`} style={{ width: `${pct ?? [0, 30, 60, 90, 100][level]}%` }} />
    </span>
  );
}

export default function ReserveMonthCalendar({
  reserves,
  freelancers,
  configs,
  todayKey,
  selectedKey,
  onPick,
  onMonthChange,
}: {
  reserves: ReserveType[];
  freelancers: FreelancerBookingType[];
  configs: GeneralConfigsType | null;
  todayKey: string;
  /** Dia aberto na página (aparece marcado). */
  selectedKey: string;
  onPick: (year: number, month: number, day: number) => void;
  /** Mês visível (o rodapé usa para "Excluir reservas de…"). */
  onMonthChange: (year: number, month: number) => void;
}) {
  const [sy, sm] = parseKey(selectedKey);
  const [view, setView] = useState({ year: sy, month: sm });
  const [focusKey, setFocusKey] = useState(selectedKey);
  const gridRef = useRef<HTMLDivElement>(null);
  const moveFocus = useRef(false);

  const stats = useMemo(() => summarizeByDay(reserves, freelancers), [reserves, freelancers]);
  const weeks = useMemo(() => monthGrid(view.year, view.month), [view]);
  const summary = useMemo(() => monthSummary(stats, view.year, view.month), [stats, view]);
  const next = useMemo(() => upcomingDays(stats, todayKey, 7), [stats, todayKey]);
  const capacity = configs?.maxCapacityInDay ?? 0;
  const monthMax = summary.busiest?.people ?? 0;

  useEffect(() => onMonthChange(view.year, view.month), [view, onMonthChange]);

  // Foco do teclado segue o dia escolhido pelas setas
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    gridRef.current?.querySelector<HTMLButtonElement>(`[data-day="${focusKey}"]`)?.focus();
  }, [focusKey, weeks]);

  const goMonth = (delta: number, keepDay = false) => {
    const d = new Date(view.year, view.month - 1 + delta, 1);
    const year = d.getFullYear();
    const month = d.getMonth() + 1;
    setView({ year, month });
    if (keepDay) {
      const [, , day] = parseKey(focusKey);
      const last = new Date(year, month, 0).getDate();
      setFocusKey(`${year}-${String(month).padStart(2, "0")}-${String(Math.min(day, last)).padStart(2, "0")}`);
    } else {
      const [ty, tm] = parseKey(todayKey);
      setFocusKey(ty === year && tm === month ? todayKey : `${year}-${String(month).padStart(2, "0")}-01`);
    }
  };

  const goToday = () => {
    const [ty, tm] = parseKey(todayKey);
    setView({ year: ty, month: tm });
    setFocusKey(todayKey);
  };

  function onGridKey(e: React.KeyboardEvent) {
    const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    let key: string | null = null;
    if (e.key in step) key = shiftKey(focusKey, step[e.key]);
    else if (e.key === "Home") key = shiftKey(focusKey, -weekdayOf(focusKey));
    else if (e.key === "End") key = shiftKey(focusKey, 6 - weekdayOf(focusKey));
    else if (e.key === "PageUp" || e.key === "PageDown") {
      e.preventDefault();
      moveFocus.current = true;
      goMonth(e.key === "PageUp" ? -1 : 1, true);
      return;
    }
    if (!key) return;
    e.preventDefault();
    const [y, m] = parseKey(key);
    if (y !== view.year || m !== view.month) setView({ year: y, month: m });
    moveFocus.current = true;
    setFocusKey(key);
  }

  const busiestLabel = summary.busiest
    ? (() => {
        const [y, m, d] = parseKey(summary.busiest.key);
        return `${WEEK_SHORT[new Date(y, m - 1, d).getDay()].toLowerCase()} ${d}`;
      })()
    : "—";
  const monthTitle = `${MONTHS[view.month - 1][0].toUpperCase()}${MONTHS[view.month - 1].slice(1)} de ${view.year}`;
  const [ty, tm] = parseKey(todayKey);
  const isCurrentMonth = ty === view.year && tm === view.month;

  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
      {/* Mês */}
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="min-w-0 flex-1 text-2xl font-semibold text-primary-gold sm:text-3xl" aria-live="polite">
            {monthTitle}
          </h2>
          <button
            type="button"
            onClick={goToday}
            disabled={isCurrentMonth && focusKey === todayKey}
            className="h-9 cursor-pointer rounded-lg border border-primary-gold/25 px-3 text-xs font-semibold text-primary-gold/80 hover:border-primary-gold/50 hover:text-primary-gold disabled:cursor-default disabled:opacity-40"
          >
            Hoje
          </button>
          <div className="flex overflow-hidden rounded-lg border border-primary-gold/25">
            <button type="button" onClick={() => goMonth(-1)} aria-label="Mês anterior" title="Mês anterior (PageUp)" className="flex h-9 w-9 cursor-pointer items-center justify-center text-primary-gold/80 hover:bg-primary-gold/10 hover:text-primary-gold">
              <LuChevronLeft size={18} />
            </button>
            <span className="w-px bg-primary-gold/20" />
            <button type="button" onClick={() => goMonth(1)} aria-label="Próximo mês" title="Próximo mês (PageDown)" className="flex h-9 w-9 cursor-pointer items-center justify-center text-primary-gold/80 hover:bg-primary-gold/10 hover:text-primary-gold">
              <LuChevronRight size={18} />
            </button>
          </div>
        </div>

        {/* Resumo do mês */}
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label="Pessoas no mês" value={summary.people} hint={summary.daysWithReserves ? `em ${plural(summary.daysWithReserves, "dia", "dias")}` : undefined} />
          <Stat label="Reservas ativas" value={summary.active} hint={summary.canceled ? `${plural(summary.canceled, "cancelada", "canceladas")}` : undefined} hintTone="red" />
          <Stat label="Freelas" value={summary.freelas} />
          <Stat label="Dia mais cheio" value={summary.busiest ? summary.busiest.people : "—"} hint={summary.busiest ? busiestLabel : undefined} />
        </dl>

        {/* Grade */}
        <div className="overflow-hidden rounded-xl border border-primary-gold/15">
          <div className="grid grid-cols-7 border-b border-primary-gold/15 bg-primary-gold/[0.06]">
            {WEEK_SHORT.map((w, i) => (
              <div key={w} className={`py-2 text-center text-[11px] font-semibold uppercase tracking-wider ${i === 0 || i === 6 ? "text-primary-gold/80" : "text-primary-gold/55"}`}>
                <span className="sm:hidden">{w[0]}</span>
                <span className="hidden sm:inline">{w}</span>
              </div>
            ))}
          </div>
          <div ref={gridRef} role="grid" aria-label={`Reservas de ${monthTitle}`} onKeyDown={onGridKey} className="flex flex-col">
            {weeks.map((week) => (
              <div role="row" key={week[0].key} className="grid grid-cols-7 border-b border-primary-gold/10 last:border-b-0">
                {week.map((day) => (
                  <DayCell
                    key={day.key}
                    day={day}
                    stats={stats[day.key] ?? EMPTY_DAY}
                    info={dayInfo(day.key, day.weekday, configs)}
                    capacity={capacity}
                    monthMax={monthMax}
                    today={day.key === todayKey}
                    past={day.key < todayKey}
                    selected={day.key === selectedKey}
                    focusable={day.key === focusKey}
                    onFocus={() => setFocusKey(day.key)}
                    onPick={() => onPick(day.year, day.month, day.day)}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>

        {/* Legenda */}
        <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-[11px] text-primary-gold/55">
          <li className="flex items-center gap-1.5">
            <span className="h-1 w-5 rounded-full bg-primary-gold/75" /> {capacity > 0 ? `Lotação (máximo ${capacity} por dia)` : "Movimento do dia"}
          </li>
          <li className="flex items-center gap-1.5">
            <LuUsers size={12} /> Reservas ativas
          </li>
          <li className="flex items-center gap-1.5 text-red-300/80">
            <span className="h-1.5 w-1.5 rounded-full bg-red-400 sm:hidden" />
            <LuX size={12} className="hidden sm:block" /> Canceladas
          </li>
          <li className="flex items-center gap-1.5 text-sky-300/80">
            <span className="h-1.5 w-1.5 rounded-full bg-sky-400 sm:hidden" />
            <LuUserCheck size={12} className="hidden sm:block" /> Freelas
          </li>
          <li className="flex items-center gap-1.5">
            <span className="cal-closed h-3 w-4 rounded-sm border border-primary-gold/20" /> Fechado
          </li>
          <li className="flex items-center gap-1.5">
            <LuStar size={11} className="text-primary-gold" /> Data especial
          </li>
          <li className="flex items-center gap-1.5 text-emerald-300/80">
            <LuCalendarPlus size={11} /> Aberto à parte
          </li>
        </ul>
      </div>

      {/* Próximos dias */}
      <aside className="flex w-full shrink-0 flex-col gap-2 lg:sticky lg:top-0 lg:w-72">
        <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-primary-gold/60">
          <LuCalendarCheck size={14} /> Próximos 7 dias
        </p>
        <ul className="flex flex-col gap-1.5">
          {next.map((n, i) => {
            const info = dayInfo(n.key, n.weekday, configs);
            const [, m, d] = parseKey(n.key);
            const s = n.stats;
            const level = occupancyLevel(s.people, capacity, Math.max(monthMax, ...next.map((x) => x.stats.people)));
            return (
              <li key={n.key}>
                <button
                  type="button"
                  onClick={() => {
                    const [y] = parseKey(n.key);
                    onPick(y, m, d);
                  }}
                  aria-label={`Abrir ${describe(n, s, info, capacity)}`}
                  className={`flex w-full cursor-pointer flex-col gap-1.5 rounded-xl border px-3 py-2 text-left transition-colors hover:border-primary-gold/45 ${i === 0 ? "border-primary-gold/40 bg-primary-gold/[0.07]" : "border-primary-gold/12 bg-primary-black/30"}`}
                >
                  <span className="flex items-baseline gap-2">
                    <span className="min-w-0 flex-1 truncate text-sm text-primary-gold/90">
                      <strong className="font-semibold">{i === 0 ? "Hoje" : i === 1 ? "Amanhã" : WEEK_LONG[n.weekday][0].toUpperCase() + WEEK_LONG[n.weekday].slice(1)}</strong>
                      <span className="text-primary-gold/50">
                        {" "}
                        · {d}/{String(m).padStart(2, "0")}
                      </span>
                    </span>
                    {s.active > 0 ? (
                      <span className="shrink-0 text-sm font-bold tabular-nums text-primary-gold">
                        {s.people}
                        {capacity > 0 && <span className="text-xs font-normal text-primary-gold/45">/{capacity}</span>}
                        <span className="ml-1 text-[11px] font-normal text-primary-gold/55">pessoas</span>
                      </span>
                    ) : (
                      <span className="shrink-0 text-xs text-primary-gold/40">{info.closed ? (info.closed.all ? "Fechado" : "Sem reservas") : info.noReserves ? "Sem reservas" : "Nenhuma reserva"}</span>
                    )}
                  </span>
                  {s.active > 0 && <OccupancyBar people={s.people} capacity={capacity} level={level} />}
                  {(s.active > 0 || s.canceled > 0 || s.freelas > 0 || info.special || info.opened || (info.closed && s.active > 0)) && (
                    <span className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px]">
                      {s.active > 0 && (
                        <span className="flex items-center gap-1 text-primary-gold/70">
                          <LuUsers size={11} /> {plural(s.active, "reserva", "reservas")}
                        </span>
                      )}
                      {s.canceled > 0 && (
                        <span className="flex items-center gap-1 text-red-300/85">
                          <LuX size={11} /> {plural(s.canceled, "cancelada", "canceladas")}
                        </span>
                      )}
                      {s.freelas > 0 && (
                        <span className="flex items-center gap-1 text-sky-300/85">
                          <LuUserCheck size={11} /> {plural(s.freelas, "freela", "freelas")}
                          {s.freelasStandby > 0 && <span className="text-sky-300/55">({s.freelasStandby} sobreaviso)</span>}
                        </span>
                      )}
                      {info.special && (
                        <span className="flex min-w-0 items-center gap-1 text-primary-gold/80">
                          <LuStar size={11} /> <span className="truncate">{info.special}</span>
                        </span>
                      )}
                      {info.opened && (
                        <span className="flex min-w-0 items-center gap-1 text-emerald-300/85">
                          <LuCalendarPlus size={11} /> <span className="truncate">{info.opened}</span>
                        </span>
                      )}
                      {info.closed && s.active > 0 && (
                        <span className="flex items-center gap-1 text-orange-300/85">
                          <LuBan size={11} /> {info.closed.all ? "Fechado" : "Sem reservas de mesa"}
                        </span>
                      )}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </aside>
    </div>
  );
}

function Stat({ label, value, hint, hintTone }: { label: string; value: number | string; hint?: string; hintTone?: "red" }) {
  return (
    <div className="flex flex-col rounded-xl border border-primary-gold/12 bg-primary-black/30 px-3 py-2">
      <dt className="text-[11px] uppercase tracking-wider text-primary-gold/50">{label}</dt>
      <dd className="flex items-baseline gap-2">
        <span className="text-xl font-bold tabular-nums text-primary-gold">{value}</span>
        {hint && <span className={`truncate text-[11px] ${hintTone === "red" ? "text-red-300/80" : "text-primary-gold/50"}`}>{hint}</span>}
      </dd>
    </div>
  );
}

function DayCell({
  day,
  stats: s,
  info,
  capacity,
  monthMax,
  today,
  past,
  selected,
  focusable,
  onFocus,
  onPick,
}: {
  day: GridDay;
  stats: DayStats;
  info: DayInfo;
  capacity: number;
  monthMax: number;
  today: boolean;
  past: boolean;
  selected: boolean;
  focusable: boolean;
  onFocus: () => void;
  onPick: () => void;
}) {
  const level = occupancyLevel(s.people, capacity, monthMax);
  const hasReserves = s.active > 0;
  const quiet = info.closed || (info.noReserves && !hasReserves);
  return (
    <div role="gridcell" className="border-r border-primary-gold/10 last:border-r-0">
      <button
        type="button"
        data-day={day.key}
        tabIndex={focusable ? 0 : -1}
        onFocus={onFocus}
        onClick={onPick}
        aria-label={describe(day, s, info, capacity)}
        aria-current={today ? "date" : undefined}
        aria-pressed={selected}
        title={describe(day, s, info, capacity)}
        className={`group relative flex h-full min-h-16 w-full cursor-pointer flex-col gap-1 p-1 text-left transition-colors outline-none hover:bg-primary-gold/[0.09] focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-gold sm:min-h-[96px] sm:gap-1.5 sm:p-2 lg:min-h-[104px] ${
          info.closed ? "cal-closed" : quiet ? "bg-primary-black/40" : HEAT[level]
        } ${selected ? "ring-2 ring-inset ring-primary-gold/70" : ""} ${day.inMonth ? "" : "opacity-35"}`}
      >
        {/* Número do dia e marcas */}
        <span className="flex items-center gap-1">
          <span
            className={`flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs font-semibold tabular-nums sm:text-sm ${
              today ? "bg-primary-gold text-primary-black" : past ? "text-primary-gold/40" : "text-primary-gold/85"
            }`}
          >
            {day.day}
          </span>
          {info.special && <LuStar size={11} className="shrink-0 text-primary-gold" aria-hidden />}
          {info.closed && <LuBan size={11} className="shrink-0 text-orange-300/80" aria-hidden />}
          {info.opened && <LuCalendarPlus size={11} className="shrink-0 text-emerald-300/80" aria-hidden />}
          {level === 4 && <span className="ml-auto hidden rounded bg-orange-400/20 px-1 text-[9px] font-bold uppercase tracking-wide text-orange-200 sm:inline">Lotado</span>}
        </span>

        <span className={`flex min-w-0 flex-1 flex-col justify-end gap-1 ${past ? "opacity-60" : ""}`}>
          {hasReserves && (
            <>
              <span className="flex items-baseline gap-1 leading-none">
                <span className="text-sm font-bold tabular-nums text-primary-gold sm:text-xl">{s.people}</span>
                {capacity > 0 && <span className="hidden text-[11px] tabular-nums text-primary-gold/45 sm:inline">/{capacity}</span>}
                <span className="hidden text-[11px] text-primary-gold/55 lg:inline">pessoas</span>
              </span>
              <OccupancyBar people={s.people} capacity={capacity} level={level} />
            </>
          )}

          {/* Celular: pontos; telas maiores: números */}
          {(hasReserves || s.canceled > 0 || s.freelas > 0) && (
            <>
              <span className="flex items-center gap-1 sm:hidden" aria-hidden>
                {hasReserves && (
                  <span className="flex items-center gap-0.5 text-[10px] leading-none tabular-nums text-primary-gold/70">
                    <LuUsers size={9} />
                    {s.active}
                  </span>
                )}
                {s.canceled > 0 && <span className="h-1.5 w-1.5 rounded-full bg-red-400" />}
                {s.freelas > 0 && <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />}
              </span>
              <span className="hidden flex-wrap gap-x-2 gap-y-0.5 text-[11px] leading-tight tabular-nums sm:flex" aria-hidden>
                {hasReserves && (
                  <span className="flex items-center gap-0.5 text-primary-gold/70" title="Reservas ativas">
                    <LuUsers size={11} />
                    {s.active}
                  </span>
                )}
                {s.canceled > 0 && (
                  <span className="flex items-center gap-0.5 text-red-300/85" title="Canceladas">
                    <LuX size={11} />
                    {s.canceled}
                  </span>
                )}
                {s.freelas > 0 && (
                  <span className="flex items-center gap-0.5 text-sky-300/85" title="Freelas">
                    <LuUserCheck size={11} />
                    {s.freelas}
                  </span>
                )}
              </span>
            </>
          )}

          {info.closed && !hasReserves && (
            <span className="hidden truncate text-[10px] font-semibold uppercase tracking-wide text-orange-300/75 sm:block">{info.closed.all ? "Fechado" : "Sem reservas"}</span>
          )}
          {info.special && !info.closed && <span className="hidden truncate text-[10px] text-primary-gold/65 sm:block">{info.special}</span>}
          {info.opened && !info.special && <span className="hidden truncate text-[10px] text-emerald-300/75 sm:block">{info.opened}</span>}
        </span>
      </button>
    </div>
  );
}
