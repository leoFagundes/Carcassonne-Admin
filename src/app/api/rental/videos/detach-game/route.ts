import { ApiError, readJson, requirePermission, withApi } from "@/services/server/apiHelpers";
import { detachGameVideos } from "@/services/server/videoService";

/** Admin, ao excluir um jogo: os vídeos dele vão para "Outros vídeos" (keep) ou são apagados (delete). */
export const POST = withApi(async (req) => {
  await requirePermission(req, "aluguel.jogos");
  const b = ((await readJson<unknown>(req)) ?? {}) as Record<string, unknown>;
  if (typeof b.gameId !== "string" || (b.mode !== "keep" && b.mode !== "delete")) {
    throw new ApiError(400, "invalid_body", "Corpo da requisição inválido.");
  }
  return detachGameVideos(b.gameId, b.mode);
});
