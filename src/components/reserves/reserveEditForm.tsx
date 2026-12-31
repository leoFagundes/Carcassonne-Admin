"use client";

import { useState } from "react";
import { LuInfo, LuMinus, LuPlus, LuTriangleAlert } from "react-icons/lu";
import Loader from "@/components/loader";
import type { ClientEditView, EditableReserve } from "@/reserves/clientEdit";
import { reserveApi, type ReserveChanges } from "@/services/reserveApi";

const fieldClass =
  "w-full rounded-lg border border-primary-gold/20 bg-primary-black/40 px-3 py-2 text-sm text-primary-gold placeholder:text-primary-gold/25 outline-none transition-all focus:border-primary-gold/50";

const pessoas = (n: number) => `${n} ${n === 1 ? "pessoa" : "pessoas"}`;

/** O que limita o aumento: a lotação do dia ou o máximo por reserva. */
function limitedByDay(edit: ClientEditView, before: number): boolean {
  return edit.dayFree !== null && before + edit.dayFree <= (edit.perReserve > 0 ? edit.perReserve : Infinity);
}

/** Aviso de quando não dá para pôr mais pessoas. */
function maxMessage(edit: ClientEditView, before: number): string {
  if (!limitedByDay(edit, before)) {
    if (edit.perReserve <= 0) return "Para mais pessoas, fale com o pub pelo WhatsApp.";
    return `O máximo por reserva é de ${pessoas(edit.perReserve)}. Para mais, fale com o pub pelo WhatsApp.`;
  }
  return edit.dayFree === 0
    ? "O dia está lotado: não dá para aumentar. Para mais pessoas, fale com o pub pelo WhatsApp."
    : `O dia só tem lugar para até ${pessoas(edit.maxPeople)} nesta reserva. Para mais, fale com o pub pelo WhatsApp.`;
}

/** As regras que valem para esta reserva, ditas antes de o cliente mexer. */
function limitLines(edit: ClientEditView, before: number): string[] {
  const lines = [`Dá para alterar até as ${edit.until}.`];
  if (edit.fields.includes("people")) {
    if (edit.lowerTo !== null) {
      lines.push(`Esta reserva foi combinada com o pub e passa do máximo de ${pessoas(edit.lowerTo)}. Para mudar, dá para ficar com até ${edit.lowerTo}.`);
    } else if (edit.increaseBlock === "day_full") {
      lines.push("O dia está lotado: dá para diminuir as pessoas, mas não aumentar.");
    } else if (edit.increaseBlock === "per_reserve") {
      lines.push(`O máximo é de ${pessoas(edit.perReserve)} por reserva: dá para diminuir, mas não aumentar.`);
    } else if (limitedByDay(edit, before)) {
      lines.push(`O dia tem lugar para mais ${pessoas(edit.dayFree ?? 0)}: esta reserva pode ter até ${pessoas(edit.maxPeople)}.`);
    } else if (edit.perReserve > 0) {
      lines.push(`Máximo de ${pessoas(edit.perReserve)} por reserva.`);
    }
  }
  if (edit.fields.includes("time")) lines.push("O horário só pode ser um dos disponíveis abaixo.");
  return lines;
}

/**
 * Consultar / Editar: com o código, o cliente altera o que a opção de
 * Configurações → Reservas libera. Os limites aparecem antes; o servidor confere de novo.
 */
export default function ReserveEditForm({
  reserve,
  onSaved,
  onClose,
}: {
  reserve: EditableReserve & { edit: ClientEditView };
  onSaved: (reserve: EditableReserve) => void;
  onClose: () => void;
}) {
  const { edit } = reserve;
  const startPeople = reserve.adults + reserve.childs;
  const [people, setPeople] = useState(startPeople);
  const [time, setTime] = useState(reserve.time);
  const [name, setName] = useState(edit.name);
  const [observation, setObservation] = useState(edit.observation);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [triedMore, setTriedMore] = useState(false);

  const can = (field: ClientEditView["fields"][number]) => edit.fields.includes(field);
  const changes: ReserveChanges = {
    ...(can("people") && people !== startPeople ? { people } : {}),
    ...(can("time") && time !== reserve.time ? { time } : {}),
    ...(can("name") && name.trim() !== edit.name ? { name: name.trim() } : {}),
    ...(can("observation") && observation.trim() !== edit.observation ? { observation: observation.trim() } : {}),
  };
  const dirty = Object.keys(changes).length > 0;
  // Acima do máximo (feita pela equipe): depois de diminuir, o teto passa a ser o do site
  const atMax = people >= (edit.lowerTo !== null && people !== startPeople ? edit.lowerTo : edit.maxPeople);
  const less = () => {
    setTriedMore(false);
    setPeople((p) => (edit.lowerTo !== null && p > edit.lowerTo ? edit.lowerTo : Math.max(1, p - 1)));
  };

  const more = () => {
    if (atMax) {
      setTriedMore(true);
      return;
    }
    setPeople((p) => p + 1);
  };

  async function save() {
    if (!dirty || saving) return;
    if (can("name") && !name.trim()) {
      setError("Preencha o nome.");
      return;
    }
    setSaving(true);
    setError("");
    const res = await reserveApi.update(reserve.code, changes);
    setSaving(false);
    if (!res.ok) {
      setError(
        res.code === "network" || res.code === "internal"
          ? "Não foi possível salvar agora. Confira a conexão e tente de novo."
          : res.message,
      );
      return;
    }
    onSaved(res.data.reserve);
  }

  return (
    <div
      role="group"
      aria-label="Alterar a reserva"
      className="flex flex-col gap-4 rounded-xl border border-primary-gold/25 bg-primary-black/40 p-4"
    >
      <ul className="flex flex-col gap-1 rounded-lg border border-primary-gold/10 bg-primary-gold/[0.04] px-3 py-2 text-[11px] leading-relaxed text-primary-gold/65">
        {limitLines(edit, startPeople).map((line) => (
          <li key={line} className="flex items-start gap-1.5">
            <LuInfo size={12} className="mt-0.5 shrink-0 text-primary-gold/45" />
            {line}
          </li>
        ))}
      </ul>

      {can("people") && (
        <div className="flex flex-col gap-1.5">
          <span className="text-xs text-primary-gold/50">Quantas pessoas</span>
          <div className="flex items-center gap-3">
            <div className="flex items-center overflow-hidden rounded-lg border border-primary-gold/20 bg-primary-black/40">
              <button
                type="button"
                onClick={less}
                disabled={people <= 1}
                aria-label="Uma pessoa a menos"
                className="px-3 py-2 text-primary-gold/70 transition-colors hover:bg-primary-gold/10 hover:text-primary-gold disabled:opacity-30 cursor-pointer"
              >
                <LuMinus size={14} />
              </button>
              <span className="w-10 text-center text-sm font-semibold tabular-nums" aria-live="polite">
                {people}
              </span>
              <button
                type="button"
                onClick={more}
                aria-disabled={atMax}
                aria-label="Uma pessoa a mais"
                className={`px-3 py-2 transition-colors cursor-pointer ${
                  atMax ? "text-primary-gold/25" : "text-primary-gold/70 hover:bg-primary-gold/10 hover:text-primary-gold"
                }`}
              >
                <LuPlus size={14} />
              </button>
            </div>
            {people !== startPeople &&
              (edit.lowerTo !== null ? (
                <button
                  type="button"
                  onClick={() => {
                    setTriedMore(false);
                    setPeople(startPeople);
                  }}
                  className="cursor-pointer py-2 text-xs text-primary-gold/70 underline underline-offset-4 hover:text-primary-gold"
                >
                  Manter {startPeople}
                </button>
              ) : (
                <span className="text-[11px] text-primary-gold/45">antes: {startPeople}</span>
              ))}
          </div>
          {triedMore && atMax && (
            <p role="alert" className="flex items-start gap-1.5 text-[11px] leading-relaxed text-orange-300/90">
              <LuTriangleAlert size={12} className="mt-0.5 shrink-0" />
              {maxMessage(edit, startPeople)}
            </p>
          )}
        </div>
      )}

      {can("time") && edit.times.length > 1 && (
        <div className="flex flex-col gap-1.5">
          <span className="text-xs text-primary-gold/50">Horário</span>
          <div role="group" aria-label="Horário" className="flex flex-wrap gap-1.5">
            {edit.times.map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={time === t}
                onClick={() => setTime(t)}
                className={`cursor-pointer rounded-full border px-3 py-1.5 text-xs font-medium tabular-nums transition-colors ${
                  time === t
                    ? "border-primary-gold bg-primary-gold text-primary-black"
                    : "border-primary-gold/20 text-primary-gold/70 hover:border-primary-gold/50 hover:text-primary-gold"
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
      )}

      {can("name") && (
        <label className="flex flex-col gap-1.5">
          <span className="text-xs text-primary-gold/50">Nome da reserva</span>
          <input
            value={name}
            maxLength={120}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              // Enter salva a alteração
              if (e.key === "Enter") {
                e.preventDefault();
                save();
              }
            }}
            className={fieldClass}
          />
        </label>
      )}

      {can("observation") && (
        <label className="flex flex-col gap-1.5">
          <span className="text-xs text-primary-gold/50">
            Observação <span className="text-primary-gold/30">(opcional)</span>
          </span>
          <textarea
            value={observation}
            maxLength={1000}
            rows={2}
            onChange={(e) => setObservation(e.target.value)}
            placeholder="Ex.: aniversário, cadeira de bebê"
            className={`${fieldClass} resize-none`}
          />
        </label>
      )}

      {error && (
        <p role="alert" className="flex items-start gap-1.5 text-xs text-invalid-color">
          <LuTriangleAlert size={13} className="mt-0.5 shrink-0" />
          {error}
        </p>
      )}

      <div className="flex gap-2">
        <button
          type="button"
          onClick={onClose}
          className="h-10 flex-1 rounded-lg border border-primary-gold/20 text-sm text-primary-gold/60 transition-all hover:border-primary-gold/40 hover:text-primary-gold cursor-pointer"
        >
          Voltar
        </button>
        <button
          type="button"
          onClick={save}
          disabled={!dirty || saving}
          className="flex h-10 flex-[2] items-center justify-center rounded-lg border border-primary-gold/50 bg-primary-gold/10 text-sm font-semibold text-primary-gold transition-all hover:bg-primary-gold/20 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
        >
          {saving ? <Loader /> : "Salvar alterações"}
        </button>
      </div>
    </div>
  );
}
