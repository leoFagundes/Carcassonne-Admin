import { ApiError, readJson, requireAdmin, withApi } from "@/services/server/apiHelpers";
import { applySeal } from "@/lenda/engine";
import { CHAPTERS, mutateProgress } from "@/services/server/lenda/store";

export const POST = withApi(async (req) => {
  const user = await requireAdmin(req);
  const body = await readJson<{ spot?: unknown }>(req);
  if (typeof body?.spot !== "string") throw new ApiError(400, "invalid_body", "Selo inválido.");
  const spot = body.spot;
  const { result } = await mutateProgress(user.uid, (p) => {
    if (!p) return { error: "wrong_spot" };
    const out = applySeal(p, spot, CHAPTERS);
    return "error" in out ? out : { progress: out.progress, result: { fragment: out.fragment } };
  });
  return result;
});
