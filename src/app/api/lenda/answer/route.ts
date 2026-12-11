import { ApiError, readJson, requireAdmin, withApi } from "@/services/server/apiHelpers";
import { applyAnswer, viewFor } from "@/lenda/engine";
import { CHAPTERS, mutateProgress } from "@/services/server/lenda/store";

export const POST = withApi(async (req) => {
  const user = await requireAdmin(req);
  const body = await readJson<{ answer?: unknown }>(req);
  if (typeof body?.answer !== "string" || body.answer.length > 200) {
    throw new ApiError(400, "invalid_body", "Resposta inválida.");
  }
  const answer = body.answer;
  const now = Date.now();
  const { progress, result } = await mutateProgress(user.uid, (p) => {
    if (!p) return { error: "not_ready" };
    const out = applyAnswer(p, answer, now, CHAPTERS);
    return "error" in out ? out : { progress: out.progress, result: out.correct };
  });
  return { correct: result, state: viewFor(progress, CHAPTERS, Date.now()) };
});
