import { unstable_cache } from "next/cache";
import type { Firestore } from "firebase-admin/firestore";
import { getAdminDb } from "./firebaseAdmin";
import { publicTag } from "@/utils/publicChange";
import { toPlainPayload } from "@/utils/publicPayload";

/** Reserva: o pacote se refaz sozinho depois disso (mudanças feitas por fora do admin). */
const MAX_AGE_S = 600;

type Doc = Record<string, unknown> & { id: string };

async function all(db: Firestore, name: string, orderField?: string): Promise<Doc[]> {
  const ref = db.collection(name);
  const snap = await (orderField ? ref.orderBy(orderField, "asc") : ref).get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/** Tudo o que o cardápio do cliente lê, com as mesmas ordens dos repositórios. */
async function buildMenu() {
  const db = getAdminDb();
  const [typesOrder, popups, items, combos, infos, descriptions] = await Promise.all([
    all(db, "typesOrder", "type.order"),
    all(db, "popups"),
    all(db, "menuItems", "name"),
    all(db, "combos", "name"),
    all(db, "infos", "name"),
    all(db, "descriptions", "type"),
  ]);
  // Pop-ups antigos não têm "schedules" (o repositório completa com [])
  const fixedPopups = popups.map((p) => ({ ...p, schedules: Array.isArray(p.schedules) ? p.schedules : [] }));
  return toPlainPayload({ typesOrder, popups: fixedPopups, items, combos, infos, descriptions });
}

/** Jogos do acervo que o cliente vê (a página já mostrava só os visíveis). */
async function buildAcervo() {
  const games = await all(getAdminDb(), "boardgames", "name");
  return toPlainPayload({ games: games.filter((g) => !!g.isVisible) });
}

export const getPublicMenu = unstable_cache(buildMenu, ["public-menu-v1"], {
  tags: [publicTag("menu")],
  revalidate: MAX_AGE_S,
});

export const getPublicAcervo = unstable_cache(buildAcervo, ["public-acervo-v1"], {
  tags: [publicTag("acervo")],
  revalidate: MAX_AGE_S,
});
