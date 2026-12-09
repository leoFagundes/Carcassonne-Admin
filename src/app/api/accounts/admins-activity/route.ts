import { requirePermission, withApi } from "@/services/server/apiHelpers";
import { getAdminAuth, getAdminDb } from "@/services/server/firebaseAdmin";

export const dynamic = "force-dynamic";

/** Quando cada admin entrou pela última vez (ms). */
export interface AdminActivity {
  /** Último login com senha. */
  lastSignInAt: number | null;
  /** Última renovação da sessão (admin aberto; mais ou menos a cada hora). */
  lastRefreshAt: number | null;
}

const ms = (iso?: string | null) => (iso ? Date.parse(iso) || null : null);

/**
 * Usuários: último acesso de cada administrador. Só o servidor lê esses
 * horários (Firebase Auth); devolve apenas as datas, por uid.
 */
export const GET = withApi(async (req) => {
  await requirePermission(req, "usuarios.ver");
  const admins = await getAdminDb().collection("admins").select().get();
  const uids = admins.docs.map((d) => d.id);
  const auth = getAdminAuth();
  const activity: Record<string, AdminActivity> = {};
  // getUsers aceita até 100 por chamada
  for (let i = 0; i < uids.length; i += 100) {
    const { users } = await auth.getUsers(uids.slice(i, i + 100).map((uid) => ({ uid })));
    for (const u of users) {
      activity[u.uid] = { lastSignInAt: ms(u.metadata.lastSignInTime), lastRefreshAt: ms(u.metadata.lastRefreshTime) };
    }
  }
  return { activity };
});
