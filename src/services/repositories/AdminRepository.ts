import { db } from "@/services/firebaseConfig";
import {
  collection,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  deleteField,
  onSnapshot,
  serverTimestamp,
  writeBatch,
} from "firebase/firestore";
import { AdminAccessStatus, AdminRequestType, AdminType } from "@/types";
import { cleanAdminName } from "@/utils/adminName";
import { deleteImageFromFirebase, getPathFromFirebaseUrl } from "./FirebaseImageUtils";

// O ID de cada documento é o UID da conta no Firebase Auth — é isso que as
// regras do Firestore checam em isAdmin().
class AdminRepository {
  static adminsCollection = "admins";
  static requestsCollection = "adminRequests";

  static async getAccessStatus(uid: string): Promise<AdminAccessStatus> {
    const adminSnap = await getDoc(doc(db, this.adminsCollection, uid));
    if (adminSnap.exists()) return "admin";
    const requestSnap = await getDoc(doc(db, this.requestsCollection, uid));
    return requestSnap.exists() ? "pending" : "none";
  }

  // Não engole o erro (como getAccessStatus): quem chama precisa diferenciar
  // "não é admin" de "falhou a leitura", pra não deslogar um admin por erro de rede.
  static async getAdmin(uid: string): Promise<(AdminType & { id: string }) | null> {
    const snap = await getDoc(doc(db, this.adminsCollection, uid));
    return snap.exists() ? { id: snap.id, ...(snap.data() as AdminType) } : null;
  }

  static subscribeToAdmins(
    callback: (admins: (AdminType & { id: string })[]) => void
  ): () => void {
    return onSnapshot(
      collection(db, this.adminsCollection),
      (snapshot) => {
        callback(
          snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as AdminType) }))
        );
      },
      (error) => {
        console.error("Erro ao ouvir administradores:", error);
        callback([]);
      }
    );
  }

  static subscribeToRequests(
    callback: (requests: (AdminRequestType & { id: string })[]) => void
  ): () => void {
    return onSnapshot(
      collection(db, this.requestsCollection),
      (snapshot) => {
        callback(
          snapshot.docs.map((d) => ({ id: d.id, ...(d.data() as AdminRequestType) }))
        );
      },
      (error) => {
        console.error("Erro ao ouvir pedidos de acesso:", error);
        callback([]);
      }
    );
  }

  // Chamado no /signup logo após criar a conta (a pessoa já está logada nela).
  static async requestAccess(uid: string, email: string): Promise<boolean> {
    try {
      await setDoc(doc(db, this.requestsCollection, uid), {
        email,
        createdAt: serverTimestamp(),
      });
      return true;
    } catch (error) {
      console.error("Erro ao criar pedido de acesso: ", error);
      return false;
    }
  }

  // Cria o admin e apaga o pedido na mesma operação (já com o perfil, se escolhido).
  static async approve(uid: string, email: string, profileId: string | null = null): Promise<boolean> {
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, this.adminsCollection, uid), {
        role: "admin",
        email,
        createdAt: serverTimestamp(),
        ...(profileId ? { profileId } : {}),
      });
      batch.delete(doc(db, this.requestsCollection, uid));
      await batch.commit();
      return true;
    } catch (error) {
      console.error("Erro ao aprovar pedido de acesso: ", error);
      return false;
    }
  }

  /**
   * Usuários → Todas as contas: transforma uma conta que já existe (ex.: cliente
   * do aluguel) em administrador. Se ela tinha pedido acesso, o pedido sai junto.
   */
  static async promote(uid: string, email: string, profileId: string | null): Promise<boolean> {
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, this.adminsCollection, uid), {
        role: "admin",
        email,
        createdAt: serverTimestamp(),
        ...(profileId ? { profileId } : {}),
      });
      batch.delete(doc(db, this.requestsCollection, uid));
      await batch.commit();
      return true;
    } catch (error) {
      console.error("Erro ao transformar a conta em administrador: ", error);
      return false;
    }
  }

  static async reject(uid: string): Promise<boolean> {
    try {
      await deleteDoc(doc(db, this.requestsCollection, uid));
      return true;
    } catch (error) {
      console.error("Erro ao recusar pedido de acesso: ", error);
      return false;
    }
  }

  static async revoke(uid: string): Promise<boolean> {
    try {
      await deleteDoc(doc(db, this.adminsCollection, uid));
      return true;
    } catch (error) {
      console.error("Erro ao remover administrador: ", error);
      return false;
    }
  }

  /** Troca o perfil de permissão (null = acesso total). Nunca o próprio (garantido no banco). */
  static async setProfile(uid: string, profileId: string | null, byUid: string): Promise<boolean> {
    try {
      await updateDoc(doc(db, this.adminsCollection, uid), {
        profileId: profileId ?? deleteField(),
        profileUpdatedAt: serverTimestamp(),
        profileUpdatedBy: byUid,
      });
      return true;
    } catch (error) {
      console.error("Erro ao trocar o perfil do administrador: ", error);
      return false;
    }
  }

  /**
   * Troca o nome (vazio apaga). Só a própria pessoa ou um master (garantido no
   * banco). Lança o erro para quem chama mostrar a mensagem.
   */
  static async setName(uid: string, name: string): Promise<void> {
    const clean = cleanAdminName(name);
    await updateDoc(doc(db, this.adminsCollection, uid), { name: clean || deleteField() });
  }

  /**
   * Troca a foto da própria conta (null tira). Se a anterior foi enviada só
   * para esta conta (não é do mural), o arquivo antigo é apagado depois.
   */
  static async setPhoto(
    uid: string,
    photo: { url: string; source: "upload" | "mural" } | null,
    previous: { url?: string; source?: "upload" | "mural" },
  ): Promise<void> {
    await updateDoc(
      doc(db, this.adminsCollection, uid),
      photo ? { photoUrl: photo.url, photoSource: photo.source } : { photoUrl: deleteField(), photoSource: deleteField() },
    );
    if (previous.source === "upload" && previous.url && previous.url !== photo?.url) {
      // Falhar aqui só deixa um arquivo sobrando: a foto nova já está salva
      deleteImageFromFirebase(getPathFromFirebaseUrl(previous.url)).catch(() => {});
    }
  }

  /** Favoritos do Lançar da própria conta (lista vazia apaga). Lança o erro para quem chama avisar. */
  static async setLaunchFavorites(uid: string, keys: string[]): Promise<void> {
    await updateDoc(doc(db, this.adminsCollection, uid), { launchFavorites: keys.length ? keys : deleteField() });
  }

  /** Lançar: mostrar as comandas recentes da própria conta (Meus favoritos). */
  static async setLaunchRecents(uid: string, on: boolean): Promise<void> {
    await updateDoc(doc(db, this.adminsCollection, uid), { launchRecents: on ? true : deleteField() });
  }

  /** O próprio documento de admin, ao vivo (perfil trocado vale na hora). */
  static subscribeToAdmin(uid: string, onData: (admin: (AdminType & { id: string }) | null) => void, onError: (e: unknown) => void): () => void {
    return onSnapshot(
      doc(db, this.adminsCollection, uid),
      (snap) => onData(snap.exists() ? { id: snap.id, ...(snap.data() as AdminType) } : null),
      onError,
    );
  }

  static async update(uid: string, data: Partial<Omit<AdminType, "id">>): Promise<boolean> {
    try {
      await updateDoc(doc(db, this.adminsCollection, uid), data);
      return true;
    } catch (error) {
      console.error("Erro ao atualizar administrador: ", error);
      return false;
    }
  }
}

export default AdminRepository;
