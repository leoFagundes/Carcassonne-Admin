import { readJson, withApi } from "@/services/server/apiHelpers";
import { reserveByCode } from "@/services/server/reserveService";

/** A reserva de um código (só os campos seguros), ou null. POST para o código não ir parar em logs de URL. */
export const POST = withApi(async (req) => {
  const body = await readJson<{ code?: unknown }>(req);
  return { reserve: await reserveByCode(body.code) };
});
