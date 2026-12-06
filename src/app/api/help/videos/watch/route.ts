import { ApiError, readJson, requireAdmin, withApi } from "@/services/server/apiHelpers";
import { watchHelpVideo } from "@/services/server/videoService";

/** Qualquer admin: link temporário de um vídeo ligado à Ajuda. */
export const POST = withApi(async (req) => {
  await requireAdmin(req);
  const b = ((await readJson<unknown>(req)) ?? {}) as Record<string, unknown>;
  if (typeof b.videoId !== "string") throw new ApiError(400, "invalid_body", "Corpo da requisição inválido.");
  return watchHelpVideo(b.videoId);
});
