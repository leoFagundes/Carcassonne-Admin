import "server-only";
import type {
  CreateCheckoutInput,
  CreatePixInput,
  PaymentProvider,
  ProviderPayment,
} from "./provider";
import { idempotencyHeader } from "./idempotency";

export class ProviderError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

const BASE_URL = "https://api.mercadopago.com";

const STATUSES: ProviderPayment["status"][] = [
  "approved",
  "pending",
  "in_process",
  "rejected",
  "cancelled",
  "refunded",
  "charged_back",
];

/** ISO 8601 com offset -03:00 (America/Sao_Paulo, sem horário de verão). */
function toSaoPauloIso(ms: number): string {
  const shifted = new Date(ms - 3 * 60 * 60 * 1000);
  return shifted.toISOString().replace("Z", "-03:00");
}

const toReais = (cents: number) => Math.round(cents) / 100;
const toCents = (reais: number) => Math.round(reais * 100);

type MpPayment = {
  id: number | string;
  status?: string;
  transaction_amount?: number;
  currency_id?: string;
  external_reference?: string | null;
  payment_type_id?: string;
  payment_method_id?: string;
  date_approved?: string | null;
  fee_details?: { type?: string; amount?: number; fee_payer?: string }[];
  /** Todas as cobranças; traz taxas que o fee_details não lista (ex.: antecipação do cartão). */
  charges_details?: { name?: string; type?: string; accounts?: { from?: string }; amounts?: { original?: number } }[];
  transaction_details?: { net_received_amount?: number };
};

/** Nome da taxa de antecipação (receber o cartão na hora) no charges_details. */
const ADVANCE_FEE = "financed_advance_fee";

/**
 * Tarifas pagas pelo pub, separadas: a de venda e a de antecipação. O
 * charges_details tem todas; o fee_details só a de venda, então fica de reserva.
 */
function collectorFees(p: MpPayment): { fee?: number; advanceFee?: number } {
  const charges = (p.charges_details ?? []).filter(
    (c) => c.type === "fee" && c.accounts?.from === "collector" && typeof c.amounts?.original === "number",
  );
  const sum = (list: typeof charges) => toCents(list.reduce((total, c) => total + (c.amounts?.original ?? 0), 0));
  if (charges.length) {
    const advance = charges.filter((c) => c.name === ADVANCE_FEE);
    return {
      fee: sum(charges.filter((c) => c.name !== ADVANCE_FEE)),
      ...(advance.length ? { advanceFee: sum(advance) } : {}),
    };
  }
  // O que o comprador paga (fee_payer "payer") não conta.
  const fees = (p.fee_details ?? []).filter((f) => f.fee_payer !== "payer" && typeof f.amount === "number");
  return fees.length ? { fee: toCents(fees.reduce((total, f) => total + (f.amount ?? 0), 0)) } : {};
}

function mapPayment(p: MpPayment): ProviderPayment {
  const status = STATUSES.includes(p.status as ProviderPayment["status"])
    ? (p.status as ProviderPayment["status"])
    : "pending";
  let method: ProviderPayment["method"] = "other";
  if (p.payment_method_id === "pix" || p.payment_type_id === "bank_transfer") {
    method = "pix";
  } else if (
    p.payment_type_id === "credit_card" ||
    p.payment_type_id === "debit_card"
  ) {
    method = "card";
  }
  const approvedMs = p.date_approved ? Date.parse(p.date_approved) : NaN;
  const { fee, advanceFee } = collectorFees(p);
  const netRaw = p.transaction_details?.net_received_amount;
  const net = typeof netRaw === "number" && netRaw > 0 ? toCents(netRaw) : undefined;
  return {
    id: String(p.id),
    status,
    amount: toCents(p.transaction_amount ?? 0),
    currency: p.currency_id ?? "",
    externalReference: p.external_reference ?? null,
    method,
    ...(Number.isFinite(approvedMs) ? { approvedAt: approvedMs } : {}),
    ...(fee !== undefined ? { fee } : {}),
    ...(advanceFee !== undefined ? { advanceFee } : {}),
    ...(net !== undefined ? { net } : {}),
  };
}

export function createMercadoPagoProvider(token: string): PaymentProvider {
  const sandbox = token.startsWith("TEST-");

  async function call<T>(
    path: string,
    init: {
      method?: string;
      body?: unknown;
      headers?: Record<string, string>;
    } = {},
  ): Promise<T> {
    const res = await fetch(`${BASE_URL}${path}`, {
      method: init.method ?? "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        ...init.headers,
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      cache: "no-store",
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      console.error(
        `Mercado Pago ${init.method ?? "GET"} ${path} falhou (${res.status}):`,
        text,
      );
      throw new ProviderError(
        res.status,
        `Falha no provedor de pagamento (HTTP ${res.status}).`,
      );
    }
    return (await res.json()) as T;
  }

  return {
    async createCheckout(input: CreateCheckoutInput) {
      const secure = input.returnUrl.startsWith("https://");
      const expires = toSaoPauloIso(input.expiresAt);
      const body = {
        items: input.items.map((i) => ({
          id: i.id,
          title: i.title,
          quantity: 1,
          currency_id: "BRL",
          unit_price: toReais(i.unitPrice),
        })),
        external_reference: input.orderId,
        payer: { email: input.payerEmail },
        back_urls: {
          success: input.returnUrl,
          failure: input.returnUrl,
          pending: input.returnUrl,
        },
        ...(secure ? { auto_return: "approved" } : {}),
        ...(input.notificationUrl.startsWith("https://")
          ? { notification_url: input.notificationUrl }
          : {}),
        expires: true,
        expiration_date_to: expires,
        date_of_expiration: expires,
        payment_methods: {
          excluded_payment_types: [{ id: "ticket" }, { id: "digital_currency" }],
          installments: 1,
        },
        statement_descriptor: "CARCASSONNE",
      };
      const pref = await call<{
        id: string;
        init_point?: string;
        sandbox_init_point?: string;
      }>("/checkout/preferences", { method: "POST", body });
      const checkoutUrl = sandbox
        ? (pref.sandbox_init_point ?? pref.init_point)
        : pref.init_point;
      if (!checkoutUrl) {
        console.error("Mercado Pago: preferência sem link de checkout", pref);
        throw new Error("Resposta inválida do provedor de pagamento.");
      }
      return { checkoutUrl, providerCheckoutId: pref.id };
    },

    async createPixPayment(input: CreatePixInput) {
      const body = {
        transaction_amount: toReais(input.amount),
        description: input.description,
        payment_method_id: "pix",
        payer: { email: input.payerEmail },
        external_reference: input.orderId,
        date_of_expiration: toSaoPauloIso(input.expiresAt),
        ...(input.notificationUrl.startsWith("https://")
          ? { notification_url: input.notificationUrl }
          : {}),
        statement_descriptor: "CARCASSONNE",
      };
      const p = await call<{
        id: number | string;
        point_of_interaction?: {
          transaction_data?: { qr_code?: string; ticket_url?: string };
        };
      }>("/v1/payments", {
        method: "POST",
        headers: { "X-Idempotency-Key": idempotencyHeader(input.idempotencyKey) },
        body,
      });
      const data = p.point_of_interaction?.transaction_data;
      if (!data?.qr_code) {
        console.error("Mercado Pago: Pix sem código na resposta", { id: p.id });
        throw new Error("Resposta inválida do provedor de pagamento.");
      }
      return {
        paymentId: String(p.id),
        qrCode: data.qr_code,
        ...(data.ticket_url ? { ticketUrl: data.ticket_url } : {}),
      };
    },

    async getPayment(paymentId: string) {
      const p = await call<MpPayment>(
        `/v1/payments/${encodeURIComponent(paymentId)}`,
      );
      return mapPayment(p);
    },

    async findPaymentsByReference(orderId: string) {
      const r = await call<{ results?: MpPayment[] }>(
        `/v1/payments/search?external_reference=${encodeURIComponent(orderId)}`,
      );
      return (r.results ?? []).map(mapPayment);
    },

    async refund(
      paymentId: string,
      amount: number | undefined,
      idempotencyKey: string,
    ) {
      const r = await call<{ id: number | string; amount?: number }>(
        `/v1/payments/${encodeURIComponent(paymentId)}/refunds`,
        {
          method: "POST",
          headers: { "X-Idempotency-Key": idempotencyHeader(idempotencyKey) },
          body: amount === undefined ? {} : { amount: toReais(amount) },
        },
      );
      const refunded =
        r.amount !== undefined ? toCents(r.amount) : amount;
      if (refunded === undefined) {
        console.error("Mercado Pago: reembolso sem valor na resposta", r);
        throw new Error("Resposta inválida do provedor de pagamento.");
      }
      return { refundId: String(r.id), amount: refunded };
    },
  };
}
