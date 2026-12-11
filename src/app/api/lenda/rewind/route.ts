import { ApiError, readJson, requireAdmin, withApi } from "@/services/server/apiHelpers";
import { rewindTo, viewFor } from "@/lenda/engine";
import { CHAPTERS, mutateProgress } from "@/services/server/lenda/store";

// Recomeça a lenda a partir de um capítulo já alcançado
export const POST = withApi(async (req) => {
  const user = await requireAdmin(req);
  const body = await readJson<{ n?: unknown }>(req);
  const n = body?.n;
  if (typeof n !== "number" || !Number.isInteger(n)) throw new ApiError(400, "invalid_body", "Capítulo inválido.");
  const now = Date.now();
  const { progress } = await mutateProgress(user.uid, (p) => {
    if (!p) return { error: "bad_chapter" };
    const out = rewindTo(p, n, now, CHAPTERS);
    return "error" in out ? out : { progress: out.progress, result: null };
  });
  return viewFor(progress, CHAPTERS, now);
});
