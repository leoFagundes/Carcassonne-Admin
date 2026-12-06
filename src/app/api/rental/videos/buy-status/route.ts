import { ApiError, readJson, requireUser, withApi } from "@/services/server/apiHelpers";
import { verifyVideoPurchase } from "@/services/server/videoPurchaseService";

/** Cliente: situação da compra de vídeos (consulta o Mercado Pago enquanto pendente). */
export const POST = withApi(async (req) => {
  const token = await requireUser(req);
  const b = ((await readJson<unknown>(req)) ?? {}) as Record<string, unknown>;
  if (typeof b.purchaseId !== "string") throw new ApiError(400, "invalid_body", "Corpo da requisição inválido.");
  return verifyVideoPurchase(b.purchaseId, token.uid);
});
