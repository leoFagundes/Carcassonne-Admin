"use client";

import { GeneralConfigsType, ReserveType } from "@/types";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  LuCalendarCog,
  LuCalendarPlus,
  LuMinus,
  LuPartyPopper,
  LuPlus,
  LuTriangleAlert,
} from "react-icons/lu";
import { Calendar } from "@heroui/calendar";
import { today, getLocalTimeZone, CalendarDate } from "@internationalized/date";
import { useAlert } from "@/contexts/alertProvider";
import ReserveRepository from "@/services/repositories/ReserveRepository";
import GeneralConfigsRepository from "@/services/repositories/GeneralConfigsRepository ";
import { todaySP } from "@/rental/dates";
import { adminReserveWarnings, dayPeople } from "@/reserves/adminReserveWarnings";
import { bookingDateOf } from "@/reserves/dayQuery";
import { hourSP } from "@/reserves/newReserve";
import { cleanBlockedDates } from "@/utils/closedDays";
import { formatPhoneBR, mergePubInfo } from "@/utils/generalSettings";
import { daysArray } from "@/utils/patternValues";
import FormCard from "./formCard";

interface ReserveAdminFormsType {
  onClose: VoidFunction;
  reserve: ReserveType | undefined;
  type: "edit" | "add" | "";
  dateProps?: CalendarDate;
}

/** Horários de antes das configurações de reserva (usados se a lista estiver vazia). */
const FALLBACK_TIMES = ["17:00", "17:30", "18:00", "18:30", "19:00", "19:30", "20:00"];
const QUICK_PEOPLE = [2, 4, 6, 8, 10];
/** E-mail do pub de sempre: sugerido no campo de e-mail (reserva sem e-mail do cliente). */
const PUB_EMAIL = "carcassonnepub@gmail.com";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
type EmailResult = { success?: boolean; skipped?: boolean; error?: string };
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;

const fieldClass =
  "w-full rounded-lg border border-primary-gold/20 bg-primary-black/50 px-3 py-2 text-sm text-primary-gold placeholder:text-primary-gold/30 outline-none focus:border-primary-gold/50 transition-colors";
const pill = (on: boolean) =>
  `cursor-pointer rounded-full border px-3 py-1.5 text-xs font-medium tabular-nums transition-colors ${
    on
      ? "border-primary-gold bg-primary-gold text-primary-black"
      : "border-primary-gold/20 text-primary-gold/70 hover:border-primary-gold/50 hover:text-primary-gold"
  }`;

const keyOf = (d: CalendarDate) => `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;
/** Número do Brasil vira (61) 99999-9999; estrangeiro com "+" fica como foi digitado. */
const tidyPhone = (raw: string) => {
  const v = raw.trim();
  return v.startsWith("+") && !v.replace(/\s/g, "").startsWith("+55") ? v : formatPhoneBR(v);
};
const brDate = (d: CalendarDate) => `${String(d.day).padStart(2, "0")}/${String(d.month).padStart(2, "0")}/${d.year}`;

function Section({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-widest text-primary-gold/55">{title}</span>
        {hint && <span className="text-[11px] text-primary-gold/40">{hint}</span>}
      </div>
      {children}
    </section>
  );
}

function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-[11px] text-primary-gold/60">{label}</span>
      {children}
      {hint && <span className="text-[11px] leading-snug text-primary-gold/40">{hint}</span>}
    </label>
  );
}

export default function ReserveAdminForms({ onClose, reserve, type, dateProps }: ReserveAdminFormsType) {
  const isEdit = type === "edit" && !!reserve;
  const [date, setDate] = useState<CalendarDate>(() => {
    if (isEdit) {
      const { year, month, day } = reserve.bookingDate;
      const [y, m, d] = [Number(year), Number(month), Number(day)];
      if (y && m && d) return new CalendarDate(y, m, d);
    }
    return dateProps ?? today(getLocalTimeZone());
  });
  const [submitting, setSubmitting] = useState(false);
  const { addAlert } = useAlert();
  const nameRef = useRef<HTMLInputElement>(null);

  const [localReserve, setLocalReserve] = useState<ReserveType>(() =>
    isEdit
      ? reserve
      : {
          name: "",
          code: "",
          bookingDate: bookingDateOf(date.year, date.month, date.day),
          time: "",
          phone: "",
          email: "",
          observation: "",
          adults: 0,
          childs: 0,
          status: "confirmed",
          table: "",
        },
  );
  const set = (patch: Partial<ReserveType>) => setLocalReserve((prev) => ({ ...prev, ...patch }));
  const people = (localReserve.adults || 0) + (localReserve.childs || 0);
  // Só o total de pessoas é editado aqui; crianças antigas entram no total.
  const setPeople = (n: number) => set({ adults: Math.max(0, Math.min(999, Math.round(n) || 0)), childs: 0 });

  // Regras do site (horários, lotação, dias fechados) e as reservas do dia, para os avisos.
  const [configs, setConfigs] = useState<GeneralConfigsType | null>(null);
  const [dayReserves, setDayReserves] = useState<(ReserveType & { id: string })[] | null>(null);
  useEffect(() => {
    GeneralConfigsRepository.get()
      .then((c) => setConfigs(c ?? null))
      .catch((error) => console.error(error));
  }, []);
  useEffect(() => {
    let alive = true;
    setDayReserves(null);
    ReserveRepository.getByDate(new Date(date.year, date.month - 1, date.day)).then((list) => {
      if (alive) setDayReserves(list);
    });
    return () => {
      alive = false;
    };
  }, [date]);

  useEffect(() => {
    if (type !== "edit") {
      ReserveRepository.generateUniqueCode()
        .then((code) => setLocalReserve((prev) => ({ ...prev, code })))
        // Se falhar (rede), o código é gerado de novo na hora de criar.
        .catch((error) => console.error(error));
    }
  }, [type]);

  // Sugestões do campo de e-mail: o do pub (o de sempre e o de Configurações → Geral).
  const pubEmails = [...new Set([PUB_EMAIL, mergePubInfo(configs?.pubInfo).email].filter((e) => EMAIL_RE.test(e)))];
  const times = configs?.enabledTimes?.length ? [...configs.enabledTimes].sort() : FALLBACK_TIMES;
  const customTime = !!localReserve.time && !times.includes(localReserve.time);
  const dateKey = keyOf(date);
  const todayKey = todaySP();
  const closed = cleanBlockedDates(configs?.blockedDates).find((entry) => entry.date === dateKey);
  const special = (configs?.specialDates ?? []).find((entry) => entry.date === dateKey);
  const capacity = configs?.maxCapacityInDay ?? 0;
  const taken = dayReserves ? dayPeople(dayReserves, isEdit ? localReserve.id : undefined) : null;
  const activeCount = dayReserves
    ? dayReserves.filter((r) => r.status === "confirmed" && (!isEdit || r.id !== localReserve.id)).length
    : 0;

  const warnings = useMemo(
    () =>
      adminReserveWarnings({
        date: dateKey,
        time: localReserve.time,
        people,
        phone: localReserve.phone,
        editingId: isEdit ? localReserve.id : undefined,
        configs,
        dayReserves: dayReserves ?? [],
        today: todayKey,
        hour: hourSP(),
      }),
    [dateKey, localReserve.time, people, localReserve.phone, localReserve.id, isEdit, configs, dayReserves, todayKey],
  );

  const chooseDate = (d: CalendarDate) => {
    setDate(d);
    set({ bookingDate: bookingDateOf(d.year, d.month, d.day) });
  };

  const isReserveFormValid = () => {
    if (!localReserve.time.trim() || !HM.test(localReserve.time.trim())) {
      addAlert("Escolha o horário da reserva.");
      return false;
    }
    if (people <= 0) {
      addAlert("Informe quantas pessoas vêm.");
      return false;
    }
    if (!localReserve.name.trim()) {
      addAlert("O nome é obrigatório.");
      nameRef.current?.focus();
      return false;
    }
    if (!localReserve.phone.trim()) {
      addAlert("O telefone é obrigatório.");
      return false;
    }
    const email = localReserve.email.trim();
    if (email && !EMAIL_RE.test(email)) {
      addAlert("O e-mail parece incompleto. Corrija ou deixe em branco.");
      return false;
    }
    return true;
  };

  const cleaned = (): ReserveType => ({
    ...localReserve,
    name: localReserve.name.trim(),
    phone: tidyPhone(localReserve.phone),
    email: localReserve.email.trim(),
    time: localReserve.time.trim(),
    observation: (localReserve.observation ?? "").trim(),
    table: (localReserve.table ?? "").trim(),
  });

  async function handleCreateReserve() {
    if (!isReserveFormValid() || submitting) return;

    setSubmitting(true);
    try {
      // Nunca criar reserva sem código: sem ele o cliente não consegue cancelar depois.
      let code = localReserve.code;
      if (!code) {
        try {
          code = await ReserveRepository.generateUniqueCode();
          set({ code });
        } catch (error) {
          console.error(error);
          addAlert("Não foi possível gerar o código da reserva. Confira a conexão e tente novamente.");
          return;
        }
      }
      const reserveToSave = { ...cleaned(), code };

      const created = await ReserveRepository.create(reserveToSave);
      if (!created) {
        addAlert("Não foi possível criar a reserva. Confira a conexão e tente novamente.");
        return;
      }

      const props = {
        name: reserveToSave.name,
        code: reserveToSave.code,
        bookingDate: reserveToSave.bookingDate,
        time: reserveToSave.time,
        adults: reserveToSave.adults,
        childs: reserveToSave.childs,
      };
      const send = (body: object) =>
        fetch("/api/send-email", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
          .then((res) => res.json() as Promise<EmailResult>)
          .catch((): EmailResult => ({ success: false, error: "sem conexão" }));

      // Sem e-mail, o cliente não recebe nada; o aviso da equipe sai sempre.
      const [client, staff] = await Promise.all([
        reserveToSave.email ? send({ to: reserveToSave.email, props, template: "client" }) : Promise.resolve(null),
        send({
          subject: "Nova reserva recebida - Carcassonne Pub",
          props: { ...props, email: reserveToSave.email, phone: reserveToSave.phone, observation: reserveToSave.observation },
          template: "staff",
        }),
      ]);

      const parts = [`Reserva de ${reserveToSave.name} criada.`];
      if (!client) parts.push("Sem e-mail: o cliente não recebe a confirmação por e-mail.");
      else if (client.success && !client.skipped) parts.push("Confirmação enviada por e-mail.");
      else if (!client.success) parts.push(`O e-mail ao cliente não saiu (${client.error ?? "erro"}).`);
      if (!staff.success) parts.push(`O aviso à equipe não saiu (${staff.error ?? "erro"}).`);
      addAlert(parts.join(" "));

      onClose();
    } catch (error) {
      addAlert("Erro ao criar a reserva.");
      console.error(error);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleEditReserve() {
    if (!isReserveFormValid() || submitting) return;
    if (!localReserve.id) {
      addAlert("Reserva não encontrada para edição. Recarregue a página e tente novamente.");
      return;
    }

    setSubmitting(true);
    try {
      await ReserveRepository.update(localReserve.id, cleaned());
      addAlert(`Reserva de ${localReserve.name.trim()} salva.`);
      onClose();
    } catch (error) {
      addAlert("Erro ao salvar esta reserva.");
      console.error(error);
    } finally {
      setSubmitting(false);
    }
  }

  const submit = isEdit ? handleEditReserve : handleCreateReserve;
  const onFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    submit();
  };

  const weekday = daysArray[new Date(date.year, date.month - 1, date.day).getDay()];
  const summary = [
    `${weekday.slice(0, 3)}, ${String(date.day).padStart(2, "0")}/${String(date.month).padStart(2, "0")}`,
    localReserve.time || null,
    people > 0 ? `${people} ${people === 1 ? "pessoa" : "pessoas"}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const pct = capacity > 0 && taken !== null ? Math.min(100, Math.round(((taken + people) / capacity) * 100)) : 0;
  const over = capacity > 0 && taken !== null && taken + people > capacity;

  return (
    <FormCard
      title={isEdit ? "Editar reserva" : "Nova reserva"}
      subtitle={isEdit ? `Reserva #${localReserve.code} de ${localReserve.name}` : "Reserva feita por telefone, WhatsApp ou no balcão"}
      icon={isEdit ? <LuCalendarCog size={18} /> : <LuCalendarPlus size={18} />}
      onClose={onClose}
      maxWidth="sm:max-w-[920px]"
      onSubmit={submit}
      submitLabel={isEdit ? "Salvar alterações" : warnings.length ? "Criar mesmo assim" : "Criar reserva"}
      loading={submitting}
      footerNote={
        <span className="flex items-center gap-1.5 truncate text-xs text-primary-gold/60">
          {warnings.length > 0 && <LuTriangleAlert size={13} className="shrink-0 text-orange-300/90" />}
          {summary}
        </span>
      }
    >
      <form onSubmit={onFormSubmit} className="grid grid-cols-1 gap-6 py-2 text-primary-gold md:grid-cols-[minmax(0,290px)_minmax(0,1fr)]">
        {/* Data */}
        <div className="flex flex-col items-center gap-3">
          <Calendar
            aria-label="Data da reserva"
            value={date}
            onChange={chooseDate}
            className="bg-secondary-black/30 shadow-card-light"
            classNames={{
              cell: "text-primary-gold",
              cellButton:
                "hover:bg-dark-black cursor-pointer data-[selected=true]:bg-primary-gold data-[selected=true]:text-primary-black data-[selected=true]:font-semibold data-[outside-month=true]:text-gray-400",
              header: "bg-transparent ",
              title: "text-primary-gold font-bold",
              gridHeaderCell: "text-primary-gold font-semibold",
              prevButton: "text-primary-gold hover:text-secondary-gold",
              nextButton: "text-primary-gold hover:text-secondary-gold",
              errorMessage: "text-primary-gold text-sm italic",
            }}
          />
          <div className="flex w-full flex-col gap-2 rounded-xl border border-primary-gold/10 bg-primary-black/30 p-3">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-sm font-semibold">
                {weekday}, {brDate(date)}
              </span>
              {dateKey === todayKey && <span className="text-[11px] text-primary-gold/50">hoje</span>}
            </div>
            {closed && (
              <span className="text-xs text-orange-300/90">Dia fechado{closed.reason ? `: ${closed.reason}` : ""}</span>
            )}
            {special && (
              <span className="flex items-center gap-1.5 text-xs text-emerald-300/80">
                <LuPartyPopper size={12} /> {special.description || "Data especial"}
              </span>
            )}
            {taken === null ? (
              <span className="text-xs text-primary-gold/40">Contando as reservas do dia...</span>
            ) : (
              <div className="flex flex-col gap-1">
                <span className="text-xs text-primary-gold/65">
                  {activeCount} {activeCount === 1 ? "reserva" : "reservas"} · {taken} {taken === 1 ? "pessoa" : "pessoas"}
                  {capacity > 0 && ` de ${capacity}`}
                  {people > 0 && <span className="text-primary-gold/45"> (+{people} desta)</span>}
                </span>
                {capacity > 0 && (
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-primary-gold/10" aria-hidden="true">
                    <div
                      className={`h-full rounded-full transition-all ${over ? "bg-invalid-color" : pct >= 80 ? "bg-orange-300" : "bg-primary-gold/70"}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Dados */}
        <div className="flex min-w-0 flex-col gap-5">
          <Section title="Horário">
            <div role="group" aria-label="Horário" className="flex flex-wrap items-center gap-1.5">
              {times.map((t) => (
                <button key={t} type="button" aria-pressed={localReserve.time === t} onClick={() => set({ time: t })} className={pill(localReserve.time === t)}>
                  {t}
                </button>
              ))}
              <input
                type="time"
                value={customTime ? localReserve.time : ""}
                onChange={(e) => set({ time: e.target.value })}
                aria-label="Outro horário"
                title="Outro horário"
                className={`rounded-full border bg-primary-black/50 px-3 py-1 text-xs tabular-nums outline-none transition-colors ${
                  customTime ? "border-primary-gold text-primary-gold" : "border-primary-gold/20 text-primary-gold/50 focus:border-primary-gold/50"
                }`}
              />
            </div>
          </Section>

          <Section title="Pessoas">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center overflow-hidden rounded-lg border border-primary-gold/20 bg-primary-black/50">
                <button type="button" onClick={() => setPeople(people - 1)} aria-label="Uma pessoa a menos" className="px-3 py-2 text-primary-gold/70 transition-colors hover:bg-primary-gold/10 hover:text-primary-gold cursor-pointer">
                  <LuMinus size={14} />
                </button>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  value={people || ""}
                  placeholder="0"
                  onChange={(e) => setPeople(Number(e.target.value))}
                  aria-label="Quantidade de pessoas"
                  className="w-14 bg-transparent text-center text-sm font-semibold tabular-nums text-primary-gold outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                />
                <button type="button" onClick={() => setPeople(people + 1)} aria-label="Uma pessoa a mais" className="px-3 py-2 text-primary-gold/70 transition-colors hover:bg-primary-gold/10 hover:text-primary-gold cursor-pointer">
                  <LuPlus size={14} />
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_PEOPLE.map((n) => (
                  <button key={n} type="button" aria-pressed={people === n} onClick={() => setPeople(n)} className={pill(people === n)}>
                    {n}
                  </button>
                ))}
              </div>
            </div>
          </Section>

          <Section title="Cliente">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Field label="Nome">
                  <input
                    ref={nameRef}
                    autoFocus={!isEdit}
                    value={localReserve.name}
                    onChange={(e) => set({ name: e.target.value })}
                    placeholder="Nome do cliente"
                    autoComplete="off"
                    className={fieldClass}
                  />
                </Field>
              </div>
              <Field label="Telefone (WhatsApp)">
                <input
                  type="tel"
                  inputMode="tel"
                  value={localReserve.phone}
                  onChange={(e) => set({ phone: e.target.value })}
                  onBlur={() => set({ phone: tidyPhone(localReserve.phone) })}
                  placeholder="(61) 99999-9999"
                  autoComplete="off"
                  className={fieldClass}
                />
              </Field>
              <Field
                label="E-mail (opcional)"
                hint={
                  localReserve.email.trim() ? (
                    pubEmails.includes(localReserve.email.trim()) ? "A confirmação vai para a caixa do pub." : undefined
                  ) : (
                    <>
                      Sem e-mail, o cliente não recebe a confirmação por e-mail.{" "}
                      <button
                        type="button"
                        onClick={() => set({ email: pubEmails[0] })}
                        className="cursor-pointer text-primary-gold/70 underline underline-offset-2 hover:text-primary-gold"
                      >
                        Usar o e-mail do pub
                      </button>
                    </>
                  )
                }
              >
                <input
                  type="email"
                  inputMode="email"
                  list="reserve-pub-emails"
                  value={localReserve.email}
                  onChange={(e) => set({ email: e.target.value })}
                  placeholder="email@exemplo.com"
                  autoComplete="off"
                  className={fieldClass}
                />
                <datalist id="reserve-pub-emails">
                  {pubEmails.map((e) => (
                    <option key={e} value={e} />
                  ))}
                </datalist>
              </Field>
            </div>
          </Section>

          <Section title="Detalhes" hint="opcional">
            <div className="grid grid-cols-[90px_minmax(0,1fr)] gap-3">
              <Field label="Mesa">
                <input value={localReserve.table || ""} onChange={(e) => set({ table: e.target.value })} placeholder="-" className={fieldClass} />
              </Field>
              <Field label="Observação">
                <textarea
                  rows={2}
                  value={localReserve.observation || ""}
                  onChange={(e) => set({ observation: e.target.value })}
                  placeholder="Ex.: aniversário, cadeira de bebê"
                  className={`${fieldClass} resize-y`}
                />
              </Field>
            </div>
          </Section>

          {warnings.length > 0 && (
            <div role="status" className="flex flex-col gap-1.5 rounded-xl border border-orange-300/25 bg-orange-300/[0.06] p-3">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-orange-200/90">
                <LuTriangleAlert size={13} /> {warnings.length === 1 ? "Um aviso" : `${warnings.length} avisos`}
                <span className="font-normal text-orange-200/55">· o admin pode criar mesmo assim</span>
              </span>
              <ul className="flex flex-col gap-1 pl-5 text-xs leading-snug text-orange-100/75 list-disc">
                {warnings.map((w) => (
                  <li key={w.id}>{w.text}</li>
                ))}
              </ul>
            </div>
          )}
          {/* Enter em qualquer campo cria/salva */}
          <button type="submit" className="sr-only" aria-hidden="true" tabIndex={-1} />
        </div>
      </form>
    </FormCard>
  );
}
