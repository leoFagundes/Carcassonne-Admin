import { ApiError, optionalUser, readJson, withApi } from "@/services/server/apiHelpers";
import { countVideoView } from "@/services/server/videoService";

/** Cliente tocou num vídeo da lista: conta a visualização (só com direito aos vídeos). */
export const POST = withApi(async (req) => {
  const user = await optionalUser(req);
  const b = ((await readJson<unknown>(req)) ?? {}) as Record<string, unknown>;
  if (typeof b.rentalId !== "string" || typeof b.videoId !== "string" || (b.token !== undefined && typeof b.token !== "string")) {
    throw new ApiError(400, "invalid_body", "Corpo da requisição inválido.");
  }
  return countVideoView(b.rentalId, b.token as string | undefined, user?.uid ?? null, b.videoId);
});
