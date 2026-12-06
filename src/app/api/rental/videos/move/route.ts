import { ApiError, readJson, requirePermission, withApi } from "@/services/server/apiHelpers";
import { moveVideo } from "@/services/server/videoService";

/** Admin: põe o vídeo num jogo (no fim da lista) ou tira de jogo (gameId null). */
export const POST = withApi(async (req) => {
  await requirePermission(req, "aluguel.jogos");
  const b = ((await readJson<unknown>(req)) ?? {}) as Record<string, unknown>;
  if (typeof b.videoId !== "string" || (b.gameId !== null && typeof b.gameId !== "string")) {
    throw new ApiError(400, "invalid_body", "Corpo da requisição inválido.");
  }
  return moveVideo(b.videoId, b.gameId as string | null);
});
