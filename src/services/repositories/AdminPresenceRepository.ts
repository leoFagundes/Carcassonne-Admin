import { collection, doc, onSnapshot, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "@/services/firebaseConfig";
import { sanitizePresence, type PresenceDoc } from "@/utils/presence";

const COLLECTION = "adminPresence";

/** Sinal de vida de cada admin (um documento por conta; o id é o uid). */
class AdminPresenceRepository {
  /** Grava o sinal do próprio admin (as regras só deixam gravar o seu). */
  static beat(uid: string, idleMs: number, offline = false): Promise<void> {
    return setDoc(doc(db, COLLECTION, uid), {
      seenAt: serverTimestamp(),
      // Teto de 30 dias (o mesmo das regras)
      idleMs: Math.min(Math.max(0, Math.round(idleMs)), 2_592_000_000),
      offline,
    });
  }

  /** Sinais de todos os admins, por uid (Usuários). */
  static subscribe(onData: (presence: Record<string, PresenceDoc>) => void, onError?: (e: Error) => void): () => void {
    return onSnapshot(
      collection(db, COLLECTION),
      (snap) => {
        const out: Record<string, PresenceDoc> = {};
        for (const d of snap.docs) out[d.id] = sanitizePresence(d.data({ serverTimestamps: "estimate" }));
        onData(out);
      },
      onError,
    );
  }
}

export default AdminPresenceRepository;
