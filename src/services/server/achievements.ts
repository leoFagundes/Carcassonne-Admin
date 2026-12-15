import "server-only";
import { ApiError } from "@/services/server/apiHelpers";
import { getAdminDb } from "@/services/server/firebaseAdmin";
import { withAchievement, type AchievementId } from "@/achievements/catalog";

/** Dá a conquista ao admin (uma vez só). granted: false se ele já tinha. */
export async function grantAchievement(uid: string, id: AchievementId, now: number): Promise<{ granted: boolean }> {
  const db = getAdminDb();
  const ref = db.collection("admins").doc(uid);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new ApiError(404, "not_found", "Administrador não encontrado.");
    const next = withAchievement((snap.data() as { achievements?: unknown }).achievements, id, now);
    if (!next) return { granted: false };
    tx.update(ref, { achievements: next });
    return { granted: true };
  });
}
