import { ApiError, readJson, requireUser, withApi } from "@/services/server/apiHelpers";
import { startVideoPurchase } from "@/services/server/videoPurchaseService";

/** Cliente: comprar os vídeos de como jogar do aluguel depois do pedido (Pix ou cartão). */
export const POST = withApi(async (req) => {
  const token = await requireUser(req);
  const b = ((await readJson<unknown>(req)) ?? {}) as Record<string, unknown>;
  if (typeof b.rentalId !== "string" || (b.channel !== "pix" && b.channel !== "checkout")) {
    throw new ApiError(400, "invalid_body", "Corpo da requisição inválido.");
  }
  return startVideoPurchase(token.uid, b.rentalId, b.channel);
});
