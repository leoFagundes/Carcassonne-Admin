import { describe, expect, it } from "vitest";
import {
  laterPrice,
  packPrice,
  planVideo,
  sanitizeVideoPack,
  sanitizeVideoSettings,
  videoCharge,
  videoState,
} from "../videoPack";

const paid = { videos: { defaultPrice: 500, askBeforePayment: true, allowBuyLater: true, legacyAccess: "free" as const } };
const game = { videoCount: 2 };

describe("pacote de vídeos: preço", () => {
  it("o do jogo vale sobre o padrão, até grátis", () => {
    expect(packPrice(game, paid)).toBe(500);
    expect(packPrice({ ...game, videoPack: { pricing: "free" } }, paid)).toBe(0);
    expect(packPrice({ ...game, videoPack: { pricing: "custom", price: 800 } }, paid)).toBe(800);
    expect(packPrice(game, null)).toBe(0);
  });

  it("valores salvos limpos", () => {
    expect(sanitizeVideoPack({ pricing: "custom", price: -3 })).toEqual({ pricing: "default" });
    expect(sanitizeVideoPack({ pricing: "custom", price: 999_999 })).toEqual({ pricing: "custom", price: 50_000 });
    expect(sanitizeVideoSettings({ defaultPrice: "5" })).toEqual({ defaultPrice: 0, askBeforePayment: true, allowBuyLater: true, legacyAccess: "free" });
    expect(sanitizeVideoSettings({ allowBuyLater: false, legacyAccess: "offer" })).toMatchObject({ allowBuyLater: false, legacyAccess: "offer" });
  });
});

describe("pacote de vídeos: decidido no pedido", () => {
  it("sem vídeo: nada; grátis: incluído; pago: depende da escolha", () => {
    expect(planVideo({ videoCount: 0 }, paid, true)).toBeUndefined();
    expect(planVideo({ ...game, videoPack: { pricing: "free" } }, paid, false)).toEqual({ status: "included", price: 0, source: "free" });
    expect(planVideo(game, paid, true)).toEqual({ status: "included", price: 500, source: "order" });
    expect(planVideo(game, paid, false)).toEqual({ status: "declined", price: 500 });
    expect(planVideo(game, paid, true, "counter")).toMatchObject({ source: "counter" });
  });

  it("só cobra o que foi incluído e pago", () => {
    expect(videoCharge({ status: "included", price: 500, source: "order" })).toBe(500);
    expect(videoCharge({ status: "declined", price: 500 })).toBe(0);
    expect(videoCharge(undefined)).toBe(0);
  });
});

describe("pacote de vídeos: o que o cliente vê", () => {
  const included = { status: "included" as const, price: 500, source: "order" as const };
  const declined = { status: "declined" as const, price: 500 };

  it("comprado ou grátis assiste; devolvido acabou; aguardando pagamento espera", () => {
    expect(videoState({ status: "reserved", video: included }, paid, 500)).toBe("watch");
    expect(videoState({ status: "picked_up", video: included }, paid, 500)).toBe("watch");
    expect(videoState({ status: "returned", video: included }, paid, 500)).toBe("ended");
    expect(videoState({ status: "canceled", video: included }, paid, 500)).toBe("ended");
    expect(videoState({ status: "awaiting_payment", video: included }, paid, 500)).toBe("pending");
    expect(videoState({ status: "awaiting_payment", video: { status: "declined", price: 500 } }, paid, 500)).toBe("locked");
  });

  it("não comprado: compra depois (se ligado) pelo preço do pedido", () => {
    expect(videoState({ status: "reserved", video: declined }, paid, 900)).toBe("buy");
    expect(laterPrice({ video: declined }, 900)).toBe(500);
    const noLater = { videos: { ...paid.videos, allowBuyLater: false } };
    expect(videoState({ status: "reserved", video: declined }, noLater, 500)).toBe("locked");
  });

  it("sem decisão no pedido (aluguel antigo): segue Regras → Vídeos", () => {
    expect(videoState({ status: "reserved" }, paid, 500)).toBe("watch");
    const offer = { videos: { ...paid.videos, legacyAccess: "offer" as const } };
    expect(videoState({ status: "reserved" }, offer, 500)).toBe("buy");
    expect(laterPrice({}, 700)).toBe(700);
    // Grátis agora: sempre libera
    expect(videoState({ status: "reserved" }, offer, 0)).toBe("watch");
  });
});
