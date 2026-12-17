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
  onSnapshot,
  type Unsubscribe,
} from "firebase/firestore";
import { LinkType, LinktreeStats } from "@/types";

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

  /** Acessos à página /linktree: um documento só, linktreeStats/page. */
  static statsDoc = () => doc(db, "linktreeStats", "page");

  // Cliques e acessos quem conta é o servidor (/api/public/linktree, por
  // sendBeacon): o dia sai do relógio do servidor e o envio sobrevive à
  // saída da página. Ver src/utils/linktreeTrack.ts.

  /** Todos os links, ao vivo (cliques novos chegam sozinhos). Devolve o cancelamento. */
  static subscribeAll(
    onData: (links: (LinkType & { id: string })[]) => void,
    onError?: (error: unknown) => void,
  ): Unsubscribe {
    return onSnapshot(
      query(collection(db, this.collectionName), orderBy("name", "asc")),
      (snap) => onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as LinkType) }))),
      (error) => onError?.(error),
    );
  }

  /** Acessos à página, ao vivo; sem nenhum ainda, zerado. Devolve o cancelamento. */
  static subscribePageStats(onData: (stats: LinktreeStats) => void, onError?: (error: unknown) => void): Unsubscribe {
    return onSnapshot(
      this.statsDoc(),
      (snap) => {
        const data = (snap.exists() ? snap.data() : {}) as Partial<LinktreeStats>;
        onData({ views: data.views ?? 0, viewsByDay: data.viewsByDay ?? {} });
      },
      (error) => onError?.(error),
    );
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
