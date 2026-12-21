/**
 * Atalhos de teclado do pub (Pedidos e Lançar), guardados no site: trocou num
 * computador, muda em todos. Só ficam os trocados; o resto é o padrão.
 * Ao lado, as configurações salvas com nome (para voltar a elas depois).
 */
import { deleteField, doc, onSnapshot, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "@/services/firebaseConfig";
import { PEDIDOS_CONFIG_COLLECTION } from "@/pedidos/config";
import {
  PRESET_NAME_MAX,
  sanitizeBindings,
  sanitizePresets,
  sanitizeShortcutsDoc,
  SHORTCUT_PRESETS_DOC,
  SHORTCUTS_DOC,
  type Bindings,
  type ShortcutPreset,
  type ShortcutsDoc,
} from "@/pedidos/shortcuts";

const ref = () => doc(db, PEDIDOS_CONFIG_COLLECTION, SHORTCUTS_DOC);
const presetsRef = () => doc(db, PEDIDOS_CONFIG_COLLECTION, SHORTCUT_PRESETS_DOC);

export function subscribeShortcuts(onData: (doc: ShortcutsDoc) => void, onError: (e: Error) => void) {
  return onSnapshot(ref(), (snap) => onData(sanitizeShortcutsDoc(snap.exists() ? snap.data() : undefined)), onError);
}

export async function saveShortcuts(bindings: Partial<Bindings>, by: string) {
  await setDoc(ref(), { bindings: sanitizeBindings(bindings), by: by.trim().slice(0, 60), updatedAt: serverTimestamp() });
}

export function subscribeShortcutPresets(onData: (presets: ShortcutPreset[]) => void, onError: (e: Error) => void) {
  return onSnapshot(presetsRef(), (snap) => onData(sanitizePresets(snap.exists() ? snap.data() : undefined)), onError);
}

/** Nova id para uma configuração salva (só letras e números: vira caminho de campo). */
export const newPresetId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

/**
 * Salva (ou salva por cima, com a mesma id) uma configuração. Troca só esta
 * salva inteira (mergeFields): as outras ficam como estão.
 */
export async function savePreset(id: string, name: string, bindings: Partial<Bindings>, by: string) {
  await setDoc(
    presetsRef(),
    {
      presets: { [id]: { name: name.trim().slice(0, PRESET_NAME_MAX), bindings: sanitizeBindings(bindings), by: by.trim().slice(0, 60), savedAt: serverTimestamp() } },
      updatedAt: serverTimestamp(),
    },
    { mergeFields: [`presets.${id}`, "updatedAt"] },
  );
}

export async function deletePreset(id: string) {
  await setDoc(presetsRef(), { presets: { [id]: deleteField() }, updatedAt: serverTimestamp() }, { mergeFields: [`presets.${id}`, "updatedAt"] });
}
