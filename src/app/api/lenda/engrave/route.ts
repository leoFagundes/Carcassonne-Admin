import { ApiError, isDocId, readJson, requireAdmin, withApi } from "@/services/server/apiHelpers";
import { engrave } from "@/services/server/lenda/store";

export const POST = withApi(async (req) => {
  const user = await requireAdmin(req);
  const body = await readJson<{ adminIds?: unknown; name?: unknown }>(req);
  const ids = body?.adminIds;
  if (!Array.isArray(ids) || ids.length > 50 || !ids.every(isDocId)) {
    throw new ApiError(400, "invalid_body", "Lista de administradores inválida.");
  }
  if (body.name != null && typeof body.name !== "string") {
    throw new ApiError(400, "invalid_body", "Nome inválido.");
  }
  return engrave(user.uid, ids as string[], body.name ?? null, Date.now());
});
