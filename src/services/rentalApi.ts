import type { HelpVideo } from "@/help/videos";
import type { ChatAnswer, ChatMessage } from "@/help/assistant";
import { auth } from "@/services/firebaseConfig";
import type { OrderPaymentStatus, RentalReturnCondition } from "@/types";
import type { OrderInput } from "@/rental/orders";
import type { CancelOutcome } from "@/rental/payments";
import type { OutOfServiceReport } from "@/rental/returns";
import type { LendaState, SealSpot } from "@/lenda/core";

export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; code: string; message: string; gameId?: string; pendingRentalId?: string };

const INTERNAL_ERROR = "Erro inesperado. Tente novamente.";

/** Conferência da devolução: estado do jogo, observação e se a cópia sai de circulação. */
export type RentalCheckInput = { condition: RentalReturnCondition; note?: string; markUnitUnavailable: boolean };

async function call<T>(
  path: string,
  body: unknown = {},
  /** auth: true (padrão, exige login), false (sem login) ou "optional" (manda se estiver logado). */
  options: { auth?: boolean | "optional"; method?: "GET" | "POST" | "DELETE" } = {}
): Promise<ApiResult<T>> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };

  if (options.auth !== false && !(options.auth === "optional" && !auth.currentUser)) {
    const user = auth.currentUser;
    if (!user) {
      return { ok: false, code: "unauthenticated", message: "Faça login para continuar." };
    }
    try {
      headers.Authorization = `Bearer ${await user.getIdToken()}`;
    } catch (error) {
      console.error("Erro ao obter token de acesso: ", error);
      return { ok: false, code: "unauthenticated", message: "Faça login para continuar." };
    }
  }

  let response: Response;
  try {
    const method = options.method ?? "POST";
    response = await fetch(path, method === "GET" || method === "DELETE" ? { method, headers } : { method, headers, body: JSON.stringify(body) });
  } catch (error) {
    console.error("Erro de rede ao chamar a API: ", error);
    return { ok: false, code: "network", message: "Sem conexão. Tente novamente." };
  }

  try {
    const json = await response.json();
    if (json && typeof json === "object" && typeof json.ok === "boolean") {
      return json as ApiResult<T>;
    }
  } catch {
    // resposta não-JSON: cai no erro genérico abaixo
  }
  return { ok: false, code: "internal", message: INTERNAL_ERROR };
}

const rentalPath = (id: string, action: string) =>
  `/api/rental/rentals/${encodeURIComponent(id)}/${action}`;

const orderPath = (id: string, action: string) =>
  `/api/rental/orders/${encodeURIComponent(id)}/${action}`;

export const rentalApi = {
  createOrder: (input: OrderInput) =>
    call<{ orderId: string; code: string; checkoutUrl?: string; pixCode?: string }>("/api/rental/orders", input),

  /** Admin: aluguel criado no balcão. `override_required` traz `overrides` para confirmar. */
  createAdminOrder: (body: {
    customer:
      | { kind: "existing"; uid: string }
      | { kind: "new"; guest: { name: string; phone: string; cpf: string; email: string } };
    gameIds: string[];
    startDate: string;
    overrides: import("@/rental/adminOrders").AdminOverride[];
    periods?: Record<string, number>;
    videos?: string[];
    customTime?: Record<string, import("@/rental/customTime").CustomTime>;
    payment: import("@/rental/adminOrders").AdminPaymentChoice;
    pickupNow: boolean;
    acceptedRules: boolean;
  }) =>
    call<{
      orderId: string;
      code: string;
      customerUid: string;
      holdUntil?: number;
      checkoutUrl?: string;
      pixCode?: string;
    }>("/api/rental/orders/admin", body),

  /** Admin: cancela um pedido ainda não pago e libera as cópias. */
  abortOrder: (id: string) => call<null>(orderPath(id, "abort"), {}),

  reopenCheckout: (id: string) => call<{ checkoutUrl: string }>(orderPath(id, "checkout"), {}),

  verifyOrder: (id: string) => call<unknown>(orderPath(id, "verify"), {}),

  cancelPendingOrder: (id: string) => call<null>(orderPath(id, "cancel"), {}),

  /** Admin, em pedido pago online: `refundAmount` em centavos (0 = sem reembolso). */
  cancel: (id: string, reason?: string, refundAmount?: number) =>
    call<CancelOutcome>(rentalPath(id, "cancel"), { reason, refundAmount }),

  /** Cliente cancela o próprio aluguel (vale a política de reembolso, mesmo numa conta de admin). */
  cancelAsCustomer: (id: string) => call<CancelOutcome>(rentalPath(id, "cancel"), { as: "customer" }),

  /** Admin. `requestId`: um por pedido de reembolso (repetir o mesmo não reembolsa duas vezes). */
  refundOrder: (id: string, body: { amount: number; requestId: string; reason?: string; cancelRentals?: boolean }) =>
    call<{ amount: number; status: OrderPaymentStatus; canceled: number }>(orderPath(id, "refund"), body),

  /** Admin: decide um cancelamento em análise. */
  reviewCancellation: (
    id: string,
    body: { decision: "approve"; amount: number; reason?: string } | { decision: "deny"; reason: string }
  ) =>
    call<{ kind: "approved"; amount: number } | { kind: "denied" }>(orderPath(id, "review"), body),

  /** Admin: situação da integração com o Mercado Pago (vem das variáveis do servidor). */
  paymentsStatus: () =>
    call<{ configured: boolean; mode: "test" | "production" | null }>("/api/rental/payments/status", undefined, {
      method: "GET",
    }),

  /** `ignorePendingCheck`: entregar mesmo com a cópia ainda sem conferir (regra "só avisar"). */
  pickup: (id: string, ignorePendingCheck = false) =>
    call<null>(rentalPath(id, "pickup"), ignorePendingCheck ? { ignorePendingCheck: true } : {}),

  /** Devolução no dia em que o cliente devolveu; `check: null` deixa para conferir depois. */
  returnRental: (id: string, body: { returnedOn: string; check: RentalCheckInput | null }) =>
    call<OutOfServiceReport | null>(rentalPath(id, "return"), body),

  /** Conclui a conferência de um aluguel devolvido. */
  /** Tirando a cópia: devolve as reservas dela que mudaram de cópia ou ficaram sem cópia. */
  checkRental: (id: string, body: RentalCheckInput) => call<OutOfServiceReport | null>(rentalPath(id, "check"), body),

  changeDueDate: (id: string, dueDate: string) =>
    call<null>(rentalPath(id, "due-date"), { dueDate }),

  /** Retira o atraso de um aluguel devolvido depois do prazo (ou volta a contar). */
  setLateWaived: (id: string, waived: boolean) => call<null>(rentalPath(id, "late"), { waived }),

  saveProfile: (body: { name: string; phone: string; cpf: string; acceptTerms: boolean }) =>
    call<null>("/api/rental/profile", body),

  setBlocked: (uid: string, blocked: boolean, reason?: string) =>
    call<null>(`/api/rental/customers/${encodeURIComponent(uid)}/block`, { blocked, reason }),

  /** Admin: expira de vez os pedidos online cujo prazo para pagar acabou (mesma rotina do cron). */
  sweepExpired: () => call<{ expired: number; paid: number; skipped: number }>("/api/rental/payments/sweep", {}),

  /** Admin: exclui de vez aluguéis encerrados (até 200 por chamada). */
  deleteRentals: (ids: string[], force = false) =>
    call<{ deleted: number; skipped: { id: string; message: string }[] }>("/api/rental/rentals/delete", {
      ids,
      force,
    }),

  /** Admin: refaz a contagem de "mais pedidos" a partir dos aluguéis devolvidos. */
  recountPopularity: () => call<{ games: number; rentals: number }>("/api/rental/popularity"),

  /** Admin: registra na Galeria o vídeo recém-enviado (no fim da lista do jogo, se vier). */
  createVideo: (body: {
    videoId: string;
    storagePath: string;
    fileName: string;
    title?: string;
    gameId?: string;
    durationSec?: number;
    thumbnailUrl?: string;
    thumbnailPath?: string;
    frameUrl?: string;
    framePath?: string;
    category?: string;
  }) => call<{ videoId: string }>("/api/rental/videos/create", body),
  /** Admin: põe o vídeo num jogo (null = "Outros vídeos"). */
  moveVideo: (videoId: string, gameId: string | null) => call<{ ok: true }>("/api/rental/videos/move", { videoId, gameId }),
  /** Admin: nova ordem dos vídeos do jogo. */
  reorderVideos: (gameId: string, ids: string[]) => call<{ ok: true }>("/api/rental/videos/reorder", { gameId, ids }),
  /** Admin: título, miniatura (thumbnailPath null tira), categoria (null tira) e guias da Ajuda. */
  updateVideo: (
    videoId: string,
    patch: { title?: string; thumbnailUrl?: string; thumbnailPath?: string | null; category?: string | null; helpGuides?: string[] },
  ) => call<{ ok: true }>("/api/rental/videos/update", { videoId, ...patch }),
  /** Admin: renomeia uma categoria dos vídeos sem jogo (to vazio = tira a categoria). */
  renameVideoCategory: (from: string, to: string) => call<{ count: number }>("/api/rental/videos/category", { from, to }),
  /** Qualquer admin: vídeos ligados a guias da Ajuda. */
  helpVideos: () => call<{ videos: HelpVideo[] }>("/api/help/videos"),
  /** Qualquer admin: link temporário de um vídeo da Ajuda. */
  watchHelpVideo: (videoId: string) => call<{ url: string; expiresAt: number }>("/api/help/videos/watch", { videoId }),
  /** Assistente da Ajuda (só master e acesso total). */
  askHelp: (messages: ChatMessage[]) => call<ChatAnswer>("/api/help/ask", { messages }),
  /** Admin, ao excluir um jogo: vídeos vão para "Outros vídeos" (keep) ou são apagados. */
  detachGameVideos: (gameId: string, mode: "keep" | "delete") =>
    call<{ count: number }>("/api/rental/videos/detach-game", { gameId, mode }),
  /** Admin: apaga o vídeo de vez. */
  deleteVideo: (videoId: string) => call<{ ok: true }>("/api/rental/videos/remove", { videoId }),
  /** Admin: link temporário para conferir o vídeo. */
  previewVideo: (videoId: string) => call<{ url: string; expiresAt: number }>("/api/rental/videos/preview", { videoId }),
  /** Admin: link especial de um vídeo, válido por `durationMs`. */
  createShareLink: (videoId: string, durationMs: number, label?: string) =>
    call<{ id: string; expiresAt: number }>("/api/rental/videos/share/create", { videoId, durationMs, ...(label ? { label } : {}) }),
  /** Admin: desliga um link especial. */
  revokeShareLink: (linkId: string) => call<{ ok: true }>("/api/rental/videos/share/revoke", { linkId }),
  /** Público: vídeo de um link especial. */
  watchShared: (linkId: string, refresh = false) =>
    call<
      | { state: "ok"; url: string; expiresAt: number; linkExpiresAt: number; title: string }
      | { state: "expired" | "revoked" | "no_video" }
    >("/api/rental/videos/share/watch", { linkId, refresh }, { auth: false }),
  /** Vídeos de um aluguel: pelo código do link (sem login) ou pela conta dona. */
  watchVideo: (rentalId: string, token: string | undefined, refresh = false) =>
    call<{
      state: "watch" | "buy" | "locked" | "pending" | "ended" | "no_video";
      gameName: string;
      dueDate: string;
      rentalStatus: string;
      videos: { id: string; title: string; durationSec?: number; thumbnailUrl?: string; url?: string }[];
      price?: number;
      expiresAt?: number;
      pendingPurchaseId?: string;
    }>("/api/rental/videos/watch", { rentalId, ...(token ? { token } : {}), refresh }, { auth: "optional" }),
  /** Cliente: comprar os vídeos do aluguel depois do pedido. */
  buyVideos: (rentalId: string, channel: "pix" | "checkout") =>
    call<{ purchaseId: string; pixCode?: string; checkoutUrl?: string; amount: number; expiresAt: number }>("/api/rental/videos/buy", { rentalId, channel }),
  /** Cliente: situação da compra de vídeos. */
  videoPurchaseStatus: (purchaseId: string) =>
    call<{ status: "pending" | "approved" | "rejected" | "expired" | "refunded" }>("/api/rental/videos/buy-status", { purchaseId }),
  /** Cliente tocou num vídeo da lista (conta a visualização). */
  countVideoView: (rentalId: string, token: string | undefined, videoId: string) =>
    call<{ ok: true }>("/api/rental/videos/view", { rentalId, videoId, ...(token ? { token } : {}) }, { auth: "optional" }),

  /** Admin: apaga os aluguéis de teste (libera as cópias; dinheiro em aberto no Mercado Pago impede). */
  deleteTestRentals: () =>
    call<{ deleted: number; skipped: { id: string; message: string }[]; remaining: number }>("/api/rental/rentals/delete-tests", {}),

  /** Admin: apaga o histórico de aluguéis do cliente; `force` inclui os em andamento. */
  deleteCustomerHistory: (uid: string, force = false) =>
    call<{ deleted: number; skipped: { id: string; message: string }[] }>(
      `/api/rental/customers/${encodeURIComponent(uid)}/history`,
      { force },
    ),

  /** Admin: corrige o cadastro do cliente. */
  updateCustomer: (uid: string, body: { name: string; phone: string; cpf: string; email?: string }) =>
    call<{ updated: number }>(`/api/rental/customers/${encodeURIComponent(uid)}/profile`, body),

  /** Admin: registra (ou desfaz) o pagamento recebido no balcão. */
  setCounterPayment: (
    id: string,
    body: { kind: "paid"; method: import("@/types").CounterPaymentMethod } | { kind: "clear" },
  ) => call<null>(orderPath(id, "counter-payment"), body),
};

export const adminApi = {
  /** Avisa o cliente por e-mail da reserva que a equipe acabou de cancelar. */
  reserveCanceledEmail: (id: string) =>
    call<{ sent: boolean; skipped?: string }>("/api/reserves/canceled-email", { id }),

  /** Prévia (HTML) de um e-mail automático com os textos ainda não salvos. */
  emailTemplatePreview: (id: import("@/utils/emailTemplates").EmailTemplateId, config: Record<string, string>) =>
    call<{ html: string; subject: string }>("/api/email-templates/preview", { id, config }),

  /** Envia o e-mail de exemplo (versão salva) para um endereço de teste. */
  emailTemplateTest: (id: import("@/utils/emailTemplates").EmailTemplateId, to: string) =>
    call<null>("/api/email-templates/test", { id, to }),

  /** Números dos e-mails enviados (Resend). */
  /** Detalhe de um e-mail enviado (Resend), com o HTML para a prévia. */
  emailDetail: (id: string) =>
    call<import("@/services/server/resendStats").EmailDetail>(`/api/admin/email-stats/${encodeURIComponent(id)}`, undefined, { method: "GET" }),

  emailStats: (refresh = false) =>
    call<import("@/services/server/resendStats").EmailStatsResult>(
      `/api/admin/email-stats${refresh ? "?refresh=1" : ""}`,
      undefined,
      { method: "GET" },
    ),

  /** Usuários → Todas as contas: os logins do site que não são administradores. */
  listAccounts: () =>
    call<{ accounts: import("@/app/api/accounts/list/route").AccountRow[]; truncated: boolean }>("/api/accounts/list", undefined, { method: "GET" }),

  /** Cardápio/acervo do cliente: o pacote pronto do servidor vence na hora (o admin salvou algo). */
  revalidatePublic: (areas: import("@/utils/publicChange").PublicArea[]) =>
    call<{ areas: string[] }>("/api/public/revalidate", { areas }),

  /** Usuários: último acesso de cada administrador, por uid. */
  adminsActivity: () =>
    call<{ activity: Record<string, import("@/app/api/accounts/admins-activity/route").AdminActivity> }>("/api/accounts/admins-activity", undefined, { method: "GET" }),

  /** Exclui de vez a conta (login, cadastro, acesso de admin e histórico de aluguéis). */
  deleteAccount: (uid: string, force = false) =>
    call<{ rentals: number }>(`/api/accounts/${encodeURIComponent(uid)}/delete`, { force }),
};

export const accountApi = {
  sendVerification: (from: "admin" | "aluguel") =>
    call<null>("/api/auth/send-verification", { from }),

  sendPasswordReset: (email: string, from: "admin" | "aluguel") =>
    call<null>("/api/auth/send-password-reset", { email, from }, { auth: false }),

  /** Minha conta: encerra a sessão do admin em todos os aparelhos (inclusive este). */
  signOutEverywhere: () => call<{ revokedAt: number }>("/api/auth/sign-out-everywhere"),
};

export const lendaApi = {
  state: () => call<LendaState>("/api/lenda/state", undefined, { method: "GET" }),
  /** Muralha da entrada (sem login): só os nomes. */
  publicWall: () =>
    call<{ stones: import("@/lenda/core").WallStone[] }>("/api/lenda/wall", undefined, { method: "GET", auth: false }),
  start: () => call<LendaState>("/api/lenda/start"),
  seal: (spot: SealSpot) => call<{ fragment: string }>("/api/lenda/seal", { spot }),
  /** Recomeça a partir de um capítulo já alcançado (ele e os seguintes ficam sem solução). */
  rewind: (n: number) => call<LendaState>("/api/lenda/rewind", { n }),
  answer: (answer: string) => call<{ correct: boolean; state: LendaState }>("/api/lenda/answer", { answer }),
  engrave: (adminIds: string[], name: string | null) =>
    call<{ stoneId: string }>("/api/lenda/engrave", { adminIds, name }),
  /** Depois de trocar o nome de um admin: as pedras com o nome dele acompanham. */
  syncWallName: (uid: string, previousName: string | null) =>
    call<{ changed: number }>("/api/lenda/wall/sync", { uid, previousName }),
  removeStone: (id: string) =>
    call<null>(`/api/lenda/wall/${encodeURIComponent(id)}`, undefined, { method: "DELETE" }),
};

export const achievementsApi = {
  /** Pede a conquista; granted: false se já tinha. */
  claim: (body: { id: "selo-perdido" } | { id: "cobra-normal" | "cobra-obstaculos"; mode: import("@/types").SnakeMode; score: number }) =>
    call<{ granted: boolean }>("/api/achievements", body),
};
