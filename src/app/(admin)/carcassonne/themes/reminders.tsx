"use client";

import { useState } from "react";
import {
  LuBell,
  LuBellOff,
  LuBellRing,
  LuCheck,
  LuChevronDown,
  LuRepeat,
  LuTrash2,
} from "react-icons/lu";
import { useAlert } from "@/contexts/alertProvider";
import GeneralConfigsRepository from "@/services/repositories/GeneralConfigsRepository ";
import type { SiteThemeId, SiteThemeReminder } from "@/types";
import {
  SITE_THEMES,
  daysUntilReminder,
  describeReminderPeriod,
  isYearlyReminder,
  reminderStatus,
} from "@/utils/siteThemes";
import { CARD, SECTION_HINT, SECTION_TITLE, shortPeriod } from "./shared";

/** Situação do aviso em uma palavra, com o tom da cor e o ícone. */
function reminderLook(reminder: SiteThemeReminder, isLive: boolean, today: string) {
  const status = reminderStatus(reminder, today);
  const pendingNow = status === "active" && reminder.enabled && !isLive;
  const tone = !reminder.enabled
    ? "text-primary-gold/40 border-primary-gold/15"
    : pendingNow
      ? "text-[#ffb36b] border-[#ff9a3c]/50"
      : status === "active"
        ? "text-green-400 border-green-500/30"
        : status === "upcoming"
          ? "text-primary-gold/75 border-primary-gold/25"
          : "text-primary-gold/35 border-primary-gold/10";
  const Icon = !reminder.enabled ? LuBellOff : pendingNow ? LuBellRing : LuBell;
  const label = !reminder.enabled
    ? "silenciado"
    : pendingNow
      ? "avisando para ativar"
      : status === "active"
        ? "no período"
        : status === "upcoming"
          ? "agendado"
          : "encerrado";
  return { tone, Icon, label, pendingNow };
}

/** Selo do aviso no card do tema: período e situação. */
export function ReminderChip({ reminder, isLive, today }: { reminder: SiteThemeReminder; isLive: boolean; today: string }) {
  const { tone, Icon, label, pendingNow } = reminderLook(reminder, isLive, today);
  return (
    <span
      title={`Aviso ${describeReminderPeriod(reminder)} · ${label}`}
      className={`flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-black/70 backdrop-blur-sm border text-[10px] font-medium ${tone}`}
    >
      <Icon size={11} className={pendingNow ? "animate-pulse" : ""} />
      {shortPeriod(reminder)}
      {isYearlyReminder(reminder) && <LuRepeat size={9} className="opacity-70" />}
    </span>
  );
}

const FIELD_CLASS =
  "h-9 bg-primary-black border border-primary-gold/20 rounded-lg px-2.5 text-xs text-primary-gold outline-none focus:border-primary-gold/50 transition-colors";

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const pad = (n: number) => String(n).padStart(2, "0");

/** Dia e mês, sem ano (avisos que se repetem). Devolve "MM-DD", ou "" incompleto. */
function MonthDayInput({ value, onChange, label }: { value: string; onChange: (value: string) => void; label: string }) {
  const [month, setMonth] = useState(value.slice(0, 2));
  const [day, setDay] = useState(value.slice(3));

  const update = (nextMonth: string, nextDay: string) => {
    // Dia 31 num mês de 30 dias vira o último dia do mês
    const limit = nextMonth ? DAYS_IN_MONTH[Number(nextMonth) - 1] : 31;
    const fixedDay = nextDay && Number(nextDay) > limit ? pad(limit) : nextDay;
    setMonth(nextMonth);
    setDay(fixedDay);
    onChange(nextMonth && fixedDay ? `${nextMonth}-${fixedDay}` : "");
  };

  return (
    <div className="flex gap-1.5">
      <select aria-label={`${label}: dia`} value={day} onChange={(e) => update(month, e.target.value)} className={`${FIELD_CLASS} cursor-pointer`}>
        <option value="">dia</option>
        {Array.from({ length: month ? DAYS_IN_MONTH[Number(month) - 1] : 31 }, (_, i) => (
          <option key={i} value={pad(i + 1)}>
            {i + 1}
          </option>
        ))}
      </select>
      <select aria-label={`${label}: mês`} value={month} onChange={(e) => update(e.target.value, day)} className={`${FIELD_CLASS} cursor-pointer`}>
        <option value="">mês</option>
        {MONTHS.map((name, i) => (
          <option key={name} value={pad(i + 1)}>
            {name}
          </option>
        ))}
      </select>
    </div>
  );
}

function Switch({ on, label, onClick, disabled }: { on: boolean; label: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={onClick}
      disabled={disabled}
      className="flex items-center gap-2 text-xs text-primary-gold/70 hover:text-primary-gold transition-colors cursor-pointer disabled:opacity-40"
    >
      <span
        aria-hidden="true"
        className={`relative h-5 w-9 shrink-0 rounded-full border transition-colors ${on ? "border-green-500/60 bg-green-500/25" : "border-primary-gold/20 bg-primary-black/60"}`}
      >
        <span className={`absolute top-0.5 h-3.5 w-3.5 rounded-full transition-all ${on ? "left-[18px] bg-green-400" : "left-0.5 bg-primary-gold/35"}`} />
      </span>
      {label}
    </button>
  );
}

/**
 * Aviso para ativar um tema (lembrete para o admin): período de/até e
 * notificações ligadas ou silenciadas. Não muda o site, por isso é salvo na
 * hora, à parte do "Aplicar no site". Fica recolhido até ser aberto.
 */
export function ReminderSection({
  theme,
  reminder,
  isLive,
  today,
}: {
  theme: SiteThemeId;
  reminder: SiteThemeReminder | undefined;
  isLive: boolean;
  today: string;
}) {
  const { addAlert } = useAlert();
  const info = SITE_THEMES[theme];
  const look = reminder ? reminderLook(reminder, isLive, today) : null;
  // Já abre se está avisando agora (é o motivo de a pessoa estar aqui)
  const [open, setOpen] = useState(!!look?.pendingNow);
  // Por padrão o aviso se repete todo ano (só dia e mês)
  const [yearly, setYearly] = useState(reminder ? isYearlyReminder(reminder) : true);
  const [start, setStart] = useState(reminder?.start ?? "");
  const [end, setEnd] = useState(reminder?.end ?? "");
  const [busy, setBusy] = useState(false);

  const isDirty = start !== (reminder?.start ?? "") || end !== (reminder?.end ?? "");
  // Todo ano o período pode atravessar a virada (26/12 a 02/01); com ano, não
  const isValid = !!start && !!end && (yearly || start <= end);
  const wrapsYear = yearly && !!start && !!end && end < start;

  // Troca entre "todo ano" e um ano específico aproveitando as datas escolhidas
  const toggleYearly = () => {
    if (yearly) {
      const year = Number(today.slice(0, 4));
      setStart(start && `${year}-${start}`);
      setEnd(end && `${wrapsYear ? year + 1 : year}-${end}`);
    } else {
      setStart(start.slice(5));
      setEnd(end.slice(5));
    }
    setYearly(!yearly);
  };

  const save = async (next: SiteThemeReminder | null, message: string) => {
    setBusy(true);
    const ok = await GeneralConfigsRepository.setSiteThemeReminder(theme, next);
    setBusy(false);
    addAlert(ok ? message : "Não foi possível salvar o aviso. Confira a conexão e tente novamente.");
  };

  const daysUntil = reminder ? daysUntilReminder(reminder, today) : 0;
  const status = reminder ? reminderStatus(reminder, today) : null;
  const statusText = !reminder
    ? "Sem aviso configurado."
    : !reminder.enabled
      ? "Notificações silenciadas — o período continua salvo."
      : status === "active"
        ? isLive
          ? "No período, e o tema já está no ar."
          : "No período — avisando no menu lateral para ativar."
        : status === "upcoming"
          ? `Começa a avisar em ${daysUntil} dia${daysUntil !== 1 ? "s" : ""}.`
          : "Período encerrado.";

  return (
    <section className={CARD}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 p-4 text-left cursor-pointer"
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-primary-gold/20 text-primary-gold/60">
          <LuBell size={15} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className={SECTION_TITLE}>Aviso para ativar {theme === "default" ? "o visual padrão" : info.name} <span className="font-normal text-primary-gold/40">(opcional)</span></span>
          <span className="truncate text-[11px] text-primary-gold/45">
            {reminder ? `${describeReminderPeriod(reminder)} · ${look!.label}` : "Um lembrete no menu quando chegar a época do tema"}
          </span>
        </span>
        {reminder && look && (
          <span className={`hidden sm:flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-medium ${look.tone}`}>
            <look.Icon size={11} /> {look.label}
          </span>
        )}
        <LuChevronDown size={16} className={`shrink-0 text-primary-gold/50 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="flex flex-col gap-3 border-t border-primary-gold/10 p-4 pt-3">
          <p className={SECTION_HINT}>
            Entre as datas abaixo, se {theme === "default" ? "o visual padrão" : `o tema ${info.name}`} não estiver no ar, aparece um aviso no
            menu lateral e aqui na aba Temas. Época do tema: {info.season}.{" "}
            <strong className="font-semibold text-primary-gold/60">O aviso não muda o site e é salvo na hora.</strong>
          </p>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <Switch on={yearly} onClick={toggleYearly} label="Repetir todo ano" />
            {reminder && (
              <Switch
                on={reminder.enabled}
                disabled={busy}
                label={reminder.enabled ? "Notificações ligadas" : "Notificações silenciadas"}
                onClick={() =>
                  save(
                    { ...reminder, enabled: !reminder.enabled },
                    reminder.enabled ? `Notificações do tema ${info.name} silenciadas.` : `Notificações do tema ${info.name} ligadas.`,
                  )
                }
              />
            )}
          </div>
          <span className="-mt-1 text-[10.5px] text-primary-gold/35">
            {yearly ? "Só dia e mês: o aviso volta sozinho todo ano." : "Com ano: vale só para esse período (bom para Carnaval e Páscoa, que mudam de data)."}
          </span>

          <div className="flex flex-wrap items-end gap-2.5">
            <label className="flex flex-col gap-1">
              <span className="text-[10px] uppercase tracking-wider text-primary-gold/45">De</span>
              {yearly ? (
                <MonthDayInput value={start} onChange={setStart} label="Início" />
              ) : (
                <input type="date" aria-label="Início" value={start} onChange={(e) => setStart(e.target.value)} className={FIELD_CLASS} />
              )}
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[10px] uppercase tracking-wider text-primary-gold/45">Até</span>
              {yearly ? (
                <MonthDayInput value={end} onChange={setEnd} label="Fim" />
              ) : (
                <input type="date" aria-label="Fim" value={end} min={start || undefined} onChange={(e) => setEnd(e.target.value)} className={FIELD_CLASS} />
              )}
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  const next = { start, end, enabled: reminder?.enabled ?? true };
                  save(next, `Aviso do tema ${info.name}: ${describeReminderPeriod(next)}.`);
                }}
                disabled={!isDirty || !isValid || busy}
                className="flex h-9 items-center gap-1.5 px-3 rounded-lg border border-primary-gold/35 text-primary-gold/85 hover:border-primary-gold/60 hover:text-primary-gold hover:bg-primary-gold/5 text-xs font-medium transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <LuCheck size={13} /> {reminder ? "Salvar período" : "Criar aviso"}
              </button>
              {reminder && (
                <button
                  type="button"
                  onClick={() => save(null, `Aviso do tema ${info.name} removido.`)}
                  disabled={busy}
                  className="flex h-9 items-center gap-1.5 px-3 rounded-lg border border-primary-gold/15 text-primary-gold/45 hover:text-invalid-color hover:border-invalid-color/40 text-xs transition-all cursor-pointer disabled:opacity-40"
                >
                  <LuTrash2 size={13} /> Remover
                </button>
              )}
            </div>
          </div>
          {!yearly && start && end && start > end && <span className="text-[11px] text-yellow-400/90">A data final precisa ser depois da inicial.</span>}
          {wrapsYear && <span className="text-[11px] text-primary-gold/45">O período atravessa a virada do ano (termina no ano seguinte).</span>}
          <span className={`text-[11px] ${look?.pendingNow ? "text-[#ffb36b]" : "text-primary-gold/45"}`}>{statusText}</span>
        </div>
      )}
    </section>
  );
}
