import { readJson, withApi } from "@/services/server/apiHelpers";
import { updateByContact } from "@/services/server/reserveService";

/** "Consultar minha reserva": o cliente altera a reserva (se a opção estiver ligada em Configurações → Reservas). */
export const POST = withApi(async (req) => {
  const body = await readJson<{
    email?: unknown;
    phone?: unknown;
    ref?: unknown;
    people?: unknown;
    time?: unknown;
    name?: unknown;
    observation?: unknown;
  }>(req);
  const { email, phone, ref, people, time, name, observation } = body;
  return { reserve: await updateByContact(email, phone, ref, { people, time, name, observation }) };
});
