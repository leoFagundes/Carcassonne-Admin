import "server-only";
import { Resend } from "resend";
import type { RentalCustomerType, RentalOrderType, RentalSettingsType, RentalStatus, RentalType } from "@/types";
import {
  RentalStaffEmail,
  rentalStaffValues,
  type RentalStaffEmailProps,
} from "@/components/react-email/rentalStaffEmail";
import { mergeRentalSettings } from "@/rental/defaults";
import { formatDateBR } from "@/rental/dates";
import { formatBRL } from "@/rental/money";
import { formatCpf } from "@/rental/cpf";
import { extraTimeLabel } from "@/rental/customTime";
import { feeSplit } from "@/rental/stats";
import { fillTemplate } from "@/utils/emailTemplates";
import { mergePubInfo, reserveStaffEmails } from "@/utils/generalSettings";
import { loadGeneralConfigs } from "@/services/generalConfigsServer";
import { isEmailEnabled, loadEmailTemplate } from "./emailTemplatesServer";
import { siteUrl } from "./accountEmails";
import { getAdminDb } from "./firebaseAdmin";

const FROM_ADDRESS = "Carcassonne Pub <aluguel@carcassonnepub.com.br>";

const STATUS_TEXT: Record<RentalStatus, string> = {
  awaiting_payment: "aguardando pagamento",
  reserved: "reservado",
  picked_up: "com o cliente",
  returned: "devolvido",
  canceled: "cancelado",
};

const METHOD_TEXT: Record<NonNullable<NonNullable<RentalOrderType["payment"]>["method"]>, string> = {
  pix: "Pix",
  card: "Cartão",
  other: "Saldo do Mercado Pago",
};

const dateTime = (ms: number) =>
  new Date(ms).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

/** Link do admin que já abre o pedido. */
export const adminOrderUrl = (orderId: string) => `${siteUrl()}/aluguel-admin?tab=alugueis&pedido=${encodeURIComponent(orderId)}`;

/**
 * Quem recebe: o "E-mail da equipe" do aluguel (Configurações → E-mails → Avisos do aluguel) ou,
 * sem ele, os e-mails da equipe de Configurações → Geral.
 */
async function staffRecipients(settings: RentalSettingsType): Promise<string[]> {
  const own = settings.staffEmail?.trim();
  if (own) return [own];
  const configs = await loadGeneralConfigs();
  return reserveStaffEmails(configs?.staffReserveEmails, mergePubInfo(configs?.pubInfo).email);
}

/** Monta os dados do e-mail a partir do pedido salvo (aluguéis, cliente e pagamento). */
async function buildProps(
  kind: RentalStaffEmailProps["kind"],
  orderId: string,
  refund?: { amount: number; reason: string },
): Promise<{ props: Omit<RentalStaffEmailProps, "copy">; settings: RentalSettingsType } | null> {
  const db = getAdminDb();
  const orderSnap = await db.collection("rentalOrders").doc(orderId).get();
  if (!orderSnap.exists) return null;
  const order = orderSnap.data() as RentalOrderType;

  const [rentalSnaps, customerSnap, settingsSnap] = await Promise.all([
    order.rentalIds.length ? db.getAll(...order.rentalIds.map((id) => db.collection("rentals").doc(id))) : Promise.resolve([]),
    order.customerUid ? db.collection("rentalCustomers").doc(order.customerUid).get() : Promise.resolve(null),
    db.collection("rental-config").doc("settings").get(),
  ]);
  const rentals = new Map(rentalSnaps.filter((s) => s.exists).map((s) => [s.id, s.data() as RentalType]));
  const customerDoc = customerSnap?.exists ? (customerSnap.data() as RentalCustomerType) : null;
  const settings = mergeRentalSettings(settingsSnap.exists ? (settingsSnap.data() as Partial<RentalSettingsType>) : undefined);

  const items = order.items.map((item) => {
    const rental = rentals.get(item.rentalId);
    return {
      gameName: item.gameName,
      ...(rental?.unitLabel ? { unitLabel: rental.unitLabel } : {}),
      startDate: rental ? formatDateBR(rental.startDate, true) : formatDateBR(order.startDate, true),
      dueDate: rental ? formatDateBR(rental.dueDate, true) : "—",
      ...(rental?.rentalDays ? { days: rental.rentalDays } : {}),
      price: item.price,
      ...(item.videoPrice ? { videoPrice: item.videoPrice } : {}),
      ...(rental?.extraTime
        ? { extra: `Tempo combinado no balcão: ${extraTimeLabel(rental.extraTime, formatBRL)} (${formatBRL(rental.extraTime.total)})` }
        : {}),
      ...(kind === "refund" && rental ? { status: STATUS_TEXT[rental.status] } : {}),
    };
  });

  const payment = order.payment;
  const refundedTotal = payment?.refundedTotal ?? 0;
  const props: Omit<RentalStaffEmailProps, "copy"> = {
    kind,
    code: order.code,
    ...(order.isTest ? { isTest: true } : {}),
    customer: {
      name: order.customer.name,
      email: order.customer.email || undefined,
      phone: order.customer.phone || customerDoc?.phone || undefined,
      ...(customerDoc?.cpf ? { cpf: formatCpf(customerDoc.cpf) } : {}),
    },
    origin: order.origin === "admin" ? `Balcão${order.createdBy?.name ? ` (criado por ${order.createdBy.name})` : ""}` : "Site (o próprio cliente)",
    ...(order.createdAt ? { createdAt: dateTime(order.createdAt.toMillis()) } : {}),
    items,
    total: order.total,
    payment: {
      method: payment?.method ? METHOD_TEXT[payment.method] : "Mercado Pago",
      ...(payment ? { channel: payment.channel === "pix" ? "Pix direto (QR gerado no balcão)" : "Página do Mercado Pago" } : {}),
      ...(payment?.providerPaymentId ? { paymentId: payment.providerPaymentId } : {}),
      ...(payment?.paidAt ? { paidAt: dateTime(payment.paidAt) } : {}),
      ...(payment?.fee !== undefined
        ? (() => {
            const split = feeSplit({ amount: order.total, fee: payment.fee, advanceFee: payment.advanceFee, netAmount: payment.netAmount });
            return { fee: split.sale, ...(split.advance > 0 ? { advanceFee: split.advance } : {}), net: split.net };
          })()
        : {}),
    },
    ...(kind === "refund" && refund
      ? {
          refund: {
            amount: refund.amount,
            reason: refund.reason,
            // O reembolso já foi gravado; se ainda não, conta este
            refundedTotal: Math.max(refundedTotal, refund.amount),
            remaining: Math.max(0, order.total - Math.max(refundedTotal, refund.amount)),
          },
        }
      : {}),
    adminUrl: adminOrderUrl(orderId),
  };
  return { props, settings };
}

/**
 * Avisa a equipe: pagamento online aprovado ("paid") ou valor devolvido
 * ("refund"), com todos os detalhes do pedido. Pausado no admin ou sem
 * destinatário, não sai. Falha só vai para o log (nunca atrapalha o pedido).
 */
export async function sendStaffOrderEmail(
  kind: RentalStaffEmailProps["kind"],
  orderId: string,
  refund?: { amount: number; reason: string },
): Promise<void> {
  try {
    if (!(await isEmailEnabled(kind === "paid" ? "rental-staff-paid" : "rental-staff-refund"))) return;
    const built = await buildProps(kind, orderId, refund);
    if (!built) return;
    const to = await staffRecipients(built.settings);
    if (!to.length) return;
    const copy = await loadEmailTemplate(kind === "paid" ? "rental-staff-paid" : "rental-staff-refund");
    const result = await new Resend(process.env.RESEND_API_KEY).emails.send({
      from: FROM_ADDRESS,
      to,
      subject: `${built.props.isTest ? "[Teste] " : ""}${fillTemplate(copy.subject, rentalStaffValues(built.props))}`,
      react: <RentalStaffEmail {...built.props} copy={copy} />,
    });
    if (result.error) throw new Error(result.error.message);
  } catch (error) {
    console.error(`Erro ao enviar o e-mail da equipe (${kind}) do pedido ${orderId}:`, error);
  }
}
