import { db } from "@/services/firebaseConfig";
import { notifyPublicChange } from "@/services/publicData";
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
} from "firebase/firestore";
import { InfoType } from "@/types";

class InfoRepository {
  static collectionName = "infos";

  static async getAll(): Promise<(InfoType & { id: string })[]> {
    try {
      const colRef = collection(db, this.collectionName);
      const snapshot = await getDocs(query(colRef, orderBy("name", "asc")));
      return snapshot.docs.map((doc) => ({
        id: doc.id,
        ...(doc.data() as InfoType),
      }));
    } catch (error) {
      console.error("Erro ao buscar informaÃ§Ãµes: ", error);
      return [];
    }
  }

  static async getById(
    id: string
  ): Promise<(InfoType & { id: string }) | null> {
    try {
      const docRef = doc(db, this.collectionName, id);
      const snapshot = await getDoc(docRef);
      if (snapshot.exists()) {
        return { id: snapshot.id, ...(snapshot.data() as InfoType) };
      }
      return null;
    } catch (error) {
      console.error("Erro ao buscar informaÃ§Ã£o por ID: ", error);
      return null;
    }
  }

  static async create(data: InfoType) {
    try {
      const docRef = await addDoc(collection(db, this.collectionName), data);
      notifyPublicChange("menu");
      return true;
    } catch (error) {
      console.error("Erro ao criar informaÃ§Ã£o: ", error);
      return false;
    }
  }

  static async update(id: string, data: Partial<InfoType>) {
    try {
      const docRef = doc(db, this.collectionName, id);
      await updateDoc(docRef, data);
      notifyPublicChange("menu");
      return true;
    } catch (error) {
      console.error("Erro ao atualizar informaÃ§Ã£o: ", error);
      return false;
    }
  }

  static async delete(id: string) {
    try {
      await deleteDoc(doc(db, this.collectionName, id));
      notifyPublicChange("menu");
      return true;
    } catch (error) {
      console.error("Erro ao deletar informaÃ§Ã£o: ", error);
      return false;
    }
  }
}

export default InfoRepository;
