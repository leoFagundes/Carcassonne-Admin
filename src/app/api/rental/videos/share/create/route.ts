import { ApiError, readJson, requirePermission, withApi } from "@/services/server/apiHelpers";
import { createShareLink } from "@/services/server/videoService";

/** Admin: cria um link especial de um vídeo da Galeria, válido por um tempo. */
export const POST = withApi(async (req) => {
  const token = await requirePermission(req, "aluguel.jogos");
  const b = ((await readJson<unknown>(req)) ?? {}) as Record<string, unknown>;
  if (typeof b.videoId !== "string") throw new ApiError(400, "invalid_body", "Corpo da requisição inválido.");
  return createShareLink(b.videoId, b.durationMs, b.label, token.uid);
});
