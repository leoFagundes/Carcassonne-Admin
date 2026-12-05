import { ApiError, readJson, withApi } from "@/services/server/apiHelpers";
import { watchShared } from "@/services/server/videoService";

/** Público: o vídeo de um link especial, enquanto ele valer. */
export const POST = withApi(async (req) => {
  const b = ((await readJson<unknown>(req)) ?? {}) as Record<string, unknown>;
  if (typeof b.linkId !== "string") throw new ApiError(400, "invalid_body", "Corpo da requisição inválido.");
  return watchShared(b.linkId, b.refresh === true);
});
