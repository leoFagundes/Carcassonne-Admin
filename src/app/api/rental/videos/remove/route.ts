import { ApiError, readJson, requirePermission, withApi } from "@/services/server/apiHelpers";
import { deleteVideo } from "@/services/server/videoService";

/** Admin: apaga o vídeo de vez (o jogo ligado fica sem vídeo). */
export const POST = withApi(async (req) => {
  await requirePermission(req, "aluguel.jogos");
  const b = ((await readJson<unknown>(req)) ?? {}) as Record<string, unknown>;
  if (typeof b.videoId !== "string") throw new ApiError(400, "invalid_body", "Corpo da requisição inválido.");
  return deleteVideo(b.videoId);
});
