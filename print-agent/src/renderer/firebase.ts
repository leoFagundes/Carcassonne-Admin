// Firebase na tela do programa. O login fica guardado no computador
// (IndexedDB), então o programa entra sozinho ao abrir com o Windows.
import { initializeApp } from "firebase/app";
import { indexedDBLocalPersistence, initializeAuth } from "firebase/auth";
import { initializeFirestore, persistentLocalCache } from "firebase/firestore";

export const app = initializeApp(__FIREBASE_CONFIG__);
export const auth = initializeAuth(app, { persistence: indexedDBLocalPersistence });
// Cache no disco: o "impresso" gravado sem internet não se perde se o programa fechar
export const db = initializeFirestore(app, { localCache: persistentLocalCache() });
