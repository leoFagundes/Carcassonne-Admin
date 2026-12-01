import { readJson, withApi } from "@/services/server/apiHelpers";
import { cancelByCode } from "@/services/server/reserveService";

/** O cliente cancela a própria reserva pelo código. */
export const POST = withApi(async (req) => {
  const body = await readJson<{ code?: unknown; reason?: unknown }>(req);
  return { reserve: await cancelByCode(body.code, body.reason) };
});
