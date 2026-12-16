import { ApiError, isDocId, readJson, requirePermission, withApi } from "@/services/server/apiHelpers";
import { returnRental } from "@/services/server/rentalService";
import { parseReturnBody } from "@/rental/returnBody";
import { todaySP } from "@/rental/dates";

export const POST = withApi(async (req, ctx) => {
  const admin = await requirePermission(req, "aluguel.operar");
  const { id } = await ctx.params;
  const body = parseReturnBody(await readJson<unknown>(req), todaySP());
  if (!isDocId(id) || !body) {
    throw new ApiError(400, "invalid_body", "Corpo da requisição inválido.");
  }
  return returnRental(id, admin.uid, body);
});
