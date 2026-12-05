import { ApiError, readJson, requirePermission, withApi } from "@/services/server/apiHelpers";
import { linkVideo } from "@/services/server/videoService";

/** Admin: liga um vídeo da Galeria ao jogo (videoId null = o jogo fica sem vídeo). */
export const POST = withApi(async (req) => {
  await requirePermission(req, "aluguel.jogos");
  const b = ((await readJson<unknown>(req)) ?? {}) as Record<string, unknown>;
  if (typeof b.gameId !== "string" || (b.videoId !== null && typeof b.videoId !== "string")) {
    throw new ApiError(400, "invalid_body", "Corpo da requisição inválido.");
  }
  return linkVideo(b.videoId as string | null, b.gameId);
});
