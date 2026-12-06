import { ApiError, readJson, requirePermission, withApi } from "@/services/server/apiHelpers";
import { reorderVideos } from "@/services/server/videoService";

/** Admin: nova ordem dos vídeos de um jogo. */
export const POST = withApi(async (req) => {
  await requirePermission(req, "aluguel.jogos");
  const b = ((await readJson<unknown>(req)) ?? {}) as Record<string, unknown>;
  if (typeof b.gameId !== "string") throw new ApiError(400, "invalid_body", "Corpo da requisição inválido.");
  return reorderVideos(b.gameId, b.ids);
});
