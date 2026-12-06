import { ApiError, readJson, requirePermission, withApi } from "@/services/server/apiHelpers";
import { updateVideo } from "@/services/server/videoService";

/** Admin: título, miniatura (thumbnailPath null = tirar), categoria (null = sem) e guias da Ajuda do vídeo. */
export const POST = withApi(async (req) => {
  await requirePermission(req, "aluguel.jogos");
  const b = ((await readJson<unknown>(req)) ?? {}) as Record<string, unknown>;
  if (typeof b.videoId !== "string") throw new ApiError(400, "invalid_body", "Corpo da requisição inválido.");
  return updateVideo(b.videoId, {
    title: b.title,
    thumbnailUrl: b.thumbnailUrl,
    thumbnailPath: b.thumbnailPath,
    category: b.category,
    helpGuides: b.helpGuides,
  });
});
