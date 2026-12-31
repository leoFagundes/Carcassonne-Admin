import { readJson, withApi } from "@/services/server/apiHelpers";
import { updateByCode } from "@/services/server/reserveService";

/** Consultar / Editar: o cliente altera a reserva pelo código (se a opção estiver ligada em Configurações → Reservas). */
export const POST = withApi(async (req) => {
  const body = await readJson<{ code?: unknown; people?: unknown; time?: unknown; name?: unknown; observation?: unknown }>(req);
  const { code, people, time, name, observation } = body;
  return { reserve: await updateByCode(code, { people, time, name, observation }) };
});
