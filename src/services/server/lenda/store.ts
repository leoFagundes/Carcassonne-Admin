import "server-only";
import { ApiError } from "@/services/server/apiHelpers";
import { getAdminDb } from "@/services/server/firebaseAdmin";
import {
  ACHIEVEMENT_ID,
  LENDA_SEASON,
  cleanWallName,
  hasAchievement,
  WALL_NAME_MAX,
  sanitizeProgress,
  wallNameFor,
  type LendaProgress,
} from "@/lenda/core";
import { checkEngrave, renamedStone } from "@/lenda/engine";
import { CHAPTERS } from "./content";

export { CHAPTERS };

const progressRef = (uid: string) => getAdminDb().collection("lendaProgress").doc(uid);

const MESSAGES: Record<string, [number, string]> = {
  wrong_spot: [409, "Este selo não guarda nada agora."],
  bad_chapter: [409, "Não dá para recomeçar deste capítulo."],
  not_ready: [409, "Ainda não é hora de gravar na muralha."],
  already: [409, "A muralha já tem esta gravação."],
  unknown_admin: [409, "Há administrador inexistente na lista."],
  empty: [409, "Escolha ao menos um administrador ou escreva um nome."],
  done: [409, "Todos os capítulos já foram resolvidos."],
  cooldown: [429, "Aguarde um instante."],
};

export function lendaError(code: string): ApiError {
  const [status, message] = MESSAGES[code] ?? [409, "Não foi possível continuar."];
  return new ApiError(status, code, message);
}

export async function readProgress(uid: string): Promise<LendaProgress | null> {
  const snap = await progressRef(uid).get();
  return snap.exists ? sanitizeProgress(snap.data()) : null;
}

/**
 * Lê, aplica a regra e grava na mesma transação: duas abas nunca avançam
 * o mesmo capítulo duas vezes. Em erro da regra, nada é gravado.
 */
export async function mutateProgress<T>(
  uid: string,
  fn: (p: LendaProgress | null) => { progress: LendaProgress; result: T } | { error: string },
): Promise<{ progress: LendaProgress; result: T }> {
  const ref = progressRef(uid);
  return getAdminDb().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const current = snap.exists ? sanitizeProgress(snap.data()) : null;
    const out = fn(current);
    if ("error" in out) throw lendaError(out.error);
    tx.set(ref, out.progress);
    return out;
  });
}

export async function engrave(
  uid: string,
  adminIdsRaw: string[],
  freeNameRaw: unknown,
  now: number,
): Promise<{ stoneId: string }> {
  const db = getAdminDb();
  const freeName = cleanWallName(freeNameRaw);
  const adminIds = [...new Set(adminIdsRaw)];

  return db.runTransaction(async (tx) => {
    const pRef = progressRef(uid);
    const pSnap = await tx.get(pRef);
    const progress = pSnap.exists ? sanitizeProgress(pSnap.data()) : null;
    const adminsSnap = await tx.get(db.collection("admins"));
    const known = adminsSnap.docs.map((d) => d.id);

    const check = checkEngrave(progress, adminIds, known, freeName);
    if ("error" in check) throw lendaError(check.error);

    const targets = adminIds.length > 0 ? adminIds : [uid];
    // Só o nome do cadastro vai para a muralha (pública): nunca e-mail nem id
    const names = adminIds.map((id) => {
      const data = adminsSnap.docs.find((d) => d.id === id)?.data() as { name?: unknown } | undefined;
      return typeof data?.name === "string" ? data.name.trim() : "";
    });
    if (freeName === null && names.some((n) => !n)) {
      throw new ApiError(409, "unnamed_admin", "Há administrador sem nome. Escreva um nome ou defina o nome em Minha conta.");
    }

    // Nomes juntos ("A & B") também têm de caber na pedra: acima do limite, a muralha não mostraria
    const name = wallNameFor(freeName, names);
    if ([...name].length > WALL_NAME_MAX) {
      throw new ApiError(409, "name_too_long", "Os nomes não cabem numa pedra. Escreva um nome mais curto.");
    }

    const stoneRef = db.collection("lendaMuralha").doc();
    tx.set(stoneRef, {
      season: LENDA_SEASON,
      name,
      // nome escrito à mão não acompanha troca de nome no cadastro
      custom: freeName !== null,
      adminIds,
      solvedBy: uid,
      solvedAt: now,
    });
    tx.set(pRef, { ...progress, finishedAt: now });

    for (const id of targets) {
      const doc = adminsSnap.docs.find((d) => d.id === id);
      const list = (doc?.data() as { achievements?: unknown } | undefined)?.achievements;
      if (hasAchievement(list)) continue;
      const prev = Array.isArray(list) ? list : [];
      tx.update(db.collection("admins").doc(id), { achievements: [...prev, { id: ACHIEVEMENT_ID, at: now }] });
    }
    return { stoneId: stoneRef.id };
  });
}

/** Depois que um admin muda de nome: as pedras com o nome dele acompanham. */
export async function syncWallNames(uid: string, previousName: string | null): Promise<number> {
  const db = getAdminDb();
  return db.runTransaction(async (tx) => {
    const stones = await tx.get(db.collection("lendaMuralha").where("adminIds", "array-contains", uid));
    if (stones.empty) return 0;
    const admins = await tx.get(db.collection("admins"));
    const names: Record<string, string | undefined> = {};
    for (const d of admins.docs) {
      const n = (d.data() as { name?: unknown }).name;
      names[d.id] = typeof n === "string" ? n : undefined;
    }
    let changed = 0;
    for (const d of stones.docs) {
      const data = d.data() as { name?: unknown; adminIds?: unknown; custom?: unknown };
      const stone = {
        name: typeof data.name === "string" ? data.name : "",
        adminIds: Array.isArray(data.adminIds) ? data.adminIds.filter((a): a is string => typeof a === "string") : [],
        custom: typeof data.custom === "boolean" ? data.custom : undefined,
      };
      const next = renamedStone(stone, uid, previousName, names);
      if (next === null) continue;
      tx.update(d.ref, { name: next, custom: false });
      changed++;
    }
    return changed;
  });
}

export async function removeStone(id: string): Promise<void> {
  await getAdminDb().collection("lendaMuralha").doc(id).delete();
}
