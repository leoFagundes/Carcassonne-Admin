import { withApi } from "@/services/server/apiHelpers";
import { newReserveCode } from "@/services/server/reserveService";

/** Código novo para a reserva (conferido contra os que já existem). */
export const POST = withApi(async () => ({ code: await newReserveCode() }));
