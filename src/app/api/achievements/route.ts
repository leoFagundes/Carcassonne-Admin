import { ApiError, readJson, requireAdmin, withApi } from "@/services/server/apiHelpers";
import { parseClaim } from "@/achievements/catalog";
import { grantAchievement } from "@/services/server/achievements";

// Pede uma conquista (cobrinha com 25 pontos, selo perdido da Ajuda).
// A da lenda não passa por aqui: sai quando a muralha é gravada.
export const POST = withApi(async (req) => {
  const user = await requireAdmin(req);
  const id = parseClaim(await readJson<unknown>(req));
  if (!id) throw new ApiError(400, "invalid_body", "Conquista inválida.");
  return grantAchievement(user.uid, id, Date.now());
});
