import "server-only";
import { Resend } from "resend";
import type { DocumentData } from "firebase-admin/firestore";
import {
  ReserveCanceledEmail,
  canceledReservationValues,
} from "@/components/react-email/clientResponseTemplate";
import { canceledEmailSkip, type CanceledEmailSkip } from "@/reserves/canceledEmail";
import { todaySP } from "@/rental/dates";
import { fillTemplate } from "@/utils/emailTemplates";
import { loadReservationEmailConfig } from "@/services/reservationEmailServer";
import { isEmailEnabled, loadEmailTemplate } from "./emailTemplatesServer";
import { siteUrl } from "./accountEmails";

const FROM_ADDRESS = "Carcassonne Reservas <reservas@carcassonnepub.com.br>";

export type CanceledEmailResult = { sent: true } | { sent: false; skipped: CanceledEmailSkip };

const text = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const count = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

/**
 * "Reserva cancelada" ao cliente, com os dados do documento da reserva já
 * cancelada. Respeita a pausa, as opções de quem cancelou, reserva de dia que
 * já passou e reserva sem e-mail. Erro no envio é lançado (quem chama decide).
 */
export async function sendReserveCanceledEmail(data: DocumentData): Promise<CanceledEmailResult> {
  const canceledBy = data.canceledBy === "admin" ? "admin" : "user";
  const [enabled, copy] = await Promise.all([isEmailEnabled("reserve-canceled"), loadEmailTemplate("reserve-canceled")]);
  const skipped = canceledEmailSkip({
    email: data.email,
    bookingDate: data.bookingDate,
    canceledBy,
    copy,
    paused: !enabled,
    today: todaySP(),
  });
  if (skipped) return { sent: false, skipped };

  const b = data.bookingDate as Record<string, unknown>;
  const props = {
    name: text(data.name, 80) || "cliente",
    code: text(data.code, 20).replace(/^#/, ""),
    bookingDate: { day: String(b.day).padStart(2, "0"), month: String(b.month).padStart(2, "0"), year: String(b.year) },
    time: text(data.time, 10),
    adults: count(data.adults),
    childs: count(data.childs),
    canceledBy,
    reason: text(data.canceledReason, 500) || undefined,
  } as const;

  const config = await loadReservationEmailConfig();
  const result = await new Resend(process.env.RESEND_API_KEY).emails.send({
    from: FROM_ADDRESS,
    to: text(data.email),
    subject: fillTemplate(copy.subject, canceledReservationValues(props)),
    react: <ReserveCanceledEmail {...props} config={config} copy={copy} reserveUrl={`${siteUrl()}/reserve`} />,
  });
  if (result.error) throw new Error(`Falha ao enviar e-mail: ${result.error.message}`);
  return { sent: true };
}
