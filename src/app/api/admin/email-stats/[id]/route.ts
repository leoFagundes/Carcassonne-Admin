import { ApiError, requirePermission, withApi } from "@/services/server/apiHelpers";
import { loadEmailDetail } from "@/services/server/resendStats";

/** Admin: tudo o que o Resend guarda de um e-mail, com o HTML para a prévia. */
export const GET = withApi(async (req, ctx) => {
  await requirePermission(req, "config.estatisticas");
  const { id } = await ctx.params;
  if (typeof id !== "string" || !/^[A-Za-z0-9-]{8,64}$/.test(id)) {
    throw new ApiError(400, "invalid_body", "E-mail inválido.");
  }
  let detail;
  try {
    detail = await loadEmailDetail(id);
  } catch (error) {
    console.error(`Erro ao ler o e-mail ${id} no Resend:`, error);
    throw new ApiError(502, "provider_error", "Não foi possível ler este e-mail no Resend agora. Tente de novo.");
  }
  if (!detail) throw new ApiError(404, "not_found", "O Resend não guarda mais este e-mail (passou do prazo de 30 dias).");
  return detail;
});
