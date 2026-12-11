import { requireAdmin, withApi } from "@/services/server/apiHelpers";
import { viewFor } from "@/lenda/engine";
import { CHAPTERS, readProgress } from "@/services/server/lenda/store";

export const GET = withApi(async (req) => {
  const user = await requireAdmin(req);
  return viewFor(await readProgress(user.uid), CHAPTERS, Date.now());
});
