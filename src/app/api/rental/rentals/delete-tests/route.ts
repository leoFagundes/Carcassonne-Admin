import { requirePermission, withApi } from "@/services/server/apiHelpers";
import { MAX_RENTALS_PER_DELETE, deleteRentals } from "@/services/server/deletionService";
import { getAdminDb } from "@/services/server/firebaseAdmin";

/**
 * Admin: apaga os aluguéis de teste (de jogos marcados como teste), inclusive
 * os em andamento, liberando as cópias. Pedido com dinheiro em aberto no
 * Mercado Pago (pagamento em andamento ou reembolso pendente) não sai: volta
 * em `skipped` com o motivo, como na exclusão normal.
 */
export const POST = withApi(async (req) => {
  await requirePermission(req, "aluguel.operar");
  const snap = await getAdminDb().collection("rentals").where("isTest", "==", true).select().get();
  const ids = snap.docs.map((doc) => doc.id).slice(0, MAX_RENTALS_PER_DELETE);
  if (ids.length === 0) return { deleted: 0, skipped: [], remaining: 0 };
  const result = await deleteRentals(ids, { force: true });
  return { ...result, remaining: Math.max(0, snap.size - ids.length) };
});
