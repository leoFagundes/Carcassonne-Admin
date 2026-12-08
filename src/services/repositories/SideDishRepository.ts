import { collection, doc, getDocs, onSnapshot, writeBatch } from "firebase/firestore";
import { db } from "@/services/firebaseConfig";
import { cleanSideName, removeSideFromList, renameSideInList, sanitizeSideDish, SIDE_DISHES_COLLECTION, sortSides, type SideDish } from "@/utils/sideDishes";

// Acompanhamentos (src/utils/sideDishes.ts). Leitura pública (o cardápio do
// cliente esconde o que está em falta). Disponibilidade: quem edita o cardápio
// ou o cardápio de vendas; criar, renomear e excluir: só quem edita o cardápio.
// Renomear e excluir também mudam o campo sideDish dos itens que usam.

const MENU_ITEMS = "menuItems";
const BATCH_LIMIT = 450;

/** Cadastro ao vivo, já na ordem. */
export function subscribeSideDishes(onData: (list: SideDish[]) => void, onError: (e: Error) => void): () => void {
  return onSnapshot(
    collection(db, SIDE_DISHES_COLLECTION),
    (snap) => onData(sortSides(snap.docs.map((d) => sanitizeSideDish(d.id, d.data())).filter((s) => s.name))),
    onError,
  );
}

/** Cadastra nomes novos no fim da lista. */
export async function createSideDishes(names: string[], startOrder: number): Promise<void> {
  const clean = names.map(cleanSideName).filter(Boolean);
  for (let i = 0; i < clean.length; i += BATCH_LIMIT) {
    const batch = writeBatch(db);
    clean.slice(i, i + BATCH_LIMIT).forEach((name, j) => batch.set(doc(collection(db, SIDE_DISHES_COLLECTION)), { name, available: true, order: startOrder + i + j }));
    await batch.commit();
  }
}

export async function setSideDishAvailable(id: string, available: boolean): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, SIDE_DISHES_COLLECTION, id), { available });
  await batch.commit();
}

/** Troca a ordem de dois acompanhamentos (setas ↑ ↓). */
export async function swapSideDishOrder(a: SideDish, b: SideDish): Promise<void> {
  const batch = writeBatch(db);
  const [oa, ob] = a.order === b.order ? [b.order + 1, a.order] : [b.order, a.order];
  batch.update(doc(db, SIDE_DISHES_COLLECTION, a.id), { order: oa });
  batch.update(doc(db, SIDE_DISHES_COLLECTION, b.id), { order: ob });
  await batch.commit();
}

/** Muda os itens que usam o acompanhamento (renomear ou excluir) junto com o cadastro. Devolve quantos itens mudaram. */
async function rewriteItems(change: (list: string[]) => string[] | null, extra: (batch: ReturnType<typeof writeBatch>) => void): Promise<number> {
  const snap = await getDocs(collection(db, MENU_ITEMS));
  const updates = snap.docs.flatMap((d) => {
    const list = d.data().sideDish;
    const next = Array.isArray(list) ? change(list.filter((s): s is string => typeof s === "string")) : null;
    return next ? [{ ref: d.ref, next }] : [];
  });
  let batch = writeBatch(db);
  let count = 0;
  extra(batch);
  for (const u of updates) {
    batch.update(u.ref, { sideDish: u.next });
    if (++count % BATCH_LIMIT === 0) {
      await batch.commit();
      batch = writeBatch(db);
    }
  }
  await batch.commit();
  return updates.length;
}

export function renameSideDish(side: SideDish, newName: string): Promise<number> {
  const name = cleanSideName(newName);
  return rewriteItems(
    (list) => renameSideInList(list, side.name, name),
    (batch) => batch.update(doc(db, SIDE_DISHES_COLLECTION, side.id), { name }),
  );
}

export function deleteSideDish(side: SideDish): Promise<number> {
  return rewriteItems(
    (list) => removeSideFromList(list, side.name),
    (batch) => batch.delete(doc(db, SIDE_DISHES_COLLECTION, side.id)),
  );
}
