import { ApiError, isDocId, readJson, requireAdmin, withApi } from "@/services/server/apiHelpers";
import { syncWallNames } from "@/services/server/lenda/store";

// Depois de trocar o nome de um admin: a muralha acompanha. O nome novo vem do
// cadastro (nunca do pedido); o anterior só ajuda a reconhecer pedras antigas.
export const POST = withApi(async (req) => {
  await requireAdmin(req);
  const body = await readJson<{ uid?: unknown; previousName?: unknown }>(req);
  const uid = body?.uid;
  if (typeof uid !== "string" || !isDocId(uid)) throw new ApiError(400, "invalid_body", "Administrador inválido.");
  const previous = typeof body?.previousName === "string" ? body.previousName.slice(0, 60) : null;
  return { changed: await syncWallNames(uid, previous) };
});
