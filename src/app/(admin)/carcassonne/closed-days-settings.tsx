"use client";

import { useEffect, useState } from "react";
import GeneralConfigsRepository from "@/services/repositories/GeneralConfigsRepository ";
import Link from "next/link";
import { LuCalendarOff, LuPartyPopper, LuPlus, LuTrash } from "react-icons/lu";
import { useAlert } from "@/contexts/alertProvider";
import type { BlockedDate, GeneralConfigsType, OpenDate } from "@/types";
import { todaySP } from "@/rental/dates";
import {
  CLOSED_SCOPE_LABEL,
  OPEN_SCOPE_LABEL,
  cleanBlockedDates,
  cleanOpenDates,
  closesAll,
  upcomingBlocked,
  type ClosedScope,
} from "@/utils/closedDays";
import { WEEKDAYS, formatHour } from "@/utils/generalSettings";
import { SettingsPanel, useGeneralConfigSection } from "./settings-ui";

// Dias fechados do pub: uma lista só, que vale para reservas, aluguel e o selo "Aberto agora".

const FIELDS = ["blockedDates"] as const satisfies readonly (keyof GeneralConfigsType)[];

export const CLOSED_DAYS_HREF = "/carcassonne?tab=ajustes&section=geral";

const smallInput =
  "bg-primary-black/50 border border-primary-gold/20 rounded-lg px-3 py-1.5 text-xs text-primary-gold outline-none focus:border-primary-gold/40 transition-colors";

const brDate = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}`;
const weekdayOf = (date: string) => WEEKDAYS[new Date(`${date}T12:00:00Z`).getUTCDay()];

function ScopePills({
  value,
  onChange,
  label,
  labels = CLOSED_SCOPE_LABEL,
}: {
  value: ClosedScope;
  onChange: (scope: ClosedScope) => void;
  label: string;
  labels?: Record<ClosedScope, string>;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1">
      {(["all", "reserves"] as const).map((scope) => (
        <button
          key={scope}
          type="button"
          role="radio"
          aria-checked={value === scope}
          onClick={() => onChange(scope)}
          className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
            value === scope
              ? "border-primary-gold bg-primary-gold text-primary-black"
              : "border-primary-gold/20 text-primary-gold/55 hover:border-primary-gold/45 hover:text-primary-gold"
          }`}
        >
          {labels[scope]}
        </button>
      ))}
    </div>
  );
}

const INFO = (
  <>
    <p>
      <strong>O que é:</strong> os dias em que o Carcassonne não abre ou não atende como sempre (feriados, eventos
      fechados). Uma lista só para o site inteiro.
    </p>
    <p>
      <strong>Fecha tudo</strong> (padrão): o dia vale para as reservas de mesa, o aluguel de jogos e o selo &quot;Aberto
      agora / Fechado&quot;. <strong>Só reservas de mesa</strong>: para dia de evento ou casa cheia em que o balcão do
      aluguel funciona normal.
    </p>
    <p>
      Aluguéis já marcados não mudam automaticamente: se a retirada ou a devolução cair num dia fechado depois, a aba
      Aluguéis mostra um aviso para combinar com o cliente.
    </p>
  </>
);

/** Configurações → Geral, logo abaixo do horário de funcionamento. */
export default function ClosedDaysSettings() {
  const { addAlert } = useAlert();
  const s = useGeneralConfigSection(FIELDS);
  const [date, setDate] = useState("");
  const [reason, setReason] = useState("");
  const [scope, setScope] = useState<ClosedScope>("all");
  const today = todaySP();

  if (!s.loaded) return <p className="text-xs text-primary-gold/50 px-1">Carregando os dias fechados...</p>;

  const list = cleanBlockedDates(s.configs.blockedDates);
  const past = list.filter((entry) => entry.date < today);
  const update = (next: BlockedDate[]) => s.set({ blockedDates: cleanBlockedDates(next) });

  const add = () => {
    if (!date) return addAlert("Escolha a data.");
    if (list.some((entry) => entry.date === date)) return addAlert("Essa data já está na lista.");
    update([...list, { date, ...(reason.trim() ? { reason: reason.trim() } : {}), ...(scope === "reserves" ? { scope } : {}) }]);
    setDate("");
    setReason("");
    setScope("all");
  };

  return (
    <div>
      <SettingsPanel id="dias-fechados" title="Dias fechados (feriados e eventos)" info={INFO} dirty={s.dirty} saving={s.saving} saved={s.saved} onSave={s.save}>
        <p className="-mt-3 text-xs leading-relaxed text-primary-gold/50">
          Datas em que o Carcassonne não abre ou não atende como sempre. Vale para o site inteiro, conforme a opção de
          cada data.
        </p>

        {/* Nova data */}
        <div className="flex flex-col gap-2 rounded-xl border border-primary-gold/10 bg-primary-black/30 p-3">
          <div className="flex flex-wrap items-end gap-2">
            <input type="date" value={date} min={today} onChange={(e) => setDate(e.target.value)} aria-label="Data" className={smallInput} />
            <input
              type="text"
              placeholder="Motivo (ex.: Natal)"
              value={reason}
              maxLength={40}
              onChange={(e) => setReason(e.target.value)}
              className={`flex-1 min-w-[160px] placeholder:text-primary-gold/30 ${smallInput}`}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <ScopePills value={scope} onChange={setScope} label="O que fecha nesse dia" />
            <button
              type="button"
              onClick={add}
              className="flex shrink-0 items-center gap-1.5 rounded-lg border border-primary-gold/30 px-3 py-1.5 text-xs font-medium text-primary-gold/80 transition-all hover:border-primary-gold/60 hover:bg-primary-gold/5 hover:text-primary-gold cursor-pointer"
            >
              <LuPlus size={13} /> Adicionar
            </button>
          </div>
        </div>

        {/* Lista */}
        {list.length === 0 ? (
          <p className="-mt-2 text-xs text-primary-gold/40">Nenhum dia fechado. O pub segue só o horário da semana.</p>
        ) : (
          <div className="-mt-2 flex flex-col gap-1.5">
            {list.map((entry) => {
              const old = entry.date < today;
              return (
                <div
                  key={entry.date}
                  className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border border-primary-gold/10 bg-primary-black/30 px-3 py-2 ${old ? "opacity-45" : ""}`}
                >
                  <span className="flex min-w-0 w-full items-baseline gap-2 sm:w-auto sm:flex-1">
                    <span className="shrink-0 font-mono text-xs text-primary-gold/80">{brDate(entry.date)}</span>
                    <span className="shrink-0 text-[11px] capitalize text-primary-gold/40">{weekdayOf(entry.date)}</span>
                    <span className="truncate text-xs italic text-primary-gold/60">{entry.reason || "Sem motivo"}</span>
                    {old && <span className="shrink-0 text-[10px] text-primary-gold/40">já passou</span>}
                  </span>
                  <ScopePills
                    value={entry.scope ?? "all"}
                    label={`O que fecha em ${brDate(entry.date)}`}
                    onChange={(next) =>
                      update(list.map((item) => (item.date === entry.date ? { ...item, scope: next === "reserves" ? "reserves" : undefined } : item)))
                    }
                  />
                  <button
                    type="button"
                    onClick={() => update(list.filter((item) => item.date !== entry.date))}
                    aria-label={`Tirar ${brDate(entry.date)}`}
                    className="ml-auto shrink-0 rounded-md p-1 text-primary-gold/30 transition-all hover:bg-invalid-color/10 hover:text-invalid-color cursor-pointer sm:ml-0"
                  >
                    <LuTrash size={13} />
                  </button>
                </div>
              );
            })}
            {past.length > 0 && (
              <button
                type="button"
                onClick={() => update(list.filter((entry) => entry.date >= today))}
                className="self-start text-[11px] text-primary-gold/45 underline underline-offset-2 hover:text-primary-gold cursor-pointer"
              >
                Tirar as {past.length} {past.length === 1 ? "data que já passou" : "datas que já passaram"}
              </button>
            )}
          </div>
        )}

        {/* Onde isso aparece */}
        <div className="flex flex-col gap-1.5 rounded-xl bg-primary-gold/[0.05] px-3 py-2.5 text-xs leading-relaxed text-primary-gold/70">
          <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-primary-gold/55">Onde isso aparece</span>
          <span>
            <strong className="text-primary-gold/85">Reservas de mesa</strong> (as duas opções): o cliente não reserva
            nesse dia e vê o motivo.
          </span>
          <span>
            <strong className="text-primary-gold/85">Aluguel de jogos</strong> (só &quot;Fecha tudo&quot;): ninguém retira
            nesse dia, e a devolução que cair nele passa para o próximo dia aberto. No calendário do pedido aparece o motivo.
          </span>
          <span>
            <strong className="text-primary-gold/85">Selo &quot;Aberto agora / Fechado&quot;</strong> (só &quot;Fecha
            tudo&quot;): no dia, mostra &quot;Fechado hoje · motivo&quot;.
          </span>
        </div>
      </SettingsPanel>
    </div>
  );
}

// ---------- Dias abertos extras ----------

const OPEN_FIELDS = ["openDates"] as const satisfies readonly (keyof GeneralConfigsType)[];

const OPEN_INFO = (
  <>
    <p>
      <strong>O que é:</strong> o contrário dos dias fechados. Abre uma data que normalmente fica fechada pelo dia da
      semana (ex.: uma segunda de feriado prolongado), sem abrir todas as segundas.
    </p>
    <p>
      <strong>Abre tudo</strong> (padrão): a data vale para as reservas de mesa, o aluguel de jogos e o selo
      &quot;Aberto agora / Fechado&quot;. <strong>Só reservas de mesa</strong>: abre só o calendário de reservas.
    </p>
    <p>
      O horário é opcional. Vazio, o selo usa o horário normal do dia da semana; se esse dia estiver marcado como
      fechado no horário de funcionamento, o selo não muda. Também serve para mudar o horário de um dia que já abre.
    </p>
    <p>
      <strong>Na tela de reservas</strong>: <strong>Dia normal</strong> (padrão) só libera a data, sem destaque e sem
      mensagem; o motivo fica só no admin. <strong>Destacar como evento</strong> mostra a data em verde, com o motivo
      para o cliente.
    </p>
    <p>Se a mesma data também estiver em Dias fechados, o dia fechado vale mais.</p>
  </>
);

/** Como a data aparece na tela de reservas: dia normal (padrão) ou destacada como evento. */
function HighlightPills({ value, onChange }: { value: boolean; onChange: (highlight: boolean) => void }) {
  return (
    <div role="radiogroup" aria-label="Como aparece na tela de reservas" className="flex gap-1">
      {([false, true] as const).map((option) => (
        <button
          key={String(option)}
          type="button"
          role="radio"
          aria-checked={value === option}
          onClick={() => onChange(option)}
          className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
            value === option
              ? option
                ? "border-emerald-400/70 bg-emerald-400/90 text-primary-black"
                : "border-primary-gold bg-primary-gold text-primary-black"
              : "border-primary-gold/20 text-primary-gold/55 hover:border-primary-gold/45 hover:text-primary-gold"
          }`}
        >
          {option && <LuPartyPopper size={11} />}
          {option ? "Destacar como evento" : "Dia normal"}
        </button>
      ))}
    </div>
  );
}

/** Configurações → Geral, logo abaixo dos dias fechados. */
export function OpenDaysSettings() {
  const { addAlert } = useAlert();
  const s = useGeneralConfigSection(OPEN_FIELDS);
  const [date, setDate] = useState("");
  const [reason, setReason] = useState("");
  const [scope, setScope] = useState<ClosedScope>("all");
  const [open, setOpen] = useState("");
  const [close, setClose] = useState("");
  const [highlight, setHighlight] = useState(false);
  const today = todaySP();

  if (!s.loaded) return <p className="text-xs text-primary-gold/50 px-1">Carregando os dias abertos extras...</p>;

  const list = cleanOpenDates(s.configs.openDates);
  const closedDates = new Set(cleanBlockedDates(s.configs.blockedDates).map((entry) => entry.date));
  const past = list.filter((entry) => entry.date < today);
  const update = (next: OpenDate[]) => s.set({ openDates: cleanOpenDates(next) });

  const add = () => {
    if (!date) return addAlert("Escolha a data.");
    if (list.some((entry) => entry.date === date)) return addAlert("Essa data já está na lista.");
    if (closedDates.has(date)) return addAlert("Essa data está em Dias fechados. Tire de lá antes de abrir.");
    if (!!open !== !!close) return addAlert("Preencha os dois horários (abre e fecha) ou deixe os dois vazios.");
    update([
      ...list,
      {
        date,
        ...(reason.trim() ? { reason: reason.trim() } : {}),
        ...(scope === "reserves" ? { scope } : {}),
        ...(open && close ? { hours: { open, close } } : {}),
        ...(highlight ? { highlight: true } : {}),
      },
    ]);
    setDate("");
    setReason("");
    setScope("all");
    setOpen("");
    setClose("");
    setHighlight(false);
  };

  return (
    <div>
      <SettingsPanel id="dias-abertos" title="Dias abertos extras" info={OPEN_INFO} dirty={s.dirty} saving={s.saving} saved={s.saved} onSave={s.save}>
        <p className="-mt-3 text-xs leading-relaxed text-primary-gold/50">
          Datas em que o Carcassonne abre mesmo sendo um dia da semana fechado. Vale para o site inteiro, conforme a
          opção de cada data.
        </p>

        {/* Nova data */}
        <div className="flex flex-col gap-2 rounded-xl border border-primary-gold/10 bg-primary-black/30 p-3">
          <div className="flex flex-wrap items-end gap-2">
            <input type="date" value={date} min={today} onChange={(e) => setDate(e.target.value)} aria-label="Data" className={smallInput} />
            <input
              type="text"
              placeholder="Motivo (ex.: Feriado prolongado)"
              value={reason}
              maxLength={40}
              onChange={(e) => setReason(e.target.value)}
              className={`flex-1 min-w-[160px] placeholder:text-primary-gold/30 ${smallInput}`}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-primary-gold/55">
            <span>Horário (opcional):</span>
            <input type="time" value={open} onChange={(e) => setOpen(e.target.value)} aria-label="Abre às" className={smallInput} />
            às
            <input type="time" value={close} onChange={(e) => setClose(e.target.value)} aria-label="Fecha às" className={smallInput} />
          </div>
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-primary-gold/55">
              <span>Na tela de reservas:</span>
              <HighlightPills value={highlight} onChange={setHighlight} />
            </div>
            <span className="text-[11px] text-primary-gold/40">
              {highlight
                ? "O cliente vê a data em verde, com o motivo."
                : "A data só fica liberada, sem destaque nem mensagem. O motivo fica só no admin."}
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <ScopePills value={scope} onChange={setScope} label="O que abre nesse dia" labels={OPEN_SCOPE_LABEL} />
            <button
              type="button"
              onClick={add}
              className="flex shrink-0 items-center gap-1.5 rounded-lg border border-primary-gold/30 px-3 py-1.5 text-xs font-medium text-primary-gold/80 transition-all hover:border-primary-gold/60 hover:bg-primary-gold/5 hover:text-primary-gold cursor-pointer"
            >
              <LuPlus size={13} /> Adicionar
            </button>
          </div>
        </div>

        {/* Lista */}
        {list.length === 0 ? (
          <p className="-mt-2 text-xs text-primary-gold/40">Nenhum dia aberto à parte. O pub segue só o horário da semana.</p>
        ) : (
          <div className="-mt-2 flex flex-col gap-1.5">
            {list.map((entry) => {
              const old = entry.date < today;
              return (
                <div
                  key={entry.date}
                  className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border border-primary-gold/10 bg-primary-black/30 px-3 py-2 ${old ? "opacity-45" : ""}`}
                >
                  <span className="flex min-w-0 w-full items-baseline gap-2 sm:w-auto sm:flex-1">
                    <span className="shrink-0 font-mono text-xs text-primary-gold/80">{brDate(entry.date)}</span>
                    <span className="shrink-0 text-[11px] capitalize text-primary-gold/40">{weekdayOf(entry.date)}</span>
                    {entry.hours && (
                      <span className="shrink-0 text-[11px] text-primary-gold/55">
                        {formatHour(entry.hours.open)} às {formatHour(entry.hours.close)}
                      </span>
                    )}
                    <span className="truncate text-xs italic text-primary-gold/60">{entry.reason || "Sem motivo"}</span>
                    {old && <span className="shrink-0 text-[10px] text-primary-gold/40">já passou</span>}
                    {closedDates.has(entry.date) && (
                      <span className="shrink-0 text-[10px] text-orange-300/80">também em Dias fechados: fica fechado</span>
                    )}
                  </span>
                  <ScopePills
                    value={entry.scope ?? "all"}
                    label={`O que abre em ${brDate(entry.date)}`}
                    labels={OPEN_SCOPE_LABEL}
                    onChange={(next) =>
                      update(list.map((item) => (item.date === entry.date ? { ...item, scope: next === "reserves" ? "reserves" : undefined } : item)))
                    }
                  />
                  {/* Destaque na tela de reservas: toque para trocar */}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={!!entry.highlight}
                    aria-label={`Destacar ${brDate(entry.date)} como evento na tela de reservas`}
                    title={entry.highlight ? "Destacado como evento na reserva (toque para tirar)" : "Dia normal na reserva (toque para destacar)"}
                    onClick={() =>
                      update(list.map((item) => (item.date === entry.date ? { ...item, highlight: item.highlight ? undefined : true } : item)))
                    }
                    className={`flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                      entry.highlight
                        ? "border-emerald-400/60 bg-emerald-400/15 text-emerald-300"
                        : "border-primary-gold/15 text-primary-gold/45 hover:border-primary-gold/40 hover:text-primary-gold/80"
                    }`}
                  >
                    <LuPartyPopper size={11} />
                    {entry.highlight ? "Evento" : "Dia normal"}
                  </button>
                  <button
                    type="button"
                    onClick={() => update(list.filter((item) => item.date !== entry.date))}
                    aria-label={`Tirar ${brDate(entry.date)}`}
                    className="ml-auto shrink-0 rounded-md p-1 text-primary-gold/30 transition-all hover:bg-invalid-color/10 hover:text-invalid-color cursor-pointer sm:ml-0"
                  >
                    <LuTrash size={13} />
                  </button>
                </div>
              );
            })}
            {past.length > 0 && (
              <button
                type="button"
                onClick={() => update(list.filter((entry) => entry.date >= today))}
                className="self-start text-[11px] text-primary-gold/45 underline underline-offset-2 hover:text-primary-gold cursor-pointer"
              >
                Tirar as {past.length} {past.length === 1 ? "data que já passou" : "datas que já passaram"}
              </button>
            )}
          </div>
        )}

        {/* Onde isso aparece */}
        <div className="flex flex-col gap-1.5 rounded-xl bg-primary-gold/[0.05] px-3 py-2.5 text-xs leading-relaxed text-primary-gold/70">
          <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-primary-gold/55">Onde isso aparece</span>
          <span>
            <strong className="text-primary-gold/85">Reservas de mesa</strong> (as duas opções): o dia fica liberado no
            calendário, mesmo sendo um dia da semana sem reservas. Como dia normal, sem nada a mais; destacado como
            evento, em verde e com o motivo.
          </span>
          <span>
            <strong className="text-primary-gold/85">Aluguel de jogos</strong> (só &quot;Abre tudo&quot;): dá para retirar
            nesse dia, e a devolução pode cair nele.
          </span>
          <span>
            <strong className="text-primary-gold/85">Selo &quot;Aberto agora / Fechado&quot;</strong> (só &quot;Abre
            tudo&quot;): no dia, usa o horário informado aqui.
          </span>
        </div>
      </SettingsPanel>
    </div>
  );
}

/**
 * Aviso curto onde os dias fechados fazem efeito (Reservas, Aluguel): onde
 * editar e os próximos. `rentalOnly` mostra só os que fecham o aluguel.
 */
export function ClosedDaysNote({ blocked, rentalOnly = false }: { blocked: unknown; rentalOnly?: boolean }) {
  const next = upcomingBlocked(blocked, todaySP(), 20)
    .filter((entry) => !rentalOnly || closesAll(entry))
    .slice(0, 4);
  return (
    <div className="flex items-start gap-2.5 rounded-xl border border-primary-gold/15 bg-primary-black/30 px-3 py-2.5 text-xs leading-relaxed text-primary-gold/65">
      <LuCalendarOff size={15} className="mt-0.5 shrink-0 text-primary-gold/50" />
      <span>
        Feriados e outros dias fechados ficam em{" "}
        <Link href={CLOSED_DAYS_HREF} className="font-semibold text-primary-gold underline underline-offset-2">
          Configurações → Geral → Dias fechados
        </Link>
        {rentalOnly ? " (os de \"Fecha tudo\" valem para o aluguel: sem retirada, e a devolução passa para o próximo dia aberto)." : "."}{" "}
        {next.length
          ? `Próximos: ${next.map((entry) => `${entry.date.slice(8, 10)}/${entry.date.slice(5, 7)}${entry.reason ? ` ${entry.reason}` : ""}`).join(", ")}.`
          : "Nenhum marcado daqui para frente."}
      </span>
    </div>
  );
}

/** O mesmo aviso, lendo os dias fechados ao vivo (para telas que não carregam as configurações gerais). */
export function ClosedDaysNoteLive({ rentalOnly = false }: { rentalOnly?: boolean }) {
  const [blocked, setBlocked] = useState<unknown>([]);
  useEffect(() => GeneralConfigsRepository.subscribe((configs) => setBlocked(configs?.blockedDates ?? [])), []);
  return <ClosedDaysNote blocked={blocked} rentalOnly={rentalOnly} />;
}
