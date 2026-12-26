"use client";

import { Fragment, useMemo, useRef, useState, type ReactNode } from "react";
import { FaWhatsapp } from "react-icons/fa";
import { LuBraces, LuCheckCheck, LuRotateCcw } from "react-icons/lu";
import Checkbox from "@/components/checkbox";
import Tooltip from "@/components/Tooltip";
import type { GeneralConfigsType } from "@/types";
import { addDays, todaySP } from "@/rental/dates";
import {
  RESERVE_WHATSAPP_DEFAULT,
  RESERVE_WHATSAPP_VARIABLES,
  fillReserveWhatsapp,
  type ReserveMessageData,
} from "@/utils/reserveWhatsapp";
import { SettingsPanel, useGeneralConfigSection } from "./settings-ui";

// Mensagem de confirmação pelo WhatsApp: liga/desliga e o modelo do texto.
// Fica no documento geral, igual para todas as contas.

const FIELDS = ["reserveWhatsappEnabled", "reserveWhatsappMessage"] as const satisfies readonly (keyof GeneralConfigsType)[];
const MAX_LENGTH = 1000;

const SAMPLE_DAYS = [
  { label: "Hoje", offset: 0 },
  { label: "Amanhã", offset: 1 },
  { label: "Outro dia", offset: 5 },
] as const;

function sampleReserve(offset: number): ReserveMessageData {
  const [year, month, day] = addDays(todaySP(), offset).split("-");
  return { name: "Maria Souza", code: "h4kw9tmz", bookingDate: { day, month, year }, time: "19:00", adults: 3, childs: 1 };
}

/** Negrito (*x*), itálico (_x_) e riscado (~x~), como o WhatsApp mostra. */
function whatsappFormat(text: string): ReactNode[] {
  return text.split(/(\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~)/g).map((part, i) => {
    const inner = part.slice(1, -1);
    if (part.length > 2 && part.startsWith("*") && part.endsWith("*")) return <strong key={i}>{inner}</strong>;
    if (part.length > 2 && part.startsWith("_") && part.endsWith("_")) return <em key={i}>{inner}</em>;
    if (part.length > 2 && part.startsWith("~") && part.endsWith("~")) return <s key={i}>{inner}</s>;
    return <Fragment key={i}>{part}</Fragment>;
  });
}

const clock = () =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(new Date());

export default function ReserveWhatsappSettings() {
  const s = useGeneralConfigSection(FIELDS);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const [sampleOffset, setSampleOffset] = useState<number>(0);

  const message = s.configs.reserveWhatsappMessage ?? RESERVE_WHATSAPP_DEFAULT;
  const enabled = !!s.configs.reserveWhatsappEnabled;
  const preview = useMemo(() => fillReserveWhatsapp(message, sampleReserve(sampleOffset)), [message, sampleOffset]);

  if (!s.loaded) return <p className="px-1 text-xs text-primary-gold/50">Carregando a mensagem do WhatsApp...</p>;

  const isDefault = message === RESERVE_WHATSAPP_DEFAULT;
  const unknown = [...new Set(message.match(/\{[a-z_]+\}/g) ?? [])].filter(
    (token) => !RESERVE_WHATSAPP_VARIABLES.some((v) => v.token === token),
  );

  const insert = (token: string) => {
    const el = textRef.current;
    const start = el?.selectionStart ?? message.length;
    const end = el?.selectionEnd ?? message.length;
    const next = (message.slice(0, start) + token + message.slice(end)).slice(0, MAX_LENGTH);
    s.set({ reserveWhatsappMessage: next });
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      const cursor = start + token.length;
      el.setSelectionRange(cursor, cursor);
    });
  };

  return (
    <SettingsPanel
      id="whatsapp-confirmacao"
      title="Mensagem no WhatsApp"
      info={
        <>
          <p>
            <strong>O que é:</strong> ligada, tocar no telefone de uma reserva (página Reservas) abre o WhatsApp do
            cliente com esta mensagem já escrita, com os dados da reserva. Só falta conferir e enviar.
          </p>
          <p>
            Desligada, o telefone abre a conversa vazia. Reserva cancelada sempre abre sem mensagem.
          </p>
          <p>
            O texto vale para todas as contas do admin. No WhatsApp, <strong>*asteriscos*</strong> deixam em negrito e{" "}
            <em>_sublinhados_</em> em itálico.
          </p>
        </>
      }
      dirty={s.dirty}
      saving={s.saving}
      saved={s.saved}
      onSave={s.save}
    >
      <div className="-mt-1 flex flex-col gap-1.5">
        <Checkbox
          checked={enabled}
          setChecked={(e) => s.set({ reserveWhatsappEnabled: e.target.checked })}
          label="Abrir o WhatsApp com a mensagem pronta ao tocar no telefone da reserva"
          variant
        />
        <p className="text-[11px] leading-relaxed text-primary-gold/45">
          {enabled
            ? "Ligada: o telefone abre a conversa com a mensagem abaixo, pronta para enviar."
            : "Desligada: o telefone abre a conversa vazia, sem mensagem."}
        </p>
      </div>

      <div className={`flex flex-col gap-3 border-t border-primary-gold/10 pt-3 transition-opacity ${enabled ? "" : "opacity-60"}`}>
        <div className="flex flex-col gap-1.5">
          <span className="flex items-center gap-1.5 text-[11px] text-primary-gold/50">
            <LuBraces size={12} /> Dados da reserva: toque para pôr no texto, onde está o cursor
          </span>
          <div className="flex flex-wrap gap-1.5">
            {RESERVE_WHATSAPP_VARIABLES.map((variable) => (
              <Tooltip key={variable.token} content={variable.description} direction="bottom">
                <button
                  type="button"
                  // Não tira o foco do texto: a variável entra onde o cursor estava.
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => insert(variable.token)}
                  className="cursor-pointer rounded-md border border-primary-gold/20 bg-primary-gold/5 px-2 py-1 font-mono text-[11px] text-primary-gold/80 transition-all hover:border-primary-gold/40 hover:bg-primary-gold/15"
                >
                  {variable.token}
                </button>
              </Tooltip>
            ))}
          </div>
        </div>

        <label className="flex min-w-0 flex-col gap-1">
          <span className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-primary-gold/55">Texto da mensagem</span>
            {!isDefault && (
              <button
                type="button"
                onClick={() => s.set({ reserveWhatsappMessage: RESERVE_WHATSAPP_DEFAULT })}
                className="flex cursor-pointer items-center gap-1 text-[11px] text-primary-gold/50 underline-offset-2 hover:text-primary-gold hover:underline"
              >
                <LuRotateCcw size={11} /> Voltar ao texto padrão
              </button>
            )}
          </span>
          <textarea
            ref={textRef}
            rows={9}
            maxLength={MAX_LENGTH}
            value={message}
            placeholder={RESERVE_WHATSAPP_DEFAULT}
            onChange={(e) => s.set({ reserveWhatsappMessage: e.target.value })}
            className="w-full resize-y rounded-lg border border-primary-gold/20 bg-primary-black/50 px-3 py-2 text-sm leading-relaxed text-primary-gold outline-none transition-colors placeholder:text-primary-gold/30 focus:border-primary-gold/50"
          />
          <span className="flex justify-between gap-2 text-[11px] text-primary-gold/40">
            <span>{message.trim() ? "" : "Texto vazio: vai o texto padrão."}</span>
            <span className="tabular-nums">
              {message.length}/{MAX_LENGTH}
            </span>
          </span>
          {unknown.length > 0 && (
            <span className="text-[11px] text-orange-300/85">
              {unknown.join(", ")} não {unknown.length === 1 ? "é um dado da reserva e vai" : "são dados da reserva e vão"}{" "}
              do jeito que está escrito.
            </span>
          )}
        </label>

        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-primary-gold/55">Como chega</span>
            <div role="group" aria-label="Data da reserva de exemplo" className="flex gap-1">
              {SAMPLE_DAYS.map((d) => (
                <button
                  key={d.offset}
                  type="button"
                  aria-pressed={sampleOffset === d.offset}
                  onClick={() => setSampleOffset(d.offset)}
                  className={`cursor-pointer rounded-full border px-2.5 py-0.5 text-[11px] transition-colors ${
                    sampleOffset === d.offset
                      ? "border-primary-gold bg-primary-gold text-primary-black"
                      : "border-primary-gold/20 text-primary-gold/55 hover:border-primary-gold/50 hover:text-primary-gold"
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>
          <div className="rounded-xl border border-primary-gold/10 bg-[#0b141a] p-3">
            <div className="ml-auto w-fit max-w-[92%] rounded-lg rounded-tr-none bg-[#005c4b] px-2.5 pb-1 pt-1.5 text-[13px] leading-snug text-[#e9edef] shadow">
              <p className="whitespace-pre-wrap break-words">{whatsappFormat(preview)}</p>
              <span className="mt-0.5 flex items-center justify-end gap-1 text-[10px] text-[#e9edef]/60">
                {clock()} <LuCheckCheck size={13} className="text-[#53bdeb]" />
              </span>
            </div>
          </div>
          <p className="flex items-center gap-1.5 text-[11px] leading-relaxed text-primary-gold/45">
            <FaWhatsapp size={12} className="shrink-0" />
            Exemplo com Maria Souza, 3 adultos e 1 criança, às 19:00. A saudação segue a hora do envio.
          </p>
        </div>
      </div>
    </SettingsPanel>
  );
}
