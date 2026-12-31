import { readJson, withApi } from "@/services/server/apiHelpers";
import { reservesByContact } from "@/services/server/reserveService";

/** Consultar / Editar: as próximas reservas com esse e-mail e esse telefone (só para ver). */
export const POST = withApi(async (req) => {
  const body = await readJson<{ email?: unknown; phone?: unknown }>(req);
  return { reserves: await reservesByContact(body.email, body.phone) };
});
