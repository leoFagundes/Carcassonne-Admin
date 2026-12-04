import { requirePermission, withApi } from "@/services/server/apiHelpers";
import { recountTimesRented } from "@/services/server/rentalService";

/** Admin: refaz a contagem de "mais pedidos" a partir dos aluguéis devolvidos. */
export const POST = withApi(async (req) => {
  await requirePermission(req, "aluguel.regras");
  return recountTimesRented();
});
