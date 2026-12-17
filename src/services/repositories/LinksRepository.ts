import { db } from "@/services/firebaseConfig";
import {
  collection,
  addDoc,
  getDocs,
  getDoc,
  doc,
  updateDoc,
  deleteDoc,
  query,
  orderBy,
  increment,
  setDoc,
} from "firebase/firestore";
import { LinkType, LinktreeStats } from "@/types";
import { linktreeDay } from "@/utils/linktree";

class LinksRepository {
  static collectionName = "links";

  static async getAll(): Promise<(LinkType & { id: string })[]> {
    try {
      const colRef = collection(db, this.collectionName);
      const snapshot = await getDocs(query(colRef, orderBy("name", "asc")));
      return snapshot.docs.map((doc) => ({
        id: doc.id,
        ...(doc.data() as LinkType),
      }));
    } catch (error) {
      console.error("Erro ao buscar links: ", error);
      return [];
    }
  }

  static async getById(
    id: string,
  ): Promise<(LinkType & { id: string }) | null> {
    try {
      const docRef = doc(db, this.collectionName, id);
      const snapshot = await getDoc(docRef);
      if (snapshot.exists()) {
        return { id: snapshot.id, ...(snapshot.data() as LinkType) };
      }
      return null;
    } catch (error) {
      console.error("Erro ao buscar link por ID: ", error);
      return null;
    }
  }

  static async create(data: LinkType) {
    try {
      await addDoc(collection(db, this.collectionName), data);
      return true;
    } catch (error) {
      console.error("Erro ao criar link: ", error);
      return false;
    }
  }

  static async update(id: string, data: Partial<LinkType>) {
    try {
      const docRef = doc(db, this.collectionName, id);
      await updateDoc(docRef, data);
      return true;
    } catch (error) {
      console.error("Erro ao atualizar link: ", error);
      return false;
    }
  }

  static async updateOrder(updates: { id: string; order: number }[]) {
    // Ex: batch update no Firestore, Supabase, etc.
    await Promise.all(
      updates.map(({ id, order }) =>
        // sua lÃ³gica de update aqui, ex:
        updateDoc(doc(db, "links", id), { order }),
      ),
    );
  }

  /**
   * +1 clique no link (total e o dia de Brasília). Qualquer visitante pode:
   * as regras do banco só deixam somar 1, sem mexer em mais nada.
   */
  static async incrementClicks(id: string) {
    try {
      await updateDoc(doc(db, this.collectionName, id), {
        clicks: increment(1),
        [`clicksByDay.${linktreeDay()}`]: increment(1),
      });
    } catch (error) {
      console.error("Erro ao incrementar cliques: ", error);
    }
  }

  /** Acessos à página /linktree: um documento só, linktreeStats/page. */
  static statsDoc = () => doc(db, "linktreeStats", "page");

  /** +1 acesso à página (total e o dia de Brasília). */
  static async recordPageView() {
    try {
      await setDoc(
        this.statsDoc(),
        { views: increment(1), viewsByDay: { [linktreeDay()]: increment(1) } },
        { merge: true },
      );
    } catch (error) {
      console.error("Erro ao contar o acesso: ", error);
    }
  }

  /** Acessos à página; sem nenhum ainda, zerado. */
  static async getPageStats(): Promise<LinktreeStats> {
    const snap = await getDoc(this.statsDoc());
    const data = (snap.exists() ? snap.data() : {}) as Partial<LinktreeStats>;
    return { views: data.views ?? 0, viewsByDay: data.viewsByDay ?? {} };
  }

  static async delete(id: string) {
    try {
      await deleteDoc(doc(db, this.collectionName, id));
      return true;
    } catch (error) {
      console.error("Erro ao deletar link: ", error);
      return false;
    }
  }
}

export default LinksRepository;
