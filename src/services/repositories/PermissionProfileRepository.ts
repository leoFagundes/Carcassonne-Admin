import { db } from "@/services/firebaseConfig";
import { addDoc, collection, deleteDoc, doc, onSnapshot, setDoc } from "firebase/firestore";
import { normalizePermissions, sanitizeProfile, type PermissionProfile } from "@/permissions/catalog";

const PROFILES = collection(db, "permissionProfiles");

type ProfileInput = Pick<PermissionProfile, "name" | "description" | "color" | "permissions">;

const forStorage = (p: ProfileInput) => ({
  name: p.name.trim().slice(0, 40),
  description: p.description.trim().slice(0, 200),
  color: p.color,
  permissions: normalizePermissions(p.permissions),
  updatedAt: Date.now(),
});

/** Perfis de permissão (/permissionProfiles/{id}). Só quem tem "Perfis de permissão" grava. */
class PermissionProfileRepository {
  static subscribeAll(onData: (list: PermissionProfile[]) => void, onError?: (e: unknown) => void): () => void {
    return onSnapshot(
      PROFILES,
      (snap) =>
        onData(
          snap.docs
            .map((d) => sanitizeProfile(d.id, d.data()))
            .filter((p): p is PermissionProfile => !!p)
            .sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
        ),
      (error) => {
        console.error("Erro ao ouvir os perfis de permissão:", error);
        onError?.(error);
      },
    );
  }

  /** Um perfil, ao vivo (o do próprio admin: mudanças valem na hora). */
  static subscribe(id: string, onData: (p: PermissionProfile | null) => void, onError: (e: unknown) => void): () => void {
    return onSnapshot(
      doc(PROFILES, id),
      (snap) => onData(snap.exists() ? sanitizeProfile(snap.id, snap.data()) : null),
      onError,
    );
  }

  static async create(p: ProfileInput): Promise<string> {
    const ref = await addDoc(PROFILES, { ...forStorage(p), createdAt: Date.now() });
    return ref.id;
  }

  static update(id: string, p: ProfileInput) {
    return setDoc(doc(PROFILES, id), forStorage(p), { merge: true });
  }

  static remove(id: string) {
    return deleteDoc(doc(PROFILES, id));
  }
}

export default PermissionProfileRepository;
