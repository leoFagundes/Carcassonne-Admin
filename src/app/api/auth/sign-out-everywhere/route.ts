import { ApiError, requireUser, withApi } from "@/services/server/apiHelpers";
import { getAdminAuth, getAdminDb } from "@/services/server/firebaseAdmin";

/**
 * Minha conta → "Sair de todos os aparelhos": o login deixa de renovar em
 * qualquer aparelho (inclusive este) e o admin aberto cai na hora, porque
 * cada aparelho vê a marca nova no próprio cadastro.
 */
export const POST = withApi(async (req) => {
  const user = await requireUser(req);
  const ref = getAdminDb().collection("admins").doc(user.uid);
  if (!(await ref.get()).exists) {
    throw new ApiError(403, "forbidden", "Acesso restrito a administradores.");
  }
  await getAdminAuth().revokeRefreshTokens(user.uid);
  const revokedAt = Date.now();
  await ref.update({ sessionsRevokedAt: revokedAt });
  return { revokedAt };
});
