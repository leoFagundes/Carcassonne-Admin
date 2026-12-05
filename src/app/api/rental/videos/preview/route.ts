import { ApiError, readJson, requirePermission, withApi } from "@/services/server/apiHelpers";
import { previewVideo } from "@/services/server/videoService";

/** Admin: link temporário para conferir o vídeo. */
export const POST = withApi(async (req) => {
  await requirePermission(req, "aluguel.jogos");
  const b = ((await readJson<unknown>(req)) ?? {}) as Record<string, unknown>;
  if (typeof b.videoId !== "string") throw new ApiError(400, "invalid_body", "Corpo da requisição inválido.");
  return previewVideo(b.videoId);
});
