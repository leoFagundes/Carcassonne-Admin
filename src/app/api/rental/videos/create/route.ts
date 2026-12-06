import { ApiError, readJson, requirePermission, withApi } from "@/services/server/apiHelpers";
import { createVideo } from "@/services/server/videoService";

/** Admin: registra na Galeria o vídeo recém-enviado ao Storage (e liga ao jogo, se veio). */
export const POST = withApi(async (req) => {
  const token = await requirePermission(req, "aluguel.jogos");
  const b = ((await readJson<unknown>(req)) ?? {}) as Record<string, unknown>;
  if (
    typeof b.videoId !== "string" ||
    typeof b.storagePath !== "string" ||
    typeof b.fileName !== "string" ||
    (b.title !== undefined && typeof b.title !== "string") ||
    (b.gameId !== undefined && b.gameId !== null && typeof b.gameId !== "string")
  ) {
    throw new ApiError(400, "invalid_body", "Corpo da requisição inválido.");
  }
  return createVideo(
    {
      videoId: b.videoId,
      storagePath: b.storagePath,
      fileName: b.fileName,
      ...(typeof b.title === "string" ? { title: b.title } : {}),
      ...(typeof b.gameId === "string" ? { gameId: b.gameId } : {}),
      durationSec: b.durationSec,
      category: b.category,
      ...(typeof b.thumbnailUrl === "string" && typeof b.thumbnailPath === "string"
        ? { thumbnailUrl: b.thumbnailUrl, thumbnailPath: b.thumbnailPath }
        : {}),
      ...(typeof b.frameUrl === "string" && typeof b.framePath === "string" ? { frameUrl: b.frameUrl, framePath: b.framePath } : {}),
    },
    token.uid,
  );
});
