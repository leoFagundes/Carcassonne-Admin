import { ApiError, readJson, requirePermission, withApi } from "@/services/server/apiHelpers";
import { unlinkVideo } from "@/services/server/videoService";

/** Admin: desliga o vídeo do jogo (ele continua na Galeria, avulso). */
export const POST = withApi(async (req) => {
  await requirePermission(req, "aluguel.jogos");
  const b = ((await readJson<unknown>(req)) ?? {}) as Record<string, unknown>;
  if (typeof b.videoId !== "string") throw new ApiError(400, "invalid_body", "Corpo da requisição inválido.");
  return unlinkVideo(b.videoId);
});
