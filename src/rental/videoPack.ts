import type {
  RentalGameType,
  RentalSettingsType,
  RentalType,
  RentalVideoEntitlement,
  RentalVideoPack,
  RentalVideoSettings,
} from "@/types";
import { videoAccess } from "./videos";

/**
 * Pacote de vídeos de como jogar: todos os vídeos de um jogo, por um preço
 * só (ou grátis). O preço do jogo (cadastro) vale sobre o padrão de Regras,
 * mesmo quando é "grátis". Desconto e promoção nunca valem para os vídeos.
 */

/** R$ 500,00, em centavos: teto do preço de um pacote. */
export const MAX_VIDEO_PRICE = 50_000;

export const DEFAULT_VIDEO_SETTINGS: RentalVideoSettings = {
  defaultPrice: 0,
  askBeforePayment: true,
  allowBuyLater: true,
  legacyAccess: "free",
};

const cents = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.min(MAX_VIDEO_PRICE, Math.round(value)) : null;

/** Regras dos vídeos salvas, limpas (ausente → padrão: grátis, com aviso e compra depois). */
export function sanitizeVideoSettings(raw: unknown): RentalVideoSettings {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_VIDEO_SETTINGS };
  const v = raw as Partial<RentalVideoSettings>;
  return {
    defaultPrice: cents(v.defaultPrice) ?? 0,
    askBeforePayment: v.askBeforePayment !== false,
    allowBuyLater: v.allowBuyLater !== false,
    legacyAccess: v.legacyAccess === "offer" ? "offer" : "free",
  };
}

/** Preço do pacote no cadastro do jogo, limpo (ausente ou inválido → "padrão"). */
export function sanitizeVideoPack(raw: unknown): RentalVideoPack {
  if (!raw || typeof raw !== "object") return { pricing: "default" };
  const p = raw as Partial<RentalVideoPack>;
  if (p.pricing === "free") return { pricing: "free" };
  if (p.pricing === "custom") {
    const price = cents(p.price);
    return price === null ? { pricing: "default" } : { pricing: "custom", price };
  }
  return { pricing: "default" };
}

type GamePick = Pick<RentalGameType, "videoPack" | "videoCount" | "hasVideo">;
type Settings = Pick<RentalSettingsType, "videos"> | null | undefined;

/** O jogo tem vídeos (a contagem, ou o selo antigo de um vídeo só). */
export const gameHasVideos = (game: Partial<GamePick>) => (game.videoCount ?? 0) > 0 || game.hasVideo === true;

/** Preço do pacote do jogo agora (centavos; 0 = grátis). */
export function packPrice(game: Partial<GamePick>, settings: Settings): number {
  const pack = sanitizeVideoPack(game.videoPack);
  if (pack.pricing === "free") return 0;
  if (pack.pricing === "custom") return pack.price ?? 0;
  return sanitizeVideoSettings(settings?.videos).defaultPrice;
}

/**
 * O que fica decidido no pedido para os vídeos deste jogo. Sem vídeos → nada
 * (undefined). Grátis → incluído. Pago → incluído se o cliente marcou, senão
 * "oferecido e não comprado".
 */
export function planVideo(
  game: Partial<GamePick>,
  settings: Settings,
  chosen: boolean,
  source: "order" | "counter" = "order",
): RentalVideoEntitlement | undefined {
  if (!gameHasVideos(game)) return undefined;
  const price = packPrice(game, settings);
  if (price === 0) return { status: "included", price: 0, source: "free" };
  return chosen ? { status: "included", price, source } : { status: "declined", price };
}

/** Quanto os vídeos somam ao aluguel (só o que foi incluído e pago). */
export const videoCharge = (video: RentalVideoEntitlement | undefined) =>
  video?.status === "included" ? video.price : 0;

export type VideoState =
  /** Grátis ou comprado, com o aluguel ativo: assiste. */
  | "watch"
  /** Pago, não comprado (dá para comprar depois, se ligado). */
  | "buy"
  /** Pago, não comprado, e comprar depois está desligado. */
  | "locked"
  /** Pedido ainda aguardando pagamento. */
  | "pending"
  /** Devolvido ou cancelado: acabou. */
  | "ended";

/**
 * Situação dos vídeos de um aluguel para o cliente. `currentPrice` é o preço
 * do pacote agora (para aluguéis sem decisão no pedido).
 */
export function videoState(
  rental: Pick<RentalType, "status" | "video">,
  settings: Settings,
  currentPrice: number,
): VideoState {
  const access = videoAccess(rental);
  if (access === "ended") return "ended";
  // Pedido ainda sem pagamento: libera ao confirmar só o que foi comprado nele
  if (access === "not_yet") return rental.video?.status === "declined" ? "locked" : "pending";
  const v = sanitizeVideoSettings(settings?.videos);
  if (rental.video?.status === "included") return "watch";
  // Sem decisão no pedido (aluguel antigo ou vídeo que chegou depois): segue Regras
  if (!rental.video && (v.legacyAccess === "free" || currentPrice === 0)) return "watch";
  return v.allowBuyLater ? "buy" : "locked";
}

/** Preço para comprar depois: o oferecido no pedido, ou o de agora (sem decisão no pedido). */
export const laterPrice = (rental: Pick<RentalType, "video">, currentPrice: number) =>
  rental.video?.status === "declined" ? rental.video.price : currentPrice;

/** "R$ 5,00" para o pacote, ou "Grátis". */
export const packLabel = (price: number, format: (cents: number) => string) => (price === 0 ? "Grátis" : format(price));
