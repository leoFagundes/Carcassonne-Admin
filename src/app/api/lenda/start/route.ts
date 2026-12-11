import { requireAdmin, withApi } from "@/services/server/apiHelpers";
import { newProgress, viewFor } from "@/lenda/engine";
import { CHAPTERS, mutateProgress } from "@/services/server/lenda/store";

// Começa a lenda; se já começou, devolve o estado atual sem mexer.
export const POST = withApi(async (req) => {
  const user = await requireAdmin(req);
  const { progress } = await mutateProgress(user.uid, (p) => ({
    progress: p ?? newProgress(Date.now(), CHAPTERS),
    result: null,
  }));
  return viewFor(progress, CHAPTERS, Date.now());
});
