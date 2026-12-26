"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  LuCalendarCheck,
  LuCalendarDays,
  LuCalendarOff,
  LuClock,
  LuMessageCircle,
  LuUserPen,
  LuPartyPopper,
  LuPlus,
  LuTrash,
  LuUsers,
  LuX,
} from "react-icons/lu";
import Checkbox from "@/components/checkbox";
import Input from "@/components/input";
import { useAlert } from "@/contexts/alertProvider";
import GeneralConfigsRepository from "@/services/repositories/GeneralConfigsRepository ";
import type { GeneralConfigsType } from "@/types";
import { todaySP } from "@/rental/dates";
import { daysArray } from "@/utils/patternValues";
import { cleanOpenDates, upcomingBlocked } from "@/utils/closedDays";
import { AlsoInNote, SettingsPanel, useGeneralConfigSection, type AlsoIn } from "./settings-ui";
import { SettingsAnchor, SettingsBlock, SettingsLayout, type SettingsNavSection } from "./settings-layout";
import { CLOSED_DAYS_HREF } from "./closed-days-settings";
import ReserveWhatsappSettings from "./reserve-whatsapp-settings";
import ClientEditSettings from "./client-edit-settings";

// Configurações de reserva: em Configurações → Reservas e na engrenagem da
// página Reservas (numa janela). Cada quadro carrega e salva só os próprios campos.

const smallInput =
  "bg-primary-black/50 border border-primary-gold/20 rounded-lg px-3 py-1.5 text-xs text-primary-gold outline-none focus:border-primary-gold/40 transition-colors";
const addButton =
  "flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-primary-gold/30 text-primary-gold/80 text-xs font-medium hover:border-primary-gold/60 hover:text-primary-gold hover:bg-primary-gold/5 transition-all cursor-pointer shrink-0";
const numberWidth = "!w-full !max-w-none !min-w-0";

const Loading = ({ what }: { what: string }) => <p className="px-1 text-xs text-primary-gold/50">Carregando {what}...</p>;

const brDate = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}`;

// ---------- Agenda ----------

const TIMES_FIELDS = ["enabledTimes"] as const satisfies readonly (keyof GeneralConfigsType)[];
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;

function TimesSettings() {
  const { addAlert } = useAlert();
  const s = useGeneralConfigSection(TIMES_FIELDS);
  const [time, setTime] = useState("");

  if (!s.loaded) return <Loading what="os horários" />;

  const times = s.configs.enabledTimes ?? [];
  const add = () => {
    if (!HM.test(time)) return addAlert("Escolha um horário (ex.: 19:30).");
    if (times.includes(time)) return addAlert("Esse horário já está na lista.");
    s.set({ enabledTimes: [...times, time].sort() });
    setTime("");
  };

  return (
    <SettingsPanel
      id="horarios"
      title="Horários de reserva"
      info={
        <>
          <p>
            <strong>O que é:</strong> os horários que o cliente pode escolher ao reservar uma mesa.
          </p>
          <p>
            Não é o horário de funcionamento do pub (o do selo &quot;Aberto agora&quot;): esse fica em{" "}
            <Link href="/carcassonne?tab=ajustes&section=geral" className="underline underline-offset-2">
              Configurações → Geral
            </Link>
            .
          </p>
        </>
      }
      dirty={s.dirty}
      saving={s.saving}
      saved={s.saved}
      onSave={s.save}
    >
      <p className="-mt-3 text-xs leading-relaxed text-primary-gold/50">Os horários que aparecem para o cliente escolher.</p>
      {times.length === 0 ? (
        <p className="text-xs text-invalid-color/90">Nenhum horário: o cliente não consegue reservar.</p>
      ) : (
        <ul className="flex flex-wrap gap-1.5" aria-label="Horários de reserva">
          {times.map((t) => (
            <li
              key={t}
              className="flex items-center gap-1 rounded-full border border-primary-gold/30 bg-primary-gold/[0.06] py-1 pl-3 pr-1 text-xs font-medium tabular-nums text-primary-gold"
            >
              {t}
              <button
                type="button"
                onClick={() => s.set({ enabledTimes: times.filter((x) => x !== t) })}
                aria-label={`Tirar o horário ${t}`}
                className="rounded-full p-0.5 text-primary-gold/45 transition-colors hover:bg-invalid-color/15 hover:text-invalid-color cursor-pointer"
              >
                <LuX size={12} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="time"
          value={time}
          onChange={(e) => setTime(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
          aria-label="Novo horário"
          className={smallInput}
        />
        <button type="button" onClick={add} className={addButton}>
          <LuPlus size={13} /> Adicionar horário
        </button>
      </div>
    </SettingsPanel>
  );
}

const WEEKDAY_FIELDS = ["disabledDays"] as const satisfies readonly (keyof GeneralConfigsType)[];

function WeekdaysSettings() {
  const s = useGeneralConfigSection(WEEKDAY_FIELDS);
  if (!s.loaded) return <Loading what="os dias da semana" />;

  const off = s.configs.disabledDays ?? [];
  const toggle = (day: number) =>
    s.set({ disabledDays: off.includes(day) ? off.filter((d) => d !== day) : [...off, day].sort((a, b) => a - b) });

  return (
    <SettingsPanel
      id="dias-semana"
      title="Dias da semana com reserva"
      info={
        <>
          <p>
            <strong>O que é:</strong> os dias da semana em que o cliente pode reservar mesa pelo site. Os desmarcados
            ficam bloqueados no calendário.
          </p>
          <p>
            Para abrir só uma data de um dia desmarcado (ex.: uma segunda de feriado), use <strong>Dias abertos
            extras</strong>; para fechar uma data (feriado, evento), <strong>Dias fechados</strong>. Os dois ficam em
            Configurações → Geral.
          </p>
        </>
      }
      dirty={s.dirty}
      saving={s.saving}
      saved={s.saved}
      onSave={s.save}
    >
      <p className="-mt-3 text-xs leading-relaxed text-primary-gold/50">Toque para marcar ou desmarcar cada dia.</p>
      <div role="group" aria-label="Dias da semana com reserva" className="flex flex-wrap gap-1.5">
        {daysArray.map((name, day) => {
          const on = !off.includes(day);
          return (
            <button
              key={name}
              type="button"
              role="checkbox"
              aria-checked={on}
              onClick={() => toggle(day)}
              className={`min-w-[52px] rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                on
                  ? "border-primary-gold bg-primary-gold text-primary-black"
                  : "border-primary-gold/20 text-primary-gold/45 line-through decoration-primary-gold/30 hover:border-primary-gold/50 hover:text-primary-gold"
              }`}
            >
              {name.slice(0, 3)}
            </button>
          );
        })}
      </div>
      <p className="text-[11px] leading-relaxed text-primary-gold/45">
        {off.length === 0
          ? "Todos os dias aceitam reserva."
          : off.length === 7
            ? "Nenhum dia aceita reserva: o calendário do cliente fica todo bloqueado."
            : `Sem reserva: ${off.map((d) => daysArray[d].toLowerCase()).join(", ")}.`}
      </p>
    </SettingsPanel>
  );
}

// ---------- Lotação ----------

const CAPACITY_FIELDS = ["maxCapacityInDay", "maxCapacityInReserve", "showDayOccupancy"] as const satisfies readonly (keyof GeneralConfigsType)[];

function CapacitySettings() {
  const s = useGeneralConfigSection(CAPACITY_FIELDS);
  if (!s.loaded) return <Loading what="a capacidade" />;

  return (
    <SettingsPanel
      id="capacidade"
      title="Capacidade"
      info={
        <>
          <p>
            <strong>Por dia:</strong> quando as reservas confirmadas do dia somam esse número de pessoas, o dia fica
            lotado no calendário do cliente.
          </p>
          <p>
            <strong>Por reserva:</strong> o máximo de pessoas (adultos e crianças) numa reserva só.
          </p>
        </>
      }
      dirty={s.dirty}
      saving={s.saving}
      saved={s.saved}
      onSave={s.save}
    >
      <div className="grid grid-cols-1 gap-x-4 gap-y-2 text-primary-gold sm:grid-cols-2">
        <Input
          labelSpace
          type="number"
          label="Pessoas por dia"
          placeholder="Ex.: 75"
          value={String(s.configs.maxCapacityInDay ?? "")}
          setValue={(e) => s.set({ maxCapacityInDay: Number(e.target.value) })}
          variant
          width={numberWidth}
        />
        <Input
          labelSpace
          type="number"
          label="Pessoas por reserva"
          placeholder="Ex.: 12"
          value={String(s.configs.maxCapacityInReserve ?? "")}
          setValue={(e) => s.set({ maxCapacityInReserve: Number(e.target.value) })}
          variant
          width={numberWidth}
        />
      </div>
      <div className="flex flex-col gap-1.5 border-t border-primary-gold/10 pt-3">
        <Checkbox
          checked={!!s.configs.showDayOccupancy}
          setChecked={(e) => s.set({ showDayOccupancy: e.target.checked })}
          label="Mostrar a lotação de cada dia no calendário"
          variant
        />
        <p className="text-[11px] leading-relaxed text-primary-gold/45">
          O cliente vê, embaixo de cada dia, quantos lugares já foram reservados do total do dia (ex.: 45/
          {s.configs.maxCapacityInDay || 75}). A contagem fica laranja quando o dia está quase cheio e vermelha quando
          lota.
        </p>
      </div>
    </SettingsPanel>
  );
}

const ADVANCE_FIELDS = ["maxMonthsInAdvance", "hoursToCloseReserve"] as const satisfies readonly (keyof GeneralConfigsType)[];

function AdvanceSettings() {
  const s = useGeneralConfigSection(ADVANCE_FIELDS);
  if (!s.loaded) return <Loading what="os prazos" />;

  const months = s.configs.maxMonthsInAdvance ?? 0;
  const hour = s.configs.hoursToCloseReserve ?? 0;

  return (
    <SettingsPanel
      id="prazos"
      title="Prazos para reservar"
      info={
        <>
          <p>
            <strong>Antecedência:</strong> até quantos meses para a frente o calendário do cliente vai.
          </p>
          <p>
            <strong>Reserva para hoje:</strong> depois dessa hora, o dia de hoje fica bloqueado (ex.: 18 = aceita
            reserva para hoje até as 17:59).
          </p>
        </>
      }
      dirty={s.dirty}
      saving={s.saving}
      saved={s.saved}
      onSave={s.save}
    >
      <div className="grid grid-cols-1 gap-x-4 gap-y-2 text-primary-gold sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <Input
            labelSpace
            type="number"
            label="Antecedência máxima (meses)"
            placeholder="Ex.: 2"
            value={String(s.configs.maxMonthsInAdvance ?? "")}
            setValue={(e) => s.set({ maxMonthsInAdvance: Number(e.target.value) })}
            variant
            width={numberWidth}
          />
          <span className="text-[11px] text-primary-gold/45">
            {months > 0 ? `Calendário aberto até daqui a ${months} ${months === 1 ? "mês" : "meses"}.` : "Defina pelo menos 1 mês."}
          </span>
        </div>
        <div className="flex flex-col gap-1">
          <Input
            labelSpace
            type="number"
            label="Reserva para hoje até (hora cheia)"
            placeholder="Ex.: 18"
            value={String(s.configs.hoursToCloseReserve ?? "")}
            setValue={(e) => s.set({ hoursToCloseReserve: Number(e.target.value) })}
            variant
            width={numberWidth}
          />
          <span className="text-[11px] text-primary-gold/45">
            {hour > 0 && hour <= 24 ? `Reserva para o mesmo dia até as ${hour - 1}:59.` : "Use uma hora de 1 a 24."}
          </span>
        </div>
      </div>
    </SettingsPanel>
  );
}

// ---------- Datas ----------

const SPECIAL_FIELDS = ["specialDates"] as const satisfies readonly (keyof GeneralConfigsType)[];

function SpecialDatesSettings() {
  const { addAlert } = useAlert();
  const s = useGeneralConfigSection(SPECIAL_FIELDS);
  const [date, setDate] = useState("");
  const [description, setDescription] = useState("");
  const today = todaySP();

  if (!s.loaded) return <Loading what="as datas especiais" />;

  const list = [...(s.configs.specialDates ?? [])].sort((a, b) => a.date.localeCompare(b.date));
  const past = list.filter((entry) => entry.date < today);
  const add = () => {
    if (!date) return addAlert("Escolha a data.");
    if (list.some((entry) => entry.date === date)) return addAlert("Essa data já está marcada como especial.");
    s.set({
      specialDates: [...list, { date, ...(description.trim() ? { description: description.trim() } : {}) }].sort((a, b) =>
        a.date.localeCompare(b.date),
      ),
    });
    setDate("");
    setDescription("");
  };

  return (
    <SettingsPanel
      id="datas-especiais"
      title="Datas especiais"
      info={
        <p>
          <strong>O que é:</strong> datas de evento ou ocasião especial. Continuam abertas para reserva: o cliente só vê a
          data em verde no calendário, com a descrição. Para fechar uma data, use Dias fechados (Configurações → Geral).
        </p>
      }
      dirty={s.dirty}
      saving={s.saving}
      saved={s.saved}
      onSave={s.save}
    >
      <p className="-mt-3 text-xs leading-relaxed text-primary-gold/50">
        Destacam uma data em verde no calendário, com a descrição. A reserva continua normal.
      </p>
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-primary-gold/10 bg-primary-black/30 p-3">
        <input type="date" value={date} min={today} onChange={(e) => setDate(e.target.value)} aria-label="Data" className={smallInput} />
        <input
          type="text"
          placeholder="Descrição do evento (opcional)"
          value={description}
          maxLength={60}
          onChange={(e) => setDescription(e.target.value)}
          className={`min-w-[160px] flex-1 placeholder:text-primary-gold/30 ${smallInput}`}
        />
        <button type="button" onClick={add} className={addButton}>
          <LuPlus size={13} /> Adicionar
        </button>
      </div>
      {list.length === 0 ? (
        <p className="-mt-2 text-xs text-primary-gold/40">Nenhuma data especial.</p>
      ) : (
        <div className="-mt-2 flex flex-col gap-1.5">
          {list.map((entry) => (
            <div
              key={entry.date}
              className={`flex items-center gap-3 rounded-lg border border-primary-gold/10 bg-primary-black/30 px-3 py-2 ${entry.date < today ? "opacity-45" : ""}`}
            >
              <LuPartyPopper size={13} className="shrink-0 text-emerald-300/70" />
              <span className="shrink-0 font-mono text-xs text-primary-gold/80">{brDate(entry.date)}</span>
              <span className="flex-1 truncate text-xs italic text-primary-gold/55">{entry.description || "Sem descrição"}</span>
              {entry.date < today && <span className="shrink-0 text-[10px] text-primary-gold/40">já passou</span>}
              <button
                type="button"
                onClick={() => s.set({ specialDates: list.filter((item) => item.date !== entry.date) })}
                aria-label={`Tirar ${brDate(entry.date)}`}
                className="shrink-0 rounded-md p-1 text-primary-gold/30 transition-all hover:bg-invalid-color/10 hover:text-invalid-color cursor-pointer"
              >
                <LuTrash size={13} />
              </button>
            </div>
          ))}
          {past.length > 0 && (
            <button
              type="button"
              onClick={() => s.set({ specialDates: list.filter((entry) => entry.date >= today) })}
              className="self-start text-[11px] text-primary-gold/45 underline underline-offset-2 hover:text-primary-gold cursor-pointer"
            >
              Tirar as {past.length} {past.length === 1 ? "data que já passou" : "datas que já passaram"}
            </button>
          )}
        </div>
      )}
    </SettingsPanel>
  );
}

/**
 * Dias fechados e abertos extras: moram em Configurações → Geral (valem para o
 * site inteiro). Aqui, só os próximos e o atalho, ao vivo.
 */
function PubDaysCard() {
  const [configs, setConfigs] = useState<Pick<GeneralConfigsType, "blockedDates" | "openDates"> | null>(null);
  useEffect(() => GeneralConfigsRepository.subscribe((c) => setConfigs(c ? { blockedDates: c.blockedDates, openDates: c.openDates } : null)), []);
  const today = todaySP();
  const closed = upcomingBlocked(configs?.blockedDates, today, 4);
  const opened = cleanOpenDates(configs?.openDates)
    .filter((entry) => entry.date >= today)
    .slice(0, 4);
  const short = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-primary-gold/15 bg-secondary-black/40 p-4">
      <div className="flex flex-col gap-1">
        <span className="text-[14px] font-semibold uppercase tracking-widest text-primary-gold/45">Dias fechados e abertos</span>
        <p className="text-xs leading-relaxed text-primary-gold/50">
          Feriados, eventos fechados e datas abertas fora da semana normal ficam numa lista só para o site inteiro, em{" "}
          <Link href={CLOSED_DAYS_HREF} className="font-semibold text-primary-gold underline underline-offset-2">
            Configurações → Geral → Funcionamento
          </Link>
          .
        </p>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="flex flex-col gap-1 rounded-lg bg-primary-black/30 px-3 py-2">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-orange-300/80">
            <LuCalendarOff size={12} /> Próximos fechados
          </span>
          <span className="text-xs text-primary-gold/65">
            {configs === null
              ? "Carregando..."
              : closed.length
                ? closed.map((entry) => `${short(entry.date)}${entry.reason ? ` ${entry.reason}` : ""}`).join(", ")
                : "Nenhum daqui para frente."}
          </span>
        </div>
        <div className="flex flex-col gap-1 rounded-lg bg-primary-black/30 px-3 py-2">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-300/80">
            <LuCalendarCheck size={12} /> Próximos abertos extras
          </span>
          <span className="text-xs text-primary-gold/65">
            {configs === null
              ? "Carregando..."
              : opened.length
                ? opened.map((entry) => `${short(entry.date)}${entry.reason ? ` ${entry.reason}` : ""}`).join(", ")
                : "Nenhum daqui para frente."}
          </span>
        </div>
      </div>
    </div>
  );
}

// ---------- A página ----------

const NAV: SettingsNavSection[] = [
  {
    id: "bloco-agenda",
    title: "Agenda",
    description: "Quando o cliente pode reservar: os horários e os dias da semana.",
    icon: <LuClock size={14} />,
    items: [
      { id: "horarios", label: "Horários de reserva" },
      { id: "dias-semana", label: "Dias da semana" },
    ],
  },
  {
    id: "bloco-lotacao",
    title: "Lotação",
    description: "Quantas pessoas cabem e com quanta antecedência dá para reservar.",
    icon: <LuUsers size={14} />,
    items: [
      { id: "capacidade", label: "Capacidade" },
      { id: "prazos", label: "Prazos para reservar" },
    ],
  },
  {
    id: "bloco-datas",
    title: "Datas",
    description: "Datas que fogem da semana normal: eventos em destaque, dias fechados e abertos.",
    icon: <LuCalendarDays size={14} />,
    items: [
      { id: "datas-especiais", label: "Datas especiais" },
      { id: "dias-fechados-abertos", label: "Dias fechados e abertos" },
    ],
  },
  {
    id: "bloco-contato",
    title: "Contato",
    description: "A mensagem que abre pronta no WhatsApp ao tocar no telefone da reserva.",
    icon: <LuMessageCircle size={14} />,
    items: [{ id: "whatsapp-confirmacao", label: "Mensagem no WhatsApp" }],
  },
  {
    id: "bloco-cliente",
    title: "Cliente",
    description: "O que o cliente pode fazer com a própria reserva pelo site.",
    icon: <LuUserPen size={14} />,
    items: [{ id: "cliente-altera", label: "Cliente altera a reserva" }],
  },
];

/** Configurações de reserva: em Configurações → Reservas e na engrenagem da página Reservas. */
export default function ReserveSettings({
  alsoIn,
  className,
  stickyTop,
}: {
  alsoIn?: AlsoIn;
  className?: string;
  /** Onde a faixa de atalhos para ao rolar (ex.: abaixo do cabeçalho da janela). */
  stickyTop?: string;
}) {
  return (
    <SettingsLayout
      label="Partes das configurações de reserva"
      sections={NAV}
      stickyTop={stickyTop}
      className={className}
      top={alsoIn ? <AlsoInNote alsoIn={alsoIn} /> : undefined}
    >
      <SettingsBlock section={NAV[0]}>
        <SettingsAnchor id="horarios">
          <TimesSettings />
        </SettingsAnchor>
        <SettingsAnchor id="dias-semana">
          <WeekdaysSettings />
        </SettingsAnchor>
      </SettingsBlock>
      <SettingsBlock section={NAV[1]}>
        <SettingsAnchor id="capacidade">
          <CapacitySettings />
        </SettingsAnchor>
        <SettingsAnchor id="prazos">
          <AdvanceSettings />
        </SettingsAnchor>
      </SettingsBlock>
      <SettingsBlock section={NAV[2]}>
        <SettingsAnchor id="datas-especiais">
          <SpecialDatesSettings />
        </SettingsAnchor>
        <SettingsAnchor id="dias-fechados-abertos">
          <PubDaysCard />
        </SettingsAnchor>
      </SettingsBlock>
      <SettingsBlock section={NAV[3]}>
        <SettingsAnchor id="whatsapp-confirmacao">
          <ReserveWhatsappSettings />
        </SettingsAnchor>
      </SettingsBlock>
      <SettingsBlock section={NAV[4]}>
        <SettingsAnchor id="cliente-altera">
          <ClientEditSettings />
        </SettingsAnchor>
      </SettingsBlock>
    </SettingsLayout>
  );
}
