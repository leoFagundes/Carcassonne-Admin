import { ApiError, isDocId, readJson, requirePermission, withApi } from "@/services/server/apiHelpers";
import { setLateWaived } from "@/services/server/rentalService";

/** Retira (ou volta a contar) o atraso de um aluguel devolvido depois do prazo. */
export const POST = withApi(async (req, ctx) => {
  const user = await requirePermission(req, "aluguel.clientes");
  const { id } = await ctx.params;
  const body = (await readJson<unknown>(req)) as { waived?: unknown } | null;
  if (!isDocId(id) || typeof body?.waived !== "boolean") {
    throw new ApiError(400, "invalid_body", "Corpo da requisição inválido.");
  }
  await setLateWaived(id, user.uid, body.waived);
});
