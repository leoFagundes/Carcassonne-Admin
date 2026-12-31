"use client";

import Link from "next/link";
import { LuCalendarCheck, LuCheck, LuPartyPopper, LuUsers, LuX } from "react-icons/lu";
import type { ContactReserve } from "@/reserves/publicReserve";

/** Do aparelho ou pelo código vem com código (altera e cancela); da consulta por e-mail, sem (só ver). */
type CardReserve = ContactReserve & { code?: string; editable?: boolean };

const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

/** "Sexta, 05/12" (ou "Hoje"/"Amanhã"). */
export function reserveDayLabel(date: string, today: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const wd = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  const [ty, tm, td] = today.split("-").map(Number);
  const diff = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(ty, tm - 1, td)) / 86_400_000);
  const dm = `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}`;
  return diff === 0 ? `Hoje, ${dm}` : diff === 1 ? `Amanhã, ${dm}` : `${wd}, ${dm}`;
}

function StatusChip({ r }: { r: CardReserve }) {
  if (r.status === "canceled")
    return (
      <span className="flex shrink-0 items-center gap-1 rounded-full border border-invalid-color/40 bg-invalid-color/10 px-2 py-0.5 text-[11px] font-semibold text-invalid-color">
        <LuX size={11} /> Cancelada
      </span>
    );
  if (r.arrived)
    return (
      <span className="flex shrink-0 items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-400/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
        <LuPartyPopper size={11} /> Você chegou
      </span>
    );
  return (
    <span className="flex shrink-0 items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-400/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
      <LuCheck size={11} strokeWidth={3} /> Confirmada
    </span>
  );
}

/**
 * Uma reserva do cliente: dia, horário, pessoas e a situação de agora. Com o
 * código (reserva deste aparelho), mostra o código, o "Cancelar reserva" e, quando dá, o "Alterar reserva".
 */
export default function ReserveCard({
  r,
  today,
  onForget,
  onEdit,
}: {
  r: CardReserve;
  today: string;
  onForget?: () => void;
  /** Já na página de consulta: abre a alteração ali mesmo, sem trocar de página. */
  onEdit?: (code: string) => void;
}) {
  const { code } = r;
  const people = r.adults + r.childs;
  return (
    <div className="flex w-full flex-col gap-2 rounded-xl border border-primary-gold/25 bg-secondary-black/70 p-3 text-left backdrop-blur-sm">
      <div className="flex items-start gap-2.5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-gold/10 text-primary-gold">
          <LuCalendarCheck size={18} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-sm font-bold text-primary-gold">
            {reserveDayLabel(r.date, today)} · {r.time}h
          </span>
          <span className="flex flex-wrap items-center gap-x-1 text-[11px] text-primary-gold/60">
            <LuUsers size={11} className="shrink-0" />
            {r.firstName ? `${r.firstName} · ` : ""}
            {people} {people === 1 ? "pessoa" : "pessoas"}
            {r.code && <span className="font-mono tracking-wider"> · {r.code}</span>}
          </span>
        </span>
        <StatusChip r={r} />
      </div>
      {(r.status === "confirmed" && !r.arrived && r.code) || onForget ? (
        <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1 text-[11px]">
          {onForget && (
            <button type="button" onClick={onForget} className="text-primary-gold/40 transition-colors hover:text-primary-gold/80">
              Esquecer neste aparelho
            </button>
          )}
          {r.editable &&
            code &&
            (onEdit ? (
              <button type="button" onClick={() => onEdit(code)} className="cursor-pointer font-semibold text-primary-gold/70 transition-colors hover:text-primary-gold">
                Alterar reserva
              </button>
            ) : (
              <Link href={`/minhas-reservas?codigo=${encodeURIComponent(code)}`} className="font-semibold text-primary-gold/70 transition-colors hover:text-primary-gold">
                Alterar reserva
              </Link>
            ))}
          {r.status === "confirmed" && !r.arrived && r.code && (
            <Link href={`/cancelreserve?codigo=${encodeURIComponent(r.code)}`} className="font-semibold text-primary-gold/70 transition-colors hover:text-primary-gold">
              Cancelar reserva
            </Link>
          )}
        </div>
      ) : null}
    </div>
  );
}
