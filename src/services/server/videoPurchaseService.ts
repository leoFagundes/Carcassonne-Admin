import "server-only";
import type { RentalGameType, RentalSettingsType, RentalType, VideoPurchase } from "@/types";
import { mergeRentalSettings } from "@/rental/defaults";
import { laterPrice, packPrice, videoState } from "@/rental/videoPack";
import { newVideoToken, videoPagePath } from "@/rental/videos";
import { payerEmailFor } from "@/rental/adminOrders";
import { siteUrl } from "./accountEmails";
import { ApiError, isDocId } from "./apiHelpers";
import { getAdminDb } from "./firebaseAdmin";
import { getPaymentProvider, paymentsStatus } from "./payments";
import type { ProviderPayment } from "./payments/provider";

// Comprar os vídeos de como jogar depois do pedido (Minha conta / página dos
// vídeos). Pagamento próprio (videoPurchases/{id}, id "vp…"), separado do
// pedido do aluguel: não reserva cópias nem entra na varredura dos pedidos.
// Aprovado com o aluguel ativo → libera; aluguel já encerrado → devolve tudo.

const db = () => getAdminDb();
const purchasesCol = () => db().collection("videoPurchases");
/** O Pix do Mercado Pago vale no mínimo 30 minutos. */
const PURCHASE_MINUTES = 30;

export const isVideoPurchaseId = (id: string) => /^vp[A-Za-z0-9]{10,40}$/.test(id);

const notAvailable = (message: string) => new ApiError(409, "not_available", message);

/**
 * Cliente pede para comprar os vídeos do aluguel: confere que pode (aluguel
 * ativo, vídeos pagos não comprados, compra depois ligada) e cria o Pix ou o
 * checkout. Uma compra em andamento ainda válida é reaproveitada.
 */
export async function startVideoPurchase(
  uid: string,
  rentalId: string,
  channel: "pix" | "checkout",
): Promise<{ purchaseId: string; pixCode?: string; checkoutUrl?: string; amount: number; expiresAt: number }> {
  if (!isDocId(rentalId)) throw new ApiError(404, "not_found", "Aluguel não encontrado.");
  const rentalSnap = await db().collection("rentals").doc(rentalId).get();
  if (!rentalSnap.exists || (rentalSnap.data() as RentalType).customerUid !== uid) {
    throw new ApiError(404, "not_found", "Aluguel não encontrado.");
  }
  const rental = rentalSnap.data() as RentalType;
  if (!paymentsStatus().configured) {
    throw new ApiError(503, "payment_unavailable", "O pagamento online está indisponível no momento. Tente mais tarde.");
  }
  const [settingsSnap, gameSnap] = await Promise.all([
    db().collection("rental-config").doc("settings").get(),
    db().collection("rentalGames").doc(rental.gameId).get(),
  ]);
  const settings = mergeRentalSettings(settingsSnap.exists ? (settingsSnap.data() as Partial<RentalSettingsType>) : undefined);
  const game = gameSnap.exists ? (gameSnap.data() as RentalGameType) : null;
  if (!game || !((game.videoCount ?? 0) > 0 || game.hasVideo)) throw notAvailable("Este jogo não tem vídeos agora.");
  const current = packPrice(game, settings);
  const state = videoState(rental, settings, current);
  if (state === "watch") throw notAvailable("Os vídeos deste aluguel já estão liberados.");
  if (state === "ended") throw notAvailable("Este aluguel já terminou: os vídeos não podem mais ser comprados.");
  if (state === "pending") throw notAvailable("Os vídeos podem ser comprados depois que o pedido for confirmado.");
  if (state === "locked") throw notAvailable("A compra dos vídeos depois do pedido está desligada.");
  const amount = laterPrice(rental, current);
  if (amount <= 0) throw notAvailable("Os vídeos deste jogo estão grátis: atualize a página.");

  // Compra em andamento, mesmo canal e ainda valendo: a mesma
  const now = Date.now();
  const pending = await purchasesCol().where("rentalId", "==", rentalId).where("status", "==", "pending").get();
  const reusable = pending.docs
    .map((doc) => ({ ...(doc.data() as VideoPurchase), id: doc.id }))
    .find((p) => p.channel === channel && p.expiresAt > now + 60_000 && p.amount === amount);
  if (reusable) {
    return {
      purchaseId: reusable.id,
      amount: reusable.amount,
      expiresAt: reusable.expiresAt,
      ...(reusable.pixCode ? { pixCode: reusable.pixCode } : {}),
      ...(reusable.checkoutUrl ? { checkoutUrl: reusable.checkoutUrl } : {}),
    };
  }

  const purchaseId = `vp${newVideoToken().slice(0, 24)}`;
  const expiresAt = now + PURCHASE_MINUTES * 60_000;
  const purchase: VideoPurchase = {
    rentalId,
    orderId: rental.orderId,
    code: rental.code,
    customerUid: uid,
    customer: rental.customer,
    gameId: rental.gameId,
    gameName: rental.gameName,
    amount,
    status: "pending",
    channel,
    createdAt: now,
    expiresAt,
    ...(rental.isTest ? { isTest: true } : {}),
  };
  await purchasesCol().doc(purchaseId).set(purchase);

  const provider = getPaymentProvider();
  const title = `Vídeos de como jogar: ${rental.gameName}`;
  const notificationUrl = `${siteUrl()}/api/payments/mercadopago/webhook`;
  try {
    if (channel === "pix") {
      const pix = await provider.createPixPayment({
        orderId: purchaseId,
        amount,
        description: title,
        payerEmail: payerEmailFor(rental.customer.email, rental.code),
        expiresAt,
        notificationUrl,
        idempotencyKey: `${purchaseId}:pix`,
      });
      await purchasesCol().doc(purchaseId).update({ pixCode: pix.qrCode });
      return { purchaseId, pixCode: pix.qrCode, amount, expiresAt };
    }
    const back = rental.videoToken ? videoPagePath(rentalId, rental.videoToken) : `/aluguel/video/${encodeURIComponent(rentalId)}`;
    const { checkoutUrl } = await provider.createCheckout({
      orderId: purchaseId,
      items: [{ id: purchaseId, title, unitPrice: amount }],
      payerEmail: payerEmailFor(rental.customer.email, rental.code),
      expiresAt,
      returnUrl: `${siteUrl()}${back}${back.includes("?") ? "&" : "?"}compra=${purchaseId}`,
      notificationUrl,
    });
    await purchasesCol().doc(purchaseId).update({ checkoutUrl });
    return { purchaseId, checkoutUrl, amount, expiresAt };
  } catch (error) {
    console.error(`Não foi possível iniciar a compra de vídeos ${purchaseId}:`, error);
    await purchasesCol().doc(purchaseId).update({ status: "expired" }).catch(() => undefined);
    throw new ApiError(502, "payment_unavailable", "Não foi possível gerar o pagamento agora. Tente de novo em instantes.");
  }
}

async function refundPurchase(purchaseId: string, providerPaymentId: string, reason: string): Promise<boolean> {
  try {
    const refund = await getPaymentProvider().refund(providerPaymentId, undefined, `${purchaseId}:refund`);
    await purchasesCol().doc(purchaseId).update({
      status: "refunded",
      refundedAt: Date.now(),
      refundId: refund.refundId,
      refundReason: reason,
    });
    return true;
  } catch (error) {
    console.error(`Não foi possível devolver a compra de vídeos ${purchaseId}:`, error);
    await purchasesCol()
      .doc(purchaseId)
      .update({ refundReason: `${reason} (devolução pendente: tente de novo pelo admin)` })
      .catch(() => undefined);
    return false;
  }
}

/**
 * Pagamento de uma compra de vídeos (aviso do Mercado Pago ou consulta).
 * Aprovado: libera no aluguel, se ele ainda estiver ativo e sem os vídeos;
 * senão, devolve o valor inteiro.
 */
export async function applyVideoPurchasePayment(purchaseId: string, payment: ProviderPayment): Promise<"confirmed" | "refunded" | "ignored" | "already"> {
  if (!isVideoPurchaseId(purchaseId) || payment.externalReference !== purchaseId) return "ignored";
  const ref = purchasesCol().doc(purchaseId);

  if (payment.status === "rejected" || payment.status === "cancelled") {
    await db().runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (snap.exists && (snap.data() as VideoPurchase).status === "pending") tx.update(ref, { status: "rejected" });
    });
    return "ignored";
  }
  if (payment.status === "refunded") {
    await ref.update({ status: "refunded", refundedAt: Date.now() }).catch(() => undefined);
    return "ignored";
  }
  if (payment.status !== "approved") return "ignored";

  const outcome = await db().runTransaction(async (tx): Promise<"confirmed" | "refund" | "already" | "ignored"> => {
    const snap = await tx.get(ref);
    if (!snap.exists) return "ignored";
    const purchase = snap.data() as VideoPurchase;
    if (purchase.providerPaymentId && purchase.providerPaymentId !== payment.id) return "refund";
    if (purchase.status === "approved" || purchase.status === "refunded") return "already";
    if (Math.abs(payment.amount - purchase.amount) > 1) {
      console.error(`Compra de vídeos ${purchaseId}: valor ${payment.amount} diferente de ${purchase.amount}; devolvendo.`);
      return "refund";
    }
    const rentalRef = db().collection("rentals").doc(purchase.rentalId);
    const rentalSnap = await tx.get(rentalRef);
    const rental = rentalSnap.exists ? (rentalSnap.data() as RentalType) : null;
    const paid = {
      providerPaymentId: payment.id,
      method: payment.method,
      paidAt: payment.approvedAt ?? Date.now(),
      ...(payment.fee !== undefined ? { fee: payment.fee } : {}),
      ...(payment.advanceFee !== undefined ? { advanceFee: payment.advanceFee } : {}),
      ...(payment.net !== undefined ? { netAmount: payment.net } : {}),
    };
    const active = rental && (rental.status === "reserved" || rental.status === "picked_up");
    if (!active || rental?.video?.status === "included") {
      tx.update(ref, { ...paid, status: "approved" });
      return "refund";
    }
    tx.update(ref, { ...paid, status: "approved" });
    tx.update(rentalRef, {
      video: { status: "included", price: purchase.amount, source: "later", at: Date.now(), purchaseId },
    });
    return "confirmed";
  });

  if (outcome === "refund") {
    await refundPurchase(purchaseId, payment.id, "O aluguel já tinha terminado (ou já tinha os vídeos) quando o pagamento caiu.");
    return "refunded";
  }
  return outcome;
}

/** Consulta o Mercado Pago (o cliente esperando na tela, ou sem o aviso). */
export async function verifyVideoPurchase(purchaseId: string, uid: string): Promise<{ status: VideoPurchase["status"] }> {
  if (!isVideoPurchaseId(purchaseId)) throw new ApiError(404, "not_found", "Compra não encontrada.");
  const snap = await purchasesCol().doc(purchaseId).get();
  if (!snap.exists || (snap.data() as VideoPurchase).customerUid !== uid) throw new ApiError(404, "not_found", "Compra não encontrada.");
  const purchase = snap.data() as VideoPurchase;
  if (purchase.status === "pending" && paymentsStatus().configured) {
    try {
      const payments = (await getPaymentProvider().findPaymentsByReference(purchaseId)).filter((p) => p.externalReference === purchaseId);
      const approved = payments.find((p) => p.status === "approved");
      for (const p of approved ? [approved] : payments) await applyVideoPurchasePayment(purchaseId, p);
    } catch (error) {
      console.error(`Não foi possível consultar a compra de vídeos ${purchaseId}:`, error);
    }
    const fresh = await purchasesCol().doc(purchaseId).get();
    return { status: (fresh.data() as VideoPurchase).status };
  }
  return { status: purchase.status };
}

/**
 * Aluguel cancelado: devolve as compras de vídeos feitas depois (os vídeos
 * comprados no pedido já voltam junto com o reembolso do jogo).
 */
export async function refundVideoPurchasesOfCanceled(filter: { rentalId?: string; orderId?: string }): Promise<void> {
  try {
    const query = filter.rentalId
      ? purchasesCol().where("rentalId", "==", filter.rentalId)
      : filter.orderId
        ? purchasesCol().where("orderId", "==", filter.orderId)
        : null;
    if (!query) return;
    const snap = await query.where("status", "==", "approved").get();
    for (const doc of snap.docs) {
      const purchase = doc.data() as VideoPurchase;
      const rental = await db().collection("rentals").doc(purchase.rentalId).get();
      if (!rental.exists || (rental.data() as RentalType).status !== "canceled" || !purchase.providerPaymentId) continue;
      await refundPurchase(doc.id, purchase.providerPaymentId, "O aluguel do jogo foi cancelado.");
    }
  } catch (error) {
    console.error("Não foi possível devolver as compras de vídeos do aluguel cancelado:", error);
  }
}

