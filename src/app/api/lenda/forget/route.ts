import { requireAdmin, withApi } from "@/services/server/apiHelpers";
import { forgetSeal, viewFor } from "@/lenda/engine";
import { CHAPTERS, mutateProgress } from "@/services/server/lenda/store";

// Esquece o selo do capítulo atual: quem quiser, procura de novo
export const POST = withApi(async (req) => {
  const user = await requireAdmin(req);
  const { progress } = await mutateProgress(user.uid, (p) => {
    if (!p) return { error: "no_seal" };
    const out = forgetSeal(p, CHAPTERS);
    return "error" in out ? out : { progress: out.progress, result: null };
  });
  return viewFor(progress, CHAPTERS, Date.now());
});
