// Quando sai o e-mail de "Reserva cancelada" ao cliente. Sem Firebase nem
// React de propósito: usado pelo servidor que envia, pelo aviso na hora de
// cancelar no admin e pelos testes.

import { templateFlag, type TemplateValues } from "@/utils/emailTemplates";
import { reserveDateKey } from "./publicReserve";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type CanceledEmailSkip =
  /** Pausado em Configurações → E-mails. */
  | "paused"
  /** Desligado para quem cancelou (cliente ou equipe), no editor do e-mail. */
  | "off"
  /** A reserva era de um dia que já passou (ex.: limpeza de quem não veio). */
  | "past"
  /** Reserva sem e-mail válido (criada no balcão). */
  | "no_email";

export interface CanceledEmailInput {
  email: unknown;
  bookingDate: unknown;
  canceledBy: "user" | "admin";
  /** Textos e opções salvos do modelo "reserve-canceled". */
  copy: TemplateValues;
  paused: boolean;
  /** Hoje em São Paulo (YYYY-MM-DD). */
  today: string;
}

/** null = pode enviar; senão, o motivo de não enviar. */
export function canceledEmailSkip(input: CanceledEmailInput): CanceledEmailSkip | null {
  if (input.paused) return "paused";
  if (!templateFlag(input.copy, input.canceledBy === "admin" ? "sendOnAdmin" : "sendOnUser")) return "off";
  const date = reserveDateKey(input.bookingDate);
  if (!date || date < input.today) return "past";
  const email = typeof input.email === "string" ? input.email.trim() : "";
  if (!EMAIL_RE.test(email) || email.length > 200) return "no_email";
  return null;
}

/** Frase para o admin, ao lado da opção de avisar o cliente. */
export const CANCELED_EMAIL_SKIP_TEXT: Record<CanceledEmailSkip, string> = {
  paused: "O e-mail de reserva cancelada está pausado em Configurações → E-mails.",
  off: "O aviso de cancelamento feito pela equipe está desligado em Configurações → E-mails.",
  past: "A reserva é de um dia que já passou: o cliente não é avisado.",
  no_email: "A reserva não tem e-mail: o cliente não é avisado.",
};
