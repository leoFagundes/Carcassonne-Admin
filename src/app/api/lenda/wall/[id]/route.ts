import { ApiError, isDocId, requireAdmin, withApi } from "@/services/server/apiHelpers";
import { getAdminDb } from "@/services/server/firebaseAdmin";
import { removeStone } from "@/services/server/lenda/store";

// Tirar uma gravação da muralha: só master.
export const DELETE = withApi(async (req, ctx) => {
  const user = await requireAdmin(req);
  const snap = await getAdminDb().collection("admins").doc(user.uid).get();
  if ((snap.data() as { role?: string } | undefined)?.role !== "master") {
    throw new ApiError(403, "forbidden", "Só o master pode remover gravações.");
  }
  const { id } = await ctx.params;
  if (!isDocId(id)) throw new ApiError(400, "invalid_body", "Gravação inválida.");
  await removeStone(id);
  return null;
});
