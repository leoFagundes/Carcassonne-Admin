import { readJson, withApi } from "@/services/server/apiHelpers";
import { reserveByCode, reserveToEdit } from "@/services/server/reserveService";

/**
 * A reserva de um código (só os campos seguros), ou null. Com `edit`, traz o que
 * dá para alterar. POST para o código não ir parar em logs de URL.
 */
export const POST = withApi(async (req) => {
  const body = await readJson<{ code?: unknown; edit?: unknown }>(req);
  return { reserve: await (body.edit === true ? reserveToEdit : reserveByCode)(body.code) };
});
