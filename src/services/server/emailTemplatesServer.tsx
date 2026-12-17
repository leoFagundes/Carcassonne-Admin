import "server-only";
import { render } from "@react-email/components";
import { Resend } from "resend";
import type { ReactElement } from "react";
import { AccountActionEmail } from "@/components/react-email/accountActionEmail";
import { RentalOrderEmail, rentalOrderValues } from "@/components/react-email/rentalOrderEmail";
import { RentalRefundEmail, rentalRefundValues } from "@/components/react-email/rentalRefundEmail";
import {
  ReserveCanceledEmail,
  StaffReservationEmail,
  canceledReservationValues,
  staffReservationValues,
} from "@/components/react-email/clientResponseTemplate";
import { RentalStaffEmail, rentalStaffValues, type RentalStaffEmailProps } from "@/components/react-email/rentalStaffEmail";
import { formatDateBR } from "@/rental/dates";
import { loadReservationEmailConfig } from "@/services/reservationEmailServer";
import { todaySP, addDays } from "@/rental/dates";
import {
  EMAIL_TEMPLATE_COLLECTION,
  fillTemplate,
  mergeTemplate,
  type EmailTemplateId,
  type TemplateValues,
} from "@/utils/emailTemplates";
import { EMAIL_SWITCHES, isEmailPaused, type EmailKind, type EmailSwitches } from "@/utils/emailCatalog";
import { siteUrl } from "./accountEmails";
import { getAdminDb } from "./firebaseAdmin";

// Textos editados dos e-mails automáticos (Configurações → E-mails). Cache
// curto: muitos envios seguidos não leem o banco toda vez, e o que o admin
// salva vale em até um minuto.
const CACHE_MS = 60_000;
const cache = new Map<EmailTemplateId, { at: number; value: TemplateValues }>();

export async function loadEmailTemplate(id: EmailTemplateId): Promise<TemplateValues> {
  const hit = cache.get(id);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  let value: TemplateValues;
  try {
    const snap = await getAdminDb().collection(EMAIL_TEMPLATE_COLLECTION).doc(id).get();
    value = mergeTemplate(id, snap.exists ? (snap.data() as Record<string, unknown>) : null);
  } catch (error) {
    // Falha na leitura: o e-mail sai com o texto padrão (nunca deixa de sair).
    console.error(`Erro ao ler o modelo de e-mail ${id}; usando o padrão:`, error);
    value = mergeTemplate(id, null);
  }
  cache.set(id, { at: Date.now(), value });
  return value;
}

// E-mails pausados no admin (o olho em Configurações → E-mails). Cache curto:
// pausar ou ligar vale em até 20 segundos.
const SWITCH_CACHE_MS = 20_000;
let switchCache: { at: number; value: EmailSwitches } | null = null;

/**
 * O e-mail pode sair? Pausado no admin → não. Se a leitura falhar, sai (um
 * problema no banco nunca deixa o cliente sem e-mail). O teste do editor não
 * passa por aqui: sempre sai.
 */
export async function isEmailEnabled(kind: EmailKind): Promise<boolean> {
  if (!switchCache || Date.now() - switchCache.at >= SWITCH_CACHE_MS) {
    try {
      const snap = await getAdminDb().collection(EMAIL_SWITCHES.collection).doc(EMAIL_SWITCHES.doc).get();
      switchCache = { at: Date.now(), value: (snap.exists ? snap.data() : {}) as EmailSwitches };
    } catch (error) {
      console.error("Erro ao ler os e-mails pausados; enviando normalmente:", error);
      return true;
    }
  }
  if (!isEmailPaused(switchCache.value, kind)) return true;
  console.info(`E-mail "${kind}" pausado no admin: não foi enviado.`);
  return false;
}

/** E-mail de exemplo (prévia e teste) com os textos informados. */
async function sampleEmail(id: EmailTemplateId, copy: TemplateValues): Promise<{ subject: string; element: ReactElement }> {
  const today = todaySP();
  const link = `${siteUrl()}/conta/acao?mode=exemplo&oobCode=exemplo`;
  switch (id) {
    case "reserve-staff": {
      // Imagens: as do e-mail de reserva do cliente (mesmo banner e rodapé)
      const config = await loadReservationEmailConfig();
      const [year, month, day] = addDays(today, 2).split("-");
      const props = {
        name: "Maria Souza",
        code: "R4X9",
        bookingDate: { day, month, year },
        time: "19:00",
        adults: 4,
        childs: 0,
        email: "maria@exemplo.com",
        phone: "(61) 99999-0000",
        observation: "Aniversário da minha irmã, se puder uma mesa perto da janela.",
      };
      return {
        subject: fillTemplate(copy.subject, staffReservationValues(props)),
        element: <StaffReservationEmail {...props} config={config} copy={copy} adminUrl={`${siteUrl()}/myreserves`} />,
      };
    }
    case "reserve-canceled": {
      // Exemplo cancelado pela equipe, com motivo: mostra todas as partes
      const config = await loadReservationEmailConfig();
      const [year, month, day] = addDays(today, 2).split("-");
      const props = {
        name: "Maria Souza",
        code: "R4X9",
        bookingDate: { day, month, year },
        time: "19:00",
        adults: 4,
        childs: 0,
        canceledBy: "admin" as const,
        reason: "O pub vai fechar mais cedo neste dia para um evento fechado.",
      };
      return {
        subject: fillTemplate(copy.subject, canceledReservationValues(props)),
        element: <ReserveCanceledEmail {...props} config={config} copy={copy} reserveUrl={`${siteUrl()}/reserve`} />,
      };
    }
    case "rental-order": {
      const items = [
        { gameName: "Catan", startDate: today, dueDate: addDays(today, 7), price: 4500 },
        { gameName: "Ticket to Ride", startDate: today, dueDate: addDays(today, 7), price: 4500 },
      ];
      const props = {
        customerName: "Maria",
        code: "K7P2QX",
        items,
        total: 9000,
        rulesUrl: `${siteUrl()}/aluguel/regras`,
      };
      return {
        subject: fillTemplate(copy.subject, rentalOrderValues({ ...props, count: items.length })),
        element: <RentalOrderEmail {...props} copy={copy} />,
      };
    }
    case "rental-refund": {
      const props = {
        customerName: "Maria",
        code: "K7P2QX",
        amount: 4500,
        reason: "Cancelamento do aluguel de Catan pelo cliente, com reembolso integral.",
      };
      return {
        subject: fillTemplate(copy.subject, rentalRefundValues(props)),
        element: <RentalRefundEmail {...props} copy={copy} />,
      };
    }
    case "rental-staff-paid":
    case "rental-staff-refund": {
      const kind = id === "rental-staff-paid" ? "paid" : "refund";
      const props: RentalStaffEmailProps = {
        kind,
        code: "K7P2QX",
        customer: { name: "Maria Souza", email: "maria@exemplo.com", phone: "(61) 99999-0000", cpf: "123.456.789-09" },
        origin: "Site (o próprio cliente)",
        createdAt: `${formatDateBR(today, true)} 14:32`,
        items: [
          {
            gameName: "Catan",
            unitLabel: "Cópia 1",
            startDate: formatDateBR(addDays(today, 1), true),
            dueDate: formatDateBR(addDays(today, 8), true),
            days: 7,
            price: 5000,
            videoPrice: 500,
            ...(kind === "refund" ? { status: "cancelado" } : {}),
          },
          {
            gameName: "Ticket to Ride",
            unitLabel: "Cópia 2",
            startDate: formatDateBR(addDays(today, 1), true),
            dueDate: formatDateBR(addDays(today, 8), true),
            days: 7,
            price: 4000,
            ...(kind === "refund" ? { status: "reservado" } : {}),
          },
        ],
        total: 9000,
        payment: { method: "Pix", channel: "Página do Mercado Pago", paymentId: "123456789", paidAt: `${formatDateBR(today, true)} 14:35`, fee: 89, net: 8911 },
        ...(kind === "refund"
          ? { refund: { amount: 5000, reason: "Cancelamento do aluguel de Catan pelo cliente, com reembolso integral.", refundedTotal: 5000, remaining: 4000 } }
          : {}),
        adminUrl: `${siteUrl()}/aluguel-admin?tab=alugueis`,
      };
      return {
        subject: fillTemplate(copy.subject, rentalStaffValues(props)),
        element: <RentalStaffEmail {...props} copy={copy} />,
      };
    }
    case "account-verify":
    case "account-reset":
      return {
        subject: copy.subject,
        element: <AccountActionEmail kind={id === "account-verify" ? "verify" : "reset"} link={link} copy={copy} />,
      };
  }
}

/** HTML da prévia do editor, com os textos ainda não salvos. */
export async function renderEmailPreview(
  id: EmailTemplateId,
  draft: Record<string, unknown>,
): Promise<{ html: string; subject: string }> {
  const { subject, element } = await sampleEmail(id, mergeTemplate(id, draft));
  return { html: await render(element), subject };
}

const TEST_FROM = "Carcassonne Pub <conta@carcassonnepub.com.br>";

/** Envia o e-mail de exemplo com a versão salva (o assunto ganha "[Teste]"). */
export async function sendEmailTemplateTest(id: EmailTemplateId, to: string): Promise<void> {
  cache.delete(id); // acabou de salvar: lê de novo
  const { subject, element } = await sampleEmail(id, await loadEmailTemplate(id));
  const result = await new Resend(process.env.RESEND_API_KEY).emails.send({
    from: TEST_FROM,
    to,
    subject: `[Teste] ${subject}`,
    react: element,
  });
  if (result.error) throw new Error(`Falha ao enviar e-mail: ${result.error.message}`);
}
