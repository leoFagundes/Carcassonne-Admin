import { readJson, withApi } from "@/services/server/apiHelpers";
import { createReserve } from "@/services/server/reserveService";

/** O cliente faz a reserva pelo site (sem login); o servidor grava. */
export const POST = withApi(async (req) => createReserve(await readJson<unknown>(req)));
