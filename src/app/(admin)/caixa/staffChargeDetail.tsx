"use client";

import { useEffect, useRef } from "react";
import { LuExternalLink, LuPencilLine, LuReceipt, LuX } from "react-icons/lu";
import { useBackToClose } from "@/components/useBackToClose";
import { usePermissions } from "@/permissions/PermissionsProvider";
import type { CashStaffCharge, StaffChargeOrigin } from "@/caixa/types";
import { brl, dayLabel, stampLabel } from "./cashShared";

export type StaffChargeEntry = { date?: string; charge: CashStaffCharge };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function OriginCard({ origin, day, canOpen }: { origin: StaffChargeOrigin; day?: string; canOpen: boolean }) {
  const workday = origin.workday ?? day;
  const head = [
    origin.numbers.length ? `${origin.numbers.length === 1 ? "Comanda" : "Comandas"} ${origin.numbers.join(", ")}` : "Conta",
    origin.tables.length ? `${origin.tables.length === 1 ? "Mesa" : "Mesas"} ${origin.tables.join(", ")}` : "",
  ].filter(Boolean);
  const closed = [origin.closedAt ? `fechada em ${stampLabel(origin.closedAt)}` : "", origin.closedByName ? `por ${origin.closedByName}` : ""].filter(Boolean).join(" ");
  const whole = origin.cents >= origin.totalCents;
  return (
    <li className="flex flex-col gap-2 rounded-xl border border-primary-gold/15 bg-secondary-black/50 p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="flex items-center gap-1.5 text-sm font-semibold text-primary-gold">
          <LuReceipt size={13} aria-hidden className="text-primary-gold/60" />
          {head.join(" · ")}
        </span>
        {closed && <span className="text-[11px] text-primary-gold/45">{closed}</span>}
      </div>
      {canOpen && workday && (
        <a
          href={`/pedidos?aba=contas&dia=${workday}&conta=${encodeURIComponent(origin.contaId)}`}
          target="_blank"
          rel="noopener"
          className="flex w-fit items-center gap-1 rounded-md text-[11px] text-primary-gold/60 underline decoration-primary-gold/25 underline-offset-4 hover:text-primary-gold hover:decoration-primary-gold"
        >
          <LuExternalLink size={11} aria-hidden /> Abrir a conta em Pedidos
        </a>
      )}
      {origin.part && (
        <span className="w-fit rounded-md border border-primary-gold/20 px-1.5 py-0.5 text-[11px] text-primary-gold/70">Conta dividida · pagou a parte “{origin.part}”</span>
      )}
      {origin.items.length > 0 ? (
        <ul className="flex flex-col text-sm">
          {origin.items.map((item, i) => (
            <li key={i} className="flex items-baseline gap-2 border-b border-primary-gold/[0.06] py-1 last:border-b-0">
              <span className="w-8 shrink-0 tabular-nums text-primary-gold/55">{item.qty}×</span>
              <span className="min-w-0 flex-1 text-primary-gold/90">
                {item.label}
                {item.detail && <span className="block text-[11px] text-primary-gold/45">{item.detail}</span>}
              </span>
              <span className="tabular-nums text-primary-gold/80">{brl(item.cents)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-primary-gold/45">A conta não tinha itens gravados.</p>
      )}
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-t border-primary-gold/10 pt-2 text-xs">
        <span className="text-primary-gold/55">Total da conta {brl(origin.totalCents)}</span>
        <span className="font-semibold text-primary-gold">
          {whole ? "Toda descontada do repique" : `Descontado do repique: ${brl(origin.cents)}`}
        </span>
      </div>
      {origin.part && <p className="text-[11px] text-primary-gold/40">Os itens são os da conta toda, incluindo as outras partes.</p>}
    </li>
  );
}

/**
 * O que foi consumido (janela ao clicar num consumo da equipe): as contas de
 * Pedidos de onde veio, com os itens. Lançado à mão no Caixa: só o valor.
 */
export default function StaffChargeDetail({ title, entries, onClose }: { title: string; entries: StaffChargeEntry[]; onClose: () => void }) {
  const { can } = usePermissions();
  // A aba Contas de Pedidos é de quem acompanha e fecha as comandas
  const canOpen = can("pedidos.aovivo") && can("pedidos.fechar");
  useBackToClose(true, onClose, { esc: false });
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const total = entries.reduce((s, e) => s + e.charge.cents, 0);
  const contas = entries.reduce((s, e) => s + (e.charge.from?.length ?? 0), 0);
  const manual = entries.filter((e) => !e.charge.from?.length);

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/60 backdrop-blur-[3px] sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className="modal-skin flex max-h-[88vh] w-full max-w-lg flex-col gap-3 rounded-t-2xl border border-primary-gold/25 bg-primary-black p-4 shadow-card sm:rounded-2xl sm:p-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col">
            <h2 className="text-base font-bold text-primary-gold">{title}</h2>
            <span className="text-xs text-primary-gold/55">
              {brl(total)} descontado do repique
              {contas > 0 ? ` · ${plural(contas, "conta de Pedidos", "contas de Pedidos")}` : ""}
              {manual.length > 0 ? ` · ${plural(manual.length, "lançado à mão", "lançados à mão")}` : ""}
            </span>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-primary-gold/20 text-primary-gold/70 hover:border-primary-gold/50 hover:text-primary-gold cursor-pointer"
          >
            <LuX size={16} />
          </button>
        </div>

        <div className="-mx-1 flex min-h-0 flex-col gap-4 overflow-y-auto px-1 pb-1">
          {entries.map(({ date, charge }) => (
            <section key={`${date ?? ""}:${charge.id}`} className="flex flex-col gap-2">
              {date && (
                <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-primary-gold/55">
                  {dayLabel(date)} · {brl(charge.cents)}
                </span>
              )}
              {charge.originalCents ? (
                <p className="rounded-xl border border-[#ffd36b]/30 bg-[#ffd36b]/[0.06] px-3 py-2 text-xs text-[#ffd36b]">
                  Corrigido no Caixa: veio de Pedidos como {brl(charge.originalCents)} e ficou {brl(charge.cents)}.
                </p>
              ) : null}
              {charge.from?.length ? (
                <ul className="flex flex-col gap-2">
                  {charge.from.map((o) => (
                    <OriginCard key={o.contaId} origin={o} day={date} canOpen={canOpen} />
                  ))}
                </ul>
              ) : (
                <p className="flex items-center gap-1.5 rounded-xl border border-dashed border-primary-gold/15 px-3 py-2 text-xs text-primary-gold/55">
                  <LuPencilLine size={12} aria-hidden /> {brl(charge.cents)} lançado à mão no Fechar o dia, sem os itens.
                </p>
              )}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
