import { readJson, requirePermission, withApi } from "@/services/server/apiHelpers";
import { notifyAdminCancel } from "@/services/server/reserveService";

/** Admin: avisa o cliente por e-mail da reserva que acabou de cancelar. */
export const POST = withApi(async (req) => {
  await requirePermission(req, "reservas.cancelar");
  const body = ((await readJson<unknown>(req)) ?? {}) as { id?: unknown };
  return notifyAdminCancel(body.id);
});
