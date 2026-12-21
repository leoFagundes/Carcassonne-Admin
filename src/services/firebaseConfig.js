import { initializeApp } from "firebase/app";
import {
  getAuth,
  initializeAuth,
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  indexedDBLocalPersistence,
} from "firebase/auth";

import { initializeFirestore, memoryLocalCache, persistentLocalCache, persistentMultipleTabManager } from "firebase/firestore";
import { isInAppBrowser } from "@/utils/inAppBrowser";
import { getStorage } from "firebase/storage";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
};

const app = initializeApp(firebaseConfig);
// Login guardado no localStorage desde o começo, em toda aba. Antes era
// getAuth (que começa no IndexedDB) + setPersistence(localStorage): cada aba
// nova migrava o login localStorage → IndexedDB → localStorage, apagando-o do
// localStorage por um instante. A aba que já estava aberta via o login sumir,
// achava que tinha saído e ia para o login (e dali para Reservas). Com o
// localStorage em primeiro na lista, ninguém migra nada. Quem tiver o login
// só no IndexedDB (versão antiga) é trazido para o localStorage uma vez.
// No servidor (render das páginas) não há armazenamento: segue o getAuth.
const auth =
  typeof window === "undefined"
    ? getAuth(app)
    : initializeAuth(app, {
        persistence: [browserLocalPersistence, indexedDBLocalPersistence, browserSessionPersistence],
        popupRedirectResolver: browserPopupRedirectResolver,
      });
// Cache compartilhado entre abas: no modo de uma aba só, abrir o site em outra
// aba tomava o cache da aba antiga, que passava a dar erro ("refresh the browser
// tab") e a página parecia recarregar sozinha.
//
// Navegador dentro de app (Instagram, Facebook, TikTok...): cache só na
// memória e conexão simples (long polling). Nesses navegadores, o cache
// gravado no aparelho e a conexão em tempo real podem travar sem dar erro, e
// a página fica carregando para sempre. Safari, Chrome e os aparelhos do pub
// seguem com o cache no aparelho.
const inApp = typeof navigator !== "undefined" && isInAppBrowser(navigator.userAgent);
const db = initializeFirestore(
  app,
  inApp
    ? { localCache: memoryLocalCache(), experimentalForceLongPolling: true }
    : { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) },
);
const storage = getStorage(app);

export { db, auth, storage };
