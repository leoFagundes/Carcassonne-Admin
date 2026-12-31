"use client";

import { useEffect, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { LuCalendarX, LuMail, LuX } from "react-icons/lu";
import { useBackToClose } from "@/components/useBackToClose";
import { db } from "@/services/firebaseConfig";
import { todaySP } from "@/rental/dates";
import { CANCELED_EMAIL_SKIP_TEXT, canceledEmailSkip, type CanceledEmailSkip } from "@/reserves/canceledEmail";
import { EMAIL_SWITCHES, isEmailPaused, type EmailSwitches } from "@/utils/emailCatalog";
import { EMAIL_TEMPLATE_COLLECTION, mergeTemplate, templateFlag } from "@/utils/emailTemplates";
import type { ReserveType } from "@/types";

type EmailPlan =
  | "loading"
  /** O e-mail não sai (pausado, desligado, dia passado, sem e-mail). */
  | { skip: CanceledEmailSkip }
  /** Sai: `ask` = o admin escolhe na hora ("Perguntar antes de enviar"). */
  | { skip: null; ask: boolean };

/** O que acontece com o e-mail ao cliente se a equipe cancelar esta reserva. */
function useAdminCancelEmail(reserve: ReserveType): EmailPlan {
  const [plan, setPlan] = useState<EmailPlan>("loading");
  useEffect(() => {
    let alive = true;
    (async () => {
      let copy = mergeTemplate("reserve-canceled", null);
      let paused = false;
      try {
        const [tpl, sw] = await Promise.all([
          getDoc(doc(db, EMAIL_TEMPLATE_COLLECTION, "reserve-canceled")),
          getDoc(doc(db, EMAIL_SWITCHES.collection, EMAIL_SWITCHES.doc)),
        ]);
        copy = mergeTemplate("reserve-canceled", tpl.exists() ? tpl.data() : null);
        paused = isEmailPaused(sw.data() as EmailSwitches | undefined, "reserve-canceled");
      } catch (error) {
        // Sem leitura, vale o padrão (o servidor confere de novo antes de enviar)
        console.error("Erro ao ler as opções do e-mail de cancelamento:", error);
      }
      if (!alive) return;
      const skip = canceledEmailSkip({
        email: reserve.email,
        bookingDate: reserve.bookingDate,
        canceledBy: "admin",
        copy,
        paused,
        today: todaySP(),
      });
      setPlan(skip ? { skip } : { skip: null, ask: templateFlag(copy, "askOnAdmin") });
    })();
    return () => {
      alive = false;
    };
  }, [reserve.email, reserve.bookingDate]);
  return plan;
}

const dangerButton =
  "px-4 py-1.5 text-sm rounded-lg border border-invalid-color/40 text-invalid-color bg-invalid-color/10 hover:bg-invalid-color/20 transition-all cursor-pointer disabled:opacity-30 disabled:cursor-wait";
const quietButton =
  "px-4 py-1.5 text-sm rounded-lg border border-primary-gold/20 text-primary-gold/60 hover:text-primary-gold hover:border-primary-gold/40 transition-all cursor-pointer";

/**
 * Confirmação de cancelar pelo admin: motivo opcional (fica na reserva e vai
 * no e-mail). Com "Perguntar antes de enviar" ligado, o admin escolhe entre
 * cancelar avisando o cliente ou sem avisar; desligado, o aviso sai sempre.
 */
export default function CancelReserveDialog({
  reserve,
  onClose,
  onConfirm,
}: {
  reserve: ReserveType;
  onClose: () => void;
  onConfirm: (options: { reason: string; notify: boolean }) => void;
}) {
  const plan = useAdminCancelEmail(reserve);
  const [reason, setReason] = useState("");
  const willEmail = plan !== "loading" && plan.skip === null;
  const asking = willEmail && plan.ask;
  const people = reserve.adults + reserve.childs;
  const { day, month, year } = reserve.bookingDate;
  const confirm = (notify: boolean) => onConfirm({ reason: reason.trim(), notify });

  useBackToClose(true, onClose, { esc: false });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/70 backdrop-blur-sm px-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="cancel-reserve-title"
        className="modal-skin bg-secondary-black border border-invalid-color/30 rounded-2xl w-full max-w-[440px] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3 border-b border-invalid-color/20">
          <span id="cancel-reserve-title" className="text-sm font-semibold text-invalid-color flex items-center gap-2">
            <LuCalendarX size={14} />
            Cancelar a reserva #{reserve.code}
          </span>
          <button
            onClick={onClose}
            aria-label="Fechar"
            className="p-1.5 rounded-lg border border-primary-gold/20 hover:border-primary-gold/50 text-primary-gold/50 hover:text-primary-gold transition-all cursor-pointer"
          >
            <LuX size={13} />
          </button>
        </div>

        <div className="px-5 py-4 flex flex-col gap-4">
          <p className="text-sm text-primary-gold/70">
            <span className="font-semibold text-primary-gold">{reserve.name}</span> · {day}/{month}/{year} às{" "}
            {reserve.time} · {people} {people === 1 ? "pessoa" : "pessoas"}
          </p>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs text-primary-gold/50">Motivo (opcional)</span>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={500}
              rows={2}
              autoFocus
              placeholder="Ex.: o pub vai fechar mais cedo neste dia"
              className="bg-primary-black/50 border border-primary-gold/20 rounded-lg px-3 py-2 text-sm text-primary-gold placeholder:text-primary-gold/25 focus:outline-none focus:border-primary-gold/50 transition-colors resize-none"
            />
            <span className="text-[11px] text-primary-gold/40">
              Fica registrado na reserva{willEmail ? " e aparece no e-mail, se o cliente for avisado" : ""}.
            </span>
          </label>

          <div className="flex items-start gap-2 rounded-lg border border-primary-gold/15 bg-primary-black/30 px-3 py-2.5 text-xs leading-snug">
            <LuMail size={14} className="mt-px shrink-0 text-primary-gold/60" />
            {plan === "loading" ? (
              <span className="text-primary-gold/40">Conferindo o aviso por e-mail...</span>
            ) : plan.skip ? (
              <span className="text-primary-gold/50">{CANCELED_EMAIL_SKIP_TEXT[plan.skip]}</span>
            ) : (
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-primary-gold/80">
                  {asking ? "Enviar o e-mail de cancelamento ao cliente?" : "O cliente recebe o e-mail de cancelamento."}
                </span>
                <span className="truncate text-[11px] text-primary-gold/40">{reserve.email}</span>
              </span>
            )}
          </div>

          <div className="flex flex-wrap gap-2 justify-end">
            <button onClick={onClose} className={quietButton}>
              Voltar
            </button>
            {asking ? (
              <>
                <button onClick={() => confirm(false)} className={quietButton}>
                  Cancelar sem avisar
                </button>
                <button onClick={() => confirm(true)} className={`${dangerButton} flex items-center gap-1.5`}>
                  <LuMail size={13} /> Cancelar e avisar
                </button>
              </>
            ) : (
              <button disabled={plan === "loading"} onClick={() => confirm(willEmail)} className={dangerButton}>
                Cancelar reserva
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
