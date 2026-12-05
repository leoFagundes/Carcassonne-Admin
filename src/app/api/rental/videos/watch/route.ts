import { ApiError, optionalUser, readJson, withApi } from "@/services/server/apiHelpers";
import { watchVideo } from "@/services/server/videoService";

/**
 * Vídeo de como jogar de um aluguel. Funciona sem login (pelo código do link
 * do e-mail); logado, a conta dona do aluguel e os admins também entram.
 */
export const POST = withApi(async (req) => {
  const user = await optionalUser(req);
  const b = ((await readJson<unknown>(req)) ?? {}) as Record<string, unknown>;
  if (typeof b.rentalId !== "string" || (b.token !== undefined && typeof b.token !== "string")) {
    throw new ApiError(400, "invalid_body", "Corpo da requisição inválido.");
  }
  return watchVideo(b.rentalId, b.token as string | undefined, user?.uid ?? null, b.refresh === true);
});
