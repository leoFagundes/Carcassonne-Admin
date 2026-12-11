import { ApiError, readJson, requireAdmin, withApi } from "@/services/server/apiHelpers";
import { forgetSeal, viewFor } from "@/lenda/engine";
import { CHAPTERS, mutateProgress } from "@/services/server/lenda/store";

// Esquece o selo de um capítulo já aberto: quem quiser, procura de novo
export const POST = withApi(async (req) => {
  const user = await requireAdmin(req);
  const body = await readJson<{ n?: unknown }>(req);
  const n = body?.n;
  if (typeof n !== "number" || !Number.isInteger(n)) throw new ApiError(400, "invalid_body", "Capítulo inválido.");
  const { progress } = await mutateProgress(user.uid, (p) => {
    if (!p) return { error: "no_seal" };
    const out = forgetSeal(p, n, CHAPTERS);
    return "error" in out ? out : { progress: out.progress, result: null };
  });
  return viewFor(progress, CHAPTERS, Date.now());
});
