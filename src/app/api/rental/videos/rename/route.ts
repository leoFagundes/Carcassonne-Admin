import { ApiError, readJson, requirePermission, withApi } from "@/services/server/apiHelpers";
import { renameVideo } from "@/services/server/videoService";

/** Admin: novo título do vídeo. */
export const POST = withApi(async (req) => {
  await requirePermission(req, "aluguel.jogos");
  const b = ((await readJson<unknown>(req)) ?? {}) as Record<string, unknown>;
  if (typeof b.videoId !== "string") throw new ApiError(400, "invalid_body", "Corpo da requisição inválido.");
  return renameVideo(b.videoId, b.title);
});
