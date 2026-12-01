import { readJson, withApi } from "@/services/server/apiHelpers";
import { reservesByIds } from "@/services/server/reserveService";

/** As reservas guardadas neste aparelho (pelos ids), de hoje em diante. */
export const POST = withApi(async (req) => {
  const body = await readJson<{ ids?: unknown }>(req);
  return { reserves: await reservesByIds(body.ids) };
});
