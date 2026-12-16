import "server-only";
import { refundVideoPurchasesOfCanceled } from "./videoPurchaseService";
import { videoCharge } from "@/rental/videoPack";
import { videoLinksFor } from "./videoService";
import { newVideoToken } from "@/rental/videos";
import { rentalClosedDays, rentalOpenDays } from "@/utils/closedDays";
import type { DecodedIdToken } from "firebase-admin/auth";
import {
  FieldValue,
  type DocumentReference,
  type DocumentSnapshot,
  type Firestore,
  type Transaction,
} from "firebase-admin/firestore";
import {
  asBookings,
  asUnits,
  markUnitUnavailable,
  removeBooking,
  updateBooking,
  asChecking,
  withChecking,
  withoutChecking,
} from "@/rental/bookings";
import { isValidCpf, normalizeCpf } from "@/rental/cpf";
import { checkGuest, counterHoldMinutes, guestMatches } from "@/rental/adminOrders";
import { formatDateBR, todaySP } from "@/rental/dates";
import { pendingCheckMode, returnDayError, returnDayOf, returnedAfterDue, type OutOfServiceReport } from "@/rental/returns";
import { availabilityOptions, gapDaysOf, relocateBookings } from "@/rental/availability";
import { DEFAULT_RENTAL_RULES, mergeRentalSettings } from "@/rental/defaults";
import {
  ORDER_ERROR_MESSAGES,
  buildOrderRecords,
  buildRentalOrderDoc,
  canChangeDueDate,
  dueDateBlocker,
  generateOrderCode,
  planOrder,
  type OrderInput,
} from "@/rental/orders";
import {
  archiveDecidedReview,
  cancelPreview,
  conflictingPendingRefund,
  countActiveGames,
  hasRecentRefundFor,
  holdUntilFor,
  isPaidOnline,
  isValidRefundAmount,
  liveBookings,
  openCancellationReview,
  refundableLeft,
  rentalPrice,
  withLiveBookings,
  type CancelOutcome,
} from "@/rental/payments";
import type {
  RentalBooking,
  RentalCustomerType,
  RentalGameType,
  RentalOrderType,
  RentalPendingRefund,
  RentalReturnCondition,
  RentalSettingsType,
  RentalType,
  RentalUnit,
} from "@/types";
import { ApiError, isAdminUid, isDocId } from "./apiHelpers";
import { getAdminDb } from "./firebaseAdmin";
import { paymentsStatus } from "./payments";
import { rentalRulesUrl, sendOrderConfirmation } from "./rentalEmails";
import {
  abortUnpaidOrder,
  cancelRefundKey,
  checkoutFailed,
  commitRefund,
  createOrderCheckout,
  createOrderPix,
  invalidRefundAmount,
  refundAmountLocked,
  refundInProgress,
  sendProviderRefund,
  sendRefundNotice,
  stageRefund,
} from "./rentalOrderService";

type ProfileBody = { name: string; phone: string; cpf: string; acceptTerms: boolean };

function invalid(message: string): never {
  throw new ApiError(400, "invalid_profile", message);
}

export function settingsRef(db: Firestore) {
  return db.collection("rental-config").doc("settings");
}

/**
 * Dias fechados e dias abertos extras do pub que valem para o aluguel
 * (Configurações → Geral). Lido fora da transação (muda pouco); erro → nenhum,
 * para não travar pedidos.
 */
export async function readPubDays(
  db: Firestore,
): Promise<Required<Pick<RentalSettingsType, "closedDays" | "openDays">>> {
  try {
    const snap = await db.collection("general-configs").limit(1).get();
    return {
      closedDays: rentalClosedDays(snap.docs[0]?.get("blockedDates")),
      openDays: rentalOpenDays(snap.docs[0]?.get("openDates")),
    };
  } catch (error) {
    console.error("Não foi possível ler os dias fechados e abertos:", error);
    return { closedDays: [], openDays: [] };
  }
}

/** Configurações salvas por cima dos padrões (doc ausente ou parcial). */
export function readSettings(snap: DocumentSnapshot): RentalSettingsType {
  return mergeRentalSettings(snap.exists ? (snap.data() as Partial<RentalSettingsType>) : undefined);
}

/** Versão publicada das regras (doc ausente → versão padrão). */
export function readRulesVersion(snap: DocumentSnapshot): number {
  const version = snap.exists ? snap.data()?.version : undefined;
  return typeof version === "number" ? version : DEFAULT_RENTAL_RULES.version;
}

/**
 * Grava o cadastro do cliente em rentalCustomers/{uid} e mantém o índice de
 * CPF (rentalCpfIndex/{cpf}) único, tudo na mesma transação.
 */
export async function saveCustomerProfile(
  uid: string,
  email: string,
  body: ProfileBody,
): Promise<void> {
  const db = getAdminDb();

  const settings = readSettings(await settingsRef(db).get());

  const name = typeof body?.name === "string" ? body.name.trim() : "";
  if (name.length < 3) invalid("Informe seu nome completo (mínimo 3 letras).");

  const phone = typeof body?.phone === "string" ? body.phone.replace(/\D/g, "") : "";
  if (phone.length < 10 || phone.length > 11) {
    invalid("Informe um WhatsApp válido com DDD.");
  }

  const cpf = typeof body?.cpf === "string" ? normalizeCpf(body.cpf) : "";
  if ((settings.requireCpf || cpf) && !isValidCpf(cpf)) invalid("CPF inválido.");

  const customerRef = db.collection("rentalCustomers").doc(uid);

  await db.runTransaction(async (tx) => {
    const customerSnap = await tx.get(customerRef);
    const exists = customerSnap.exists;
    const oldCpf = exists ? String(customerSnap.data()?.cpf ?? "") : "";

    if (!exists && body?.acceptTerms !== true) {
      invalid("É preciso aceitar as regras do aluguel.");
    }

    const newIndexRef = cpf && cpf !== oldCpf ? db.collection("rentalCpfIndex").doc(cpf) : null;
    // CPF de um cliente cadastrado no balcão (sem conta): com o mesmo WhatsApp,
    // o histórico dele passa para esta conta; senão o CPF continua ocupado.
    let guest: { ref: DocumentReference; data: RentalCustomerType; docs: DocumentReference[] } | null = null;
    if (newIndexRef) {
      const indexSnap = await tx.get(newIndexRef);
      const owner = indexSnap.exists ? String(indexSnap.data()?.uid ?? "") : "";
      if (owner && owner !== uid) {
        const guestRef = isGuestId(owner) ? db.collection("rentalCustomers").doc(owner) : null;
        const guestSnap = guestRef ? await tx.get(guestRef) : null;
        const guestData = guestSnap?.exists ? (guestSnap.data() as RentalCustomerType) : null;
        if (!guestRef || !guestData?.guest) {
          throw new ApiError(409, "cpf_in_use", "Este CPF já está cadastrado em outra conta.");
        }
        if (!guestMatches(guestData, phone)) {
          throw new ApiError(
            409,
            "cpf_in_use",
            "Este CPF já tem um cadastro feito no balcão do pub com outro WhatsApp. Fale com a equipe para juntar ao seu cadastro.",
          );
        }
        const [rentalsSnap, ordersSnap] = await Promise.all([
          tx.get(db.collection("rentals").where("customerUid", "==", owner)),
          tx.get(db.collection("rentalOrders").where("customerUid", "==", owner)),
        ]);
        const docs = [...rentalsSnap.docs, ...ordersSnap.docs].map((d) => d.ref);
        if (docs.length > MAX_GUEST_MERGE_DOCS) {
          throw new ApiError(409, "cpf_in_use", "Não foi possível juntar o histórico do balcão agora. Fale com a equipe.");
        }
        guest = { ref: guestRef, data: guestData, docs };
      }
    }

    // ---- escritas ----
    if (guest) {
      const contact = { name, email, phone };
      for (const ref of guest.docs) tx.update(ref, { customerUid: uid, customer: contact });
      tx.delete(guest.ref);
    }
    if (newIndexRef) tx.set(newIndexRef, { uid });
    if (oldCpf && oldCpf !== cpf) {
      tx.delete(db.collection("rentalCpfIndex").doc(oldCpf));
    }
    // Bloqueio do cadastro do balcão vale para a conta (não some ao criar conta).
    const carriedBlock = guest?.data.isBlocked
      ? { isBlocked: true, ...(guest.data.blockedReason ? { blockedReason: guest.data.blockedReason } : {}) }
      : {};

    if (exists) {
      tx.update(customerRef, { name, phone, cpf, email, ...carriedBlock });
    } else {
      tx.set(customerRef, {
        name,
        phone,
        cpf,
        email,
        ...carriedBlock,
        acceptedTermsAt: FieldValue.serverTimestamp(),
        createdAt: FieldValue.serverTimestamp(),
      });
    }
  });
}

/** Histórico do balcão que dá para juntar numa transação (limite de 500 escritas). */
const MAX_GUEST_MERGE_DOCS = 400;

const isGuestId = (id: string) => id.startsWith("guest_") && isDocId(id);

export const MAX_CODE_ATTEMPTS = 5;

/**
 * Cria o pedido inteiro (tudo ou nada) numa transação: relê tudo do banco,
 * replaneja com `planOrder` e só então grava os `rentals`, os bookings dos
 * jogos e o doc `rentalOrders/{orderId}`. Em conflito (ex.: dois clientes
 * pegando a última cópia) o Firestore repete a função com leituras novas, e o
 * perdedor recebe `game_unavailable`.
 *
 * Pagamento online ligado: rentals `awaiting_payment` e bookings `held` até
 * `holdUntil`; depois da transação cria o checkout e devolve o link (sem
 * e-mail — ele vai na confirmação do pagamento). Desligado: reserva na hora e
 * envia a confirmação, como sempre.
 */
export async function createOrder(
  token: DecodedIdToken,
  input: OrderInput,
): Promise<{ orderId: string; code: string; checkoutUrl?: string; pixCode?: string }> {
  const db = getAdminDb();
  const uid = token.uid;
  const rentalsCol = db.collection("rentals");
  const gamesCol = db.collection("rentalGames");
  const ordersCol = db.collection("rentalOrders");
  // Repetidos são recusados pelo planOrder (duplicate_game); aqui só não lê duas vezes.
  const gameIds = [...new Set(input.gameIds)];
  // Admin pode alugar jogo de teste (para o cliente ele não existe)
  const [isStaff, pubDays] = await Promise.all([isAdminUid(uid), readPubDays(db)]);

  const order = await db.runTransaction(async (tx) => {
    // 1) Leituras — o Admin SDK exige todas antes de qualquer escrita.
    const [settingsSnap, rulesSnap, customerSnap, rentalsSnap, ...gameSnaps] =
      await Promise.all([
        tx.get(settingsRef(db)),
        tx.get(db.collection("rental-config").doc("rules")),
        tx.get(db.collection("rentalCustomers").doc(uid)),
        tx.get(rentalsCol.where("customerUid", "==", uid)),
        ...gameIds.map((id) => tx.get(gamesCol.doc(id))),
      ]);

    const now = Date.now();
    const settings = { ...readSettings(settingsSnap), ...pubDays };
    const rulesVersion = readRulesVersion(rulesSnap);
    const customer = customerSnap.exists
      ? (customerSnap.data() as RentalCustomerType)
      : null;
    const customerRentals = rentalsSnap.docs.map((d) => d.data() as RentalType);
    // Só os pedidos dos aluguéis aguardando pagamento: eles contam no limite
    // enquanto a reserva temporária do pedido vale.
    const ordersById: Record<string, RentalOrderType> = {};
    const pendingOrderIds = [
      ...new Set(
        customerRentals
          .filter((r) => r.status === "awaiting_payment" && isDocId(r.orderId))
          .map((r) => r.orderId),
      ),
    ];
    if (pendingOrderIds.length > 0) {
      const orderSnaps = await tx.getAll(...pendingOrderIds.map((id) => ordersCol.doc(id)));
      for (const snap of orderSnaps) {
        if (snap.exists) ordersById[snap.id] = snap.data() as RentalOrderType;
      }
    }
    const activeGamesCount = countActiveGames(customerRentals, ordersById, now);

    // Holds vencidos não contam como ocupados (e somem do jogo ao gravar).
    const games: Record<string, RentalGameType & { id: string }> = {};
    for (const snap of gameSnaps) {
      if (!snap.exists) continue;
      const data = snap.data() as RentalGameType;
      games[snap.id] = withLiveBookings(
        {
          ...data,
          id: snap.id,
          units: Array.isArray(data.units) ? data.units : [],
          bookings: Array.isArray(data.bookings) ? data.bookings : [],
        },
        now,
      );
    }

    // 2) Planejamento (puro, tudo ou nada).
    const plan = planOrder(input, {
      today: todaySP(),
      settings,
      rulesVersion,
      customer,
      emailVerified: token.email_verified === true,
      activeGamesCount,
      games,
      isStaff,
    });
    if (!plan.ok) {
      throw new ApiError(
        409,
        plan.code,
        ORDER_ERROR_MESSAGES[plan.code],
        plan.gameId === undefined ? undefined : { gameId: plan.gameId },
      );
    }
    // planOrder já recusa cliente ausente (profile_incomplete).
    if (!customer) throw new Error("Pedido aprovado sem cadastro do cliente.");

    // Pagamento online ligado sem credenciais: recusa antes de reservar nada.
    const online = settings.onlinePayment.enabled === true;
    if (online && !paymentsStatus().configured) {
      throw new ApiError(
        503,
        "payment_unavailable",
        "O pagamento online está indisponível no momento. Tente novamente mais tarde.",
      );
    }
    // Pix na tela: o Pix do Mercado Pago vale no mínimo 30 minutos.
    const pix = online && input.paymentChannel === "pix" && settings.onlinePayment.pixDirect !== false;
    const holdMinutes = pix ? counterHoldMinutes(settings.onlinePayment.holdMinutes) : settings.onlinePayment.holdMinutes;
    const holdUntil = online ? holdUntilFor(now, holdMinutes) : undefined;

    // Código curto do balcão: não repete o de outro pedido (ainda é leitura).
    let code = "";
    for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS && !code; attempt++) {
      const candidate = generateOrderCode();
      const clash = await tx.get(rentalsCol.where("code", "==", candidate).limit(1));
      if (clash.empty) code = candidate;
    }
    if (!code) throw new Error("Não foi possível gerar um código de pedido único.");

    // 3) Escritas.
    const orderId = rentalsCol.doc().id;
    const rentalRefs = plan.items.map(() => rentalsCol.doc());
    const customerInfo = {
      name: customer.name,
      email: token.email ?? customer.email,
      phone: customer.phone,
    };
    const rentalIds = rentalRefs.map((ref) => ref.id);
    const { rentals, bookingsByGame } = buildOrderRecords(plan.items, {
      orderId,
      code,
      rentalIds,
      customerUid: uid,
      customer: customerInfo,
      gameNames: Object.fromEntries(Object.values(games).map((g) => [g.id, g.name])),
      rulesVersion,
      ...(plan.isTest ? { isTest: true } : {}),
      // Link do vídeo de como jogar (vale enquanto o aluguel estiver ativo)
      videoTokens: rentalIds.map(() => newVideoToken()),
      ...(holdUntil !== undefined
        ? { initialStatus: "awaiting_payment" as const, holdUntil }
        : {}),
    });
    const orderDoc = buildRentalOrderDoc(
      rentals,
      { code, customerUid: uid, customer: customerInfo, rentalIds, ...(plan.isTest ? { isTest: true } : {}) },
      holdUntil !== undefined ? { holdUntil } : undefined,
    );

    rentals.forEach((rental, i) => {
      tx.set(rentalRefs[i], { ...rental, createdAt: FieldValue.serverTimestamp() });
    });
    for (const [gameId, newBookings] of Object.entries(bookingsByGame)) {
      tx.update(gamesCol.doc(gameId), {
        bookings: [...games[gameId].bookings, ...newBookings],
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
    tx.set(ordersCol.doc(orderId), { ...orderDoc, createdAt: FieldValue.serverTimestamp() });

    return {
      orderId,
      code,
      rentals,
      orderDoc,
      customer: customerInfo,
      staffEmail: settings.staffEmail,
      pix,
    };
  });

  // Online: checkout depois da transação; se falhar, libera as cópias na hora.
  const payment = order.orderDoc.payment;
  if (payment && order.pix) {
    try {
      const pix = await createOrderPix(order.orderId, { ...order.orderDoc, payment });
      return { orderId: order.orderId, code: order.code, pixCode: pix.qrCode };
    } catch (error) {
      // Sem Pix (conta de teste, chave não cadastrada): segue pelo Mercado Pago.
      console.error(`Pix do pedido ${order.orderId} falhou; usando o checkout:`, error);
    }
  }
  if (payment) {
    try {
      const checkoutUrl = await createOrderCheckout(order.orderId, {
        ...order.orderDoc,
        payment,
      });
      return { orderId: order.orderId, code: order.code, checkoutUrl };
    } catch (error) {
      console.error(`Erro ao criar o checkout do pedido ${order.orderId}:`, error);
      try {
        await abortUnpaidOrder(order.orderId, "Não foi possível iniciar o pagamento");
      } catch (releaseError) {
        console.error(`Erro ao liberar o pedido ${order.orderId}:`, releaseError);
      }
      throw checkoutFailed();
    }
  }

  // Fora da transação: falha no e-mail não desfaz o pedido.
  try {
    const videoLinks = await videoLinksFor(
      order.rentals.map((r, i) => ({ rentalId: order.orderDoc.rentalIds[i], gameId: r.gameId, videoToken: r.videoToken, entitled: r.video?.status === "included" })),
    );
    await sendOrderConfirmation(
      order.customer.email,
      {
        customerName: order.customer.name,
        code: order.code,
        items: order.rentals.map((r, i) => ({
          gameName: r.gameName,
          startDate: r.startDate,
          dueDate: r.dueDate,
          price: r.price,
          ...(videoCharge(r.video) ? { videoPrice: videoCharge(r.video) } : {}),
          ...(videoLinks[i] ? { videoUrl: videoLinks[i] } : {}),
        })),
        total: order.orderDoc.total,
        rulesUrl: rentalRulesUrl(),
      },
      order.staffEmail,
    );
  } catch (error) {
    console.error(`Erro ao enviar a confirmação do pedido ${order.orderId}:`, error);
  }

  return { orderId: order.orderId, code: order.code };
}

const MAX_CANCEL_REASON = 500;

type CancelActor = { uid: string; isAdmin: boolean };

/** Aluguel → canceled e libera a cópia (remove o booking; limpa holds vencidos). */
function writeCancel(
  tx: Transaction,
  rentalRef: DocumentReference,
  rentalId: string,
  gameSnap: DocumentSnapshot,
  actor: CancelActor,
  cleanReason: string,
): void {
  tx.update(rentalRef, {
    status: "canceled",
    canceledAt: FieldValue.serverTimestamp(),
    canceledBy: actor.isAdmin ? "admin" : "customer",
    ...(cleanReason ? { cancelReason: cleanReason } : {}),
  });
  if (gameSnap.exists) {
    tx.update(gameSnap.ref, {
      bookings: removeBooking(liveBookings(asBookings(gameSnap.data()?.bookings), Date.now()), rentalId),
      updatedAt: FieldValue.serverTimestamp(),
    });
  }
}

const cancelableFor = (actor: CancelActor): RentalType["status"][] =>
  actor.isAdmin ? ["reserved", "picked_up"] : ["reserved"];

type CancelPlan =
  | { kind: "done"; outcome: CancelOutcome }
  | {
      kind: "refund";
      orderId: string;
      paymentId: string;
      intent: RentalPendingRefund;
      emailReason: string;
      summary: Pick<RentalOrderType, "code" | "customer">;
    };

/**
 * Cancela um aluguel e libera a cópia. Cliente: só o próprio e só `reserved`.
 * Admin: `reserved` ou `picked_up`.
 *
 * Pedido no balcão ou online não pago: cancela numa transação, como sempre.
 * Pedido online pago:
 * - cliente, política `full`/`fee` → reembolsa o valor daquele jogo (menos a
 *   taxa, até o que falta devolver) e só então cancela; `manual` → cancela e
 *   abre a análise do reembolso (`cancellationReview`).
 * - admin → `refundAmount` (centavos, 0 = sem reembolso) obrigatório, até o
 *   preço do jogo e o que falta devolver.
 * Reembolso recusado pelo provedor → não cancela (`refund_failed`).
 */
export async function cancelRental(
  rentalId: string,
  actor: CancelActor,
  reason?: string,
  refundAmount?: unknown,
): Promise<CancelOutcome> {
  const outcome = await cancelRentalCore(rentalId, actor, reason, refundAmount);
  // Vídeos comprados depois do pedido voltam junto com o jogo cancelado
  await refundVideoPurchasesOfCanceled({ rentalId });
  return outcome;
}

async function cancelRentalCore(
  rentalId: string,
  actor: CancelActor,
  reason?: string,
  refundAmount?: unknown,
): Promise<CancelOutcome> {
  const db = getAdminDb();
  const rentalRef = db.collection("rentals").doc(rentalId);
  const cleanReason = typeof reason === "string" ? reason.trim().slice(0, MAX_CANCEL_REASON) : "";
  const cancelable = cancelableFor(actor);

  const plan = await db.runTransaction(async (tx): Promise<CancelPlan> => {
    const rentalSnap = await tx.get(rentalRef);
    if (!rentalSnap.exists) {
      throw new ApiError(404, "not_found", "Aluguel não encontrado.");
    }
    const rental = rentalSnap.data() as RentalType;

    if (!actor.isAdmin && rental.customerUid !== actor.uid) {
      throw new ApiError(403, "forbidden", "Você não tem permissão para esta ação.");
    }
    if (!cancelable.includes(rental.status)) {
      throw new ApiError(409, "not_cancelable", "Este aluguel não pode mais ser cancelado.");
    }

    // Leituras antes de qualquer escrita.
    const orderRef = isDocId(rental.orderId) ? db.collection("rentalOrders").doc(rental.orderId) : null;
    const [gameSnap, orderSnap, settingsSnap] = await Promise.all([
      tx.get(db.collection("rentalGames").doc(rental.gameId)),
      orderRef ? tx.get(orderRef) : Promise.resolve(null),
      tx.get(settingsRef(db)),
    ]);
    const order = orderSnap?.exists ? (orderSnap.data() as RentalOrderType) : undefined;
    const cancelNow = (outcome: CancelOutcome): CancelPlan => {
      writeCancel(tx, rentalRef, rentalId, gameSnap, actor, cleanReason);
      return { kind: "done", outcome };
    };

    if (!orderRef || !order || !isPaidOnline(order)) return cancelNow({ kind: "canceled" });

    const now = Date.now();
    const key = cancelRefundKey(orderRef.id, rentalId);
    const policy = readSettings(settingsSnap).onlinePayment;
    const feeNote = policy.cancellationPolicy === "fee" && policy.feePercent > 0;
    const ownPending = (order.payment?.pendingRefunds ?? []).find((p) => p.key === key);

    let amount: number;
    if (actor.isAdmin) {
      if (refundAmount === undefined || refundAmount === null) {
        throw new ApiError(
          400,
          "refund_amount_required",
          "Informe quanto devolver ao cliente (0 para não devolver).",
        );
      }
      const cap = Math.min(rentalPrice(order, rentalId), refundableLeft(order, key));
      if (!isValidRefundAmount(refundAmount, cap)) throw invalidRefundAmount(cap);
      // Reembolso deste cancelamento sem confirmação: outro valor (ou 0) deixaria o dinheiro sem registro.
      const locked = conflictingPendingRefund(order, key, refundAmount);
      if (locked) throw refundAmountLocked(locked.amount);
      amount = refundAmount;
    } else if (ownPending) {
      // Repetição de um cancelamento cujo reembolso ficou no meio.
      amount = ownPending.amount;
    } else {
      const preview = cancelPreview(order, rentalId, policy);
      if (preview.kind === "review") {
        // A análise anterior já decidida não se perde: vai para o histórico.
        const history = archiveDecidedReview(order.cancellationReview, order.cancellationReviewHistory);
        tx.update(orderRef, {
          cancellationReview: openCancellationReview(order.cancellationReview, rentalId, now),
          ...(history ? { cancellationReviewHistory: history } : {}),
        });
        return cancelNow({ kind: "review" });
      }
      amount = preview.kind === "refund" ? preview.amount : 0;
    }
    if (amount === 0) return cancelNow({ kind: "canceled" });

    const step = stageRefund(
      tx,
      orderRef,
      order,
      {
        key,
        amount,
        at: now,
        by: actor.isAdmin ? actor.uid : "customer",
        rentalId,
        reason: actor.isAdmin
          ? cleanReason || "Aluguel cancelado pelo Carcassonne Pub"
          : "Aluguel cancelado pelo cliente",
      },
      { strict: actor.isAdmin },
    );
    if (step.kind === "done") return cancelNow({ kind: "refunded", amount: step.refund.amount });
    return {
      kind: "refund",
      orderId: orderRef.id,
      paymentId: step.paymentId,
      intent: step.intent,
      emailReason: actor.isAdmin
        ? `O Carcassonne Pub cancelou o aluguel de "${rental.gameName}" e devolveu o valor abaixo.`
        : `Você cancelou o aluguel de "${rental.gameName}" e devolvemos o valor do jogo${
            feeNote ? `, descontada a taxa de cancelamento de ${policy.feePercent}%` : ""
          }.`,
      summary: { code: order.code, customer: order.customer },
    };
  });
  if (plan.kind === "done") return plan.outcome;

  // Fora da transação: falhou → nada foi cancelado (refund_failed).
  const result = await sendProviderRefund(plan.orderId, plan.paymentId, plan.intent);

  const orderRef = db.collection("rentalOrders").doc(plan.orderId);
  const first = await db.runTransaction(async (tx) => {
    const rentalSnap = await tx.get(rentalRef);
    const rental = rentalSnap.exists ? (rentalSnap.data() as RentalType) : null;
    const [orderSnap, gameSnap] = await Promise.all([
      tx.get(orderRef),
      rental ? tx.get(db.collection("rentalGames").doc(rental.gameId)) : Promise.resolve(null),
    ]);
    const order = orderSnap.data() as RentalOrderType;
    if (commitRefund(tx, orderRef, order, plan.intent, result) === null) return false;
    if (rental && gameSnap && cancelable.includes(rental.status)) {
      writeCancel(tx, rentalRef, rentalId, gameSnap, actor, cleanReason);
    } else {
      console.error(
        `ATENÇÃO: reembolso ${plan.intent.key} feito, mas o aluguel ${rentalId} está em ` +
          `"${rental?.status ?? "inexistente"}" e não foi cancelado.`,
      );
    }
    return true;
  });
  if (first) await sendRefundNotice(plan.orderId, plan.summary, result.amount, plan.emailReason);
  return { kind: "refunded", amount: result.amount };
}

const invalidStatus = () =>
  new ApiError(409, "invalid_status", "Este aluguel está em outro status. Atualize a página.");

/** Lê o aluguel e depois o jogo, na transação; 404 se o aluguel não existir. */
async function readRentalAndGame(db: Firestore, tx: Transaction, rentalId: string) {
  const rentalRef = db.collection("rentals").doc(rentalId);
  const rentalSnap = await tx.get(rentalRef);
  if (!rentalSnap.exists) {
    throw new ApiError(404, "not_found", "Aluguel não encontrado.");
  }
  const rental = rentalSnap.data() as RentalType;
  const gameRef = db.collection("rentalGames").doc(rental.gameId);
  const gameSnap = await tx.get(gameRef);
  return { rentalRef, rental, gameRef, gameSnap };
}

/**
 * Aluguel devolvido e ainda sem conferir na mesma cópia (lido na transação).
 * Só igualdades: o Firestore resolve com os índices simples, sem índice composto.
 */
export async function pendingCheckInTx(
  db: Firestore,
  tx: Transaction,
  unit: { gameId: string; unitId: string },
  exceptId?: string,
): Promise<(RentalType & { id: string }) | null> {
  const snap = await tx.get(
    db
      .collection("rentals")
      .where("gameId", "==", unit.gameId)
      .where("unitId", "==", unit.unitId)
      .where("checkPending", "==", true)
      .limit(2),
  );
  const doc = snap.docs.find((d) => d.id !== exceptId);
  return doc ? { id: doc.id, ...(doc.data() as RentalType) } : null;
}

/** Mensagem da cópia ainda não conferida (para retirada bloqueada ou com aviso). */
export function pendingCheckMessage(pending: RentalType, mode: "block" | "warn"): string {
  const day = returnDayOf(pending);
  const since = day ? ` desde a devolução de ${formatDateBR(day)}` : "";
  return mode === "block"
    ? `A ${pending.unitLabel} ainda não foi conferida${since} (aluguel ${pending.code}). Confira antes de entregar.`
    : `A ${pending.unitLabel} ainda não foi conferida${since} (aluguel ${pending.code}). Entregar mesmo assim?`;
}

/** Registra a retirada (reserved para picked_up). */
export async function pickupRental(
  rentalId: string,
  adminUid: string,
  opts: { ignorePendingCheck?: boolean } = {},
): Promise<void> {
  const db = getAdminDb();
  await db.runTransaction(async (tx) => {
    const { rentalRef, rental, gameRef, gameSnap } = await readRentalAndGame(db, tx, rentalId);
    const [settingsSnap, pending] = await Promise.all([
      tx.get(settingsRef(db)),
      pendingCheckInTx(db, tx, rental, rentalId),
    ]);
    if (rental.status === "awaiting_payment") {
      throw new ApiError(409, "awaiting_payment", "Este pedido ainda não foi pago.");
    }
    if (rental.status !== "reserved") throw invalidStatus();
    // Cancelamento com reembolso no meio: não entregar a cópia de um aluguel sendo reembolsado.
    if (isDocId(rental.orderId)) {
      const orderSnap = await tx.get(db.collection("rentalOrders").doc(rental.orderId));
      const order = orderSnap.exists ? (orderSnap.data() as RentalOrderType) : undefined;
      if (order?.paymentMode === "online" && hasRecentRefundFor(order, rentalId, Date.now())) {
        throw refundInProgress();
      }
    }
    if (rental.startDate > todaySP()) {
      throw new ApiError(
        409,
        "too_early",
        `A retirada só pode ser registrada a partir de ${formatDateBR(rental.startDate)}.`,
      );
    }
    if (pending) {
      const mode = pendingCheckMode(readSettings(settingsSnap));
      if (mode === "block") {
        throw new ApiError(409, "pending_check", pendingCheckMessage(pending, "block"), {
          pendingRentalId: pending.id,
        });
      }
      if (!opts.ignorePendingCheck) {
        throw new ApiError(409, "pending_check_warn", pendingCheckMessage(pending, "warn"), {
          pendingRentalId: pending.id,
        });
      }
    }

    tx.update(rentalRef, {
      status: "picked_up",
      pickedUpAt: FieldValue.serverTimestamp(),
      pickedUpBy: adminUid,
    });
    if (gameSnap.exists) {
      tx.update(gameRef, {
        bookings: updateBooking(
          liveBookings(asBookings(gameSnap.data()?.bookings), Date.now()),
          rentalId,
          { status: "picked_up" },
        ),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
  });
}

const DEFAULT_UNAVAILABLE_NOTES: Record<RentalReturnCondition, string> = {
  ok: "Devolvido",
  damaged: "Devolvido com avaria",
  missing_parts: "Devolvido com peças faltando",
};

export type ReturnCheck = { condition: RentalReturnCondition; note?: string; markUnitUnavailable: boolean };

/**
 * Cópia que sai de circulação: passa as reservas futuras dela para outra cópia
 * livre (relocateBookings). Só leituras aqui (a transação grava depois, com
 * `apply`). Devolve a lista de bookings nova e o relatório para a tela.
 */
async function planOutOfService(
  db: Firestore,
  tx: Transaction,
  game: { units: RentalUnit[]; bookings: RentalBooking[]; checkingUnits: string[] },
  unitId: string,
) {
  const gap = gapDaysOf(availabilityOptions(readSettings(await tx.get(settingsRef(db)))));
  const plan = relocateBookings(game, unitId, todaySP(), gap);
  const ids = [...plan.moved.map((m) => m.rentalId), ...plan.stuck];
  const snaps = ids.length ? await tx.getAll(...ids.map((id) => db.collection("rentals").doc(id))) : [];
  const byId = new Map(snaps.filter((x) => x.exists).map((x) => [x.id, x.data() as RentalType]));
  const label = (id: string) => game.units.find((u) => u.id === id)?.label ?? id;
  const report: OutOfServiceReport = {
    moved: plan.moved.map((m) => ({ code: byId.get(m.rentalId)?.code ?? "", unitLabel: label(m.unitId) })),
    stuck: plan.stuck.map((id) => ({ code: byId.get(id)?.code ?? "", startDate: byId.get(id)?.startDate ?? "", customerName: byId.get(id)?.customer?.name ?? "" })),
  };
  const apply = () => {
    for (const m of plan.moved) {
      if (byId.has(m.rentalId)) tx.update(db.collection("rentals").doc(m.rentalId), { unitId: m.unitId, unitLabel: label(m.unitId) });
    }
  };
  return { bookings: plan.bookings, report, apply };
}

/** Campos da conferência gravados no aluguel. */
function checkFields(adminUid: string, check: ReturnCheck) {
  return {
    checkPending: false,
    checkedAt: FieldValue.serverTimestamp(),
    checkedBy: adminUid,
    returnCondition: check.condition,
    ...(check.note ? { returnNote: check.note } : {}),
  };
}

/**
 * Registra a devolução (picked_up para returned) no dia em que o cliente
 * devolveu (`returnedOn`, pode ser antes de hoje). Com `check`, já registra a
 * conferência; sem, o aluguel fica "para conferir". A cópia volta a ficar livre
 * para reservas nos dois casos.
 */
export async function returnRental(
  rentalId: string,
  adminUid: string,
  input: { returnedOn: string; check: ReturnCheck | null },
): Promise<OutOfServiceReport | null> {
  const db = getAdminDb();
  return db.runTransaction(async (tx) => {
    const { rentalRef, rental, gameRef, gameSnap } = await readRentalAndGame(db, tx, rentalId);
    if (rental.status !== "picked_up") throw invalidStatus();
    const dayError = returnDayError(input.returnedOn, rental, todaySP());
    if (dayError) throw new ApiError(400, "invalid_return_day", dayError);
    const data = gameSnap.exists ? gameSnap.data() : undefined;
    const bookings = removeBooking(liveBookings(asBookings(data?.bookings), Date.now()), rentalId);
    // Tirou a cópia: as reservas dela tentam outra cópia (leituras antes das gravações)
    const out = gameSnap.exists && input.check?.markUnitUnavailable
      ? await planOutOfService(db, tx, { units: asUnits(data?.units), bookings, checkingUnits: asChecking(data?.checkingUnits) }, rental.unitId)
      : null;

    tx.update(rentalRef, {
      status: "returned",
      returnedAt: FieldValue.serverTimestamp(),
      returnedOn: input.returnedOn,
      returnedBy: adminUid,
      ...(input.check ? checkFields(adminUid, input.check) : { checkPending: true }),
    });
    if (gameSnap.exists) {
      const check = input.check;
      out?.apply();
      tx.update(gameRef, {
        bookings: out?.bookings ?? bookings,
        // Conferir depois: a cópia entra em conferência (com a regra ligada, sai das reservas até conferir)
        ...(check ? {} : { checkingUnits: withChecking(asChecking(data?.checkingUnits), rental.unitId) }),
        // "Mais pedidos": só conta depois que o jogo foi alugado e voltou (teste não conta)
        ...(rental.isTest ? {} : { timesRented: FieldValue.increment(1) }),
        ...(check?.markUnitUnavailable
          ? {
              units: markUnitUnavailable(
                asUnits(data?.units),
                rental.unitId,
                check.note || DEFAULT_UNAVAILABLE_NOTES[check.condition],
              ),
            }
          : {}),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
    return out?.report ?? null;
  });
}

/**
 * Refaz a contagem de "mais pedidos" a partir dos aluguéis devolvidos (para
 * contar os de antes da contagem existir ou corrigir depois de excluir
 * histórico). Devolve a contagem por jogo.
 */
export async function recountTimesRented(): Promise<{ games: number; rentals: number }> {
  const db = getAdminDb();
  const [returned, games] = await Promise.all([
    db.collection("rentals").where("status", "==", "returned").select("gameId", "isTest").get(),
    db.collection("rentalGames").select().get(),
  ]);
  const counts = new Map<string, number>();
  returned.forEach((doc) => {
    const gameId = doc.get("gameId");
    if (doc.get("isTest") === true) return;
    if (typeof gameId === "string" && gameId) counts.set(gameId, (counts.get(gameId) ?? 0) + 1);
  });
  // Em lotes de até 400 gravações (o limite do Firestore é 500)
  let batch = db.batch();
  let pending = 0;
  for (const game of games.docs) {
    batch.update(game.ref, { timesRented: counts.get(game.id) ?? 0 });
    if (++pending === 400) {
      await batch.commit();
      batch = db.batch();
      pending = 0;
    }
  }
  if (pending) await batch.commit();
  return { games: games.size, rentals: returned.size };
}

/** Conclui a conferência de um aluguel devolvido; opcionalmente tira a cópia de circulação. */
export async function checkRental(rentalId: string, adminUid: string, check: ReturnCheck): Promise<OutOfServiceReport | null> {
  const db = getAdminDb();
  return db.runTransaction(async (tx) => {
    const { rentalRef, rental, gameRef, gameSnap } = await readRentalAndGame(db, tx, rentalId);
    if (rental.status !== "returned" || rental.checkPending !== true) {
      throw new ApiError(409, "not_pending_check", "Este aluguel não está esperando conferência. Atualize a página.");
    }
    // Outra devolução da mesma cópia ainda sem conferir: a cópia continua em conferência
    const other = await pendingCheckInTx(db, tx, rental, rentalId);
    const data = gameSnap.exists ? gameSnap.data() : undefined;
    // Tirou a cópia: as reservas dela tentam outra cópia (leituras antes das gravações)
    const out = gameSnap.exists && check.markUnitUnavailable
      ? await planOutOfService(db, tx, { units: asUnits(data?.units), bookings: liveBookings(asBookings(data?.bookings), Date.now()), checkingUnits: asChecking(data?.checkingUnits) }, rental.unitId)
      : null;
    tx.update(rentalRef, checkFields(adminUid, check));
    if (gameSnap.exists) {
      out?.apply();
      tx.update(gameRef, {
        ...(other ? {} : { checkingUnits: withoutChecking(asChecking(data?.checkingUnits), rental.unitId) }),
        ...(out ? { bookings: out.bookings } : {}),
        ...(check.markUnitUnavailable
          ? { units: markUnitUnavailable(asUnits(data?.units), rental.unitId, check.note || DEFAULT_UNAVAILABLE_NOTES[check.condition]) }
          : {}),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
    return out?.report ?? null;
  });
}

/**
 * Retira (ou devolve) o atraso de um aluguel devolvido depois do prazo: quando o
 * atraso foi combinado, ele não mancha o perfil do cliente nem as estatísticas.
 */
export async function setLateWaived(rentalId: string, adminUid: string, waived: boolean): Promise<void> {
  const db = getAdminDb();
  const rentalRef = db.collection("rentals").doc(rentalId);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(rentalRef);
    if (!snap.exists) throw new ApiError(404, "not_found", "Aluguel não encontrado.");
    const rental = snap.data() as RentalType;
    if (!returnedAfterDue(rental)) {
      throw new ApiError(409, "not_late", "Este aluguel não foi devolvido com atraso. Atualize a página.");
    }
    tx.update(
      rentalRef,
      waived
        ? { lateWaived: true, lateWaivedAt: FieldValue.serverTimestamp(), lateWaivedBy: adminUid }
        : { lateWaived: FieldValue.delete(), lateWaivedAt: FieldValue.delete(), lateWaivedBy: FieldValue.delete() },
    );
  });
}

/** Altera a devolução de um aluguel ativo, sem cruzar outra reserva da mesma cópia. */
export async function changeDueDate(rentalId: string, dueDate: string): Promise<void> {
  const db = getAdminDb();
  await db.runTransaction(async (tx) => {
    const { rentalRef, rental, gameRef, gameSnap } = await readRentalAndGame(db, tx, rentalId);
    const settingsSnap = await tx.get(settingsRef(db));
    if (rental.status !== "reserved" && rental.status !== "picked_up") throw invalidStatus();
    if (dueDate < rental.startDate) {
      throw new ApiError(400, "invalid_body", "Corpo da requisição inválido.");
    }
    // Folga entre aluguéis da mesma cópia, como nas reservas novas
    const gap = gapDaysOf(availabilityOptions(readSettings(settingsSnap)));

    if (gameSnap.exists) {
      const data = gameSnap.data();
      // Holds vencidos não bloqueiam a nova data (e somem do jogo ao gravar).
      const bookings = liveBookings(asBookings(data?.bookings), Date.now());
      const game = {
        units: asUnits(data?.units),
        bookings,
        rentalDays: Number(data?.rentalDays ?? 0),
      };
      if (!canChangeDueDate(game, rentalId, dueDate, todaySP(), gap)) {
        const blocker = dueDateBlocker(game, rentalId, dueDate, todaySP(), gap);
        throw new ApiError(
          409,
          "due_date_conflict",
          blocker
            ? gap > 1
              ? `A nova data não deixa a folga de ${gap} dias antes da próxima reserva desta cópia (retirada em ${formatDateBR(blocker.startDate)}).`
              : `A nova data cruza com a próxima reserva desta cópia (retirada em ${formatDateBR(blocker.startDate)}).`
            : "A nova data cruza com outra reserva desta cópia.",
        );
      }
      tx.update(gameRef, {
        bookings: updateBooking(bookings, rentalId, { dueDate }),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }
    tx.update(rentalRef, { dueDate });
  });
}

/** Bloqueia ou desbloqueia um cliente (o cadastro precisa existir). */
export async function setCustomerBlocked(
  uid: string,
  blocked: boolean,
  reason?: string,
): Promise<void> {
  const db = getAdminDb();
  const ref = db.collection("rentalCustomers").doc(uid);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new ApiError(404, "not_found", "Cliente não encontrado.");
    tx.update(ref, {
      isBlocked: blocked,
      blockedReason: blocked ? reason : FieldValue.delete(),
    });
  });
}

/**
 * Admin corrige o cadastro do cliente (nome, WhatsApp, CPF e, no cliente sem
 * conta, o e-mail; numa conta o e-mail é o do login). Mantém o índice do CPF
 * único e atualiza o contato copiado nos aluguéis e pedidos dele.
 */
export async function updateCustomerByAdmin(
  uid: string,
  body: { name?: unknown; phone?: unknown; cpf?: unknown; email?: unknown },
): Promise<{ updated: number }> {
  const db = getAdminDb();
  const settings = readSettings(await settingsRef(db).get());
  const customerRef = db.collection("rentalCustomers").doc(uid);

  return db.runTransaction(async (tx) => {
    const snap = await tx.get(customerRef);
    if (!snap.exists) throw new ApiError(404, "not_found", "Cliente não encontrado.");
    const current = snap.data() as RentalCustomerType;
    const check = checkGuest(
      {
        name: typeof body.name === "string" ? body.name : "",
        phone: typeof body.phone === "string" ? body.phone : "",
        cpf: typeof body.cpf === "string" ? body.cpf : "",
        email: current.guest && typeof body.email === "string" ? body.email : "",
      },
      settings.requireCpf,
    );
    if (!check.ok) throw new ApiError(400, "invalid_profile", check.message);
    const { name, phone, cpf } = check.guest;
    const email = current.guest ? check.guest.email : (current.email ?? "");

    const oldCpf = String(current.cpf ?? "");
    const newIndexRef = cpf && cpf !== oldCpf ? db.collection("rentalCpfIndex").doc(cpf) : null;
    if (newIndexRef) {
      const indexSnap = await tx.get(newIndexRef);
      if (indexSnap.exists && indexSnap.data()?.uid !== uid) {
        throw new ApiError(409, "cpf_in_use", "Este CPF já está no cadastro de outro cliente.");
      }
    }
    const [rentalsSnap, ordersSnap] = await Promise.all([
      tx.get(db.collection("rentals").where("customerUid", "==", uid)),
      tx.get(db.collection("rentalOrders").where("customerUid", "==", uid)),
    ]);
    const docs = [...rentalsSnap.docs, ...ordersSnap.docs];
    if (docs.length > MAX_GUEST_MERGE_DOCS) {
      throw new ApiError(409, "too_large", "Este cliente tem histórico demais para atualizar de uma vez.");
    }

    // ---- escritas ----
    tx.update(customerRef, { name, phone, cpf, email });
    if (newIndexRef) tx.set(newIndexRef, current.guest ? { uid, guest: true } : { uid });
    if (oldCpf && oldCpf !== cpf) tx.delete(db.collection("rentalCpfIndex").doc(oldCpf));
    const contact = { name, email, phone };
    for (const d of docs) tx.update(d.ref, { customer: contact });
    return { updated: docs.length };
  });
}
