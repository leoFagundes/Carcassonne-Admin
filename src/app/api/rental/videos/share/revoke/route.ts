import { ApiError, readJson, requirePermission, withApi } from "@/services/server/apiHelpers";
import { revokeShareLink } from "@/services/server/videoService";

/** Admin: desliga um link especial na hora. */
export const POST = withApi(async (req) => {
  await requirePermission(req, "aluguel.jogos");
  const b = ((await readJson<unknown>(req)) ?? {}) as Record<string, unknown>;
  if (typeof b.linkId !== "string") throw new ApiError(400, "invalid_body", "Corpo da requisição inválido.");
  return revokeShareLink(b.linkId);
});
