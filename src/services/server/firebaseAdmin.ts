import "server-only";
import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth, type Auth } from "firebase-admin/auth";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";

// Variáveis de ambiente guardam a chave com "\\n" literal; o PEM precisa de quebras reais.
export function normalizePrivateKey(raw: string): string {
  return raw.replace(/\\n/g, "\n");
}

// Inicialização preguiçosa: o `next build` importa os módulos das rotas sem as
// variáveis de ambiente do Admin, então nada pode quebrar na importação.
function getAdminApp(): App {
  const existing = getApps()[0];
  if (existing) return existing;

  const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_ADMIN_PRIVATE_KEY;

  const missing = [
    ["FIREBASE_ADMIN_PROJECT_ID", projectId],
    ["FIREBASE_ADMIN_CLIENT_EMAIL", clientEmail],
    ["FIREBASE_ADMIN_PRIVATE_KEY", privateKey],
  ]
    .filter(([, value]) => !value)
    .map(([name]) => name);

  if (missing.length > 0) {
    throw new Error(
      `Variáveis de ambiente ausentes para o Firebase Admin: ${missing.join(", ")}.`,
    );
  }

  return initializeApp({
    projectId,
    credential: cert({
      projectId,
      clientEmail,
      privateKey: normalizePrivateKey(privateKey!),
    }),
  });
}

export function getAdminDb(): Firestore {
  return getFirestore(getAdminApp());
}

export function getAdminAuth(): Auth {
  return getAuth(getAdminApp());
}

/** Bucket do Storage do projeto (vídeos do aluguel: só o servidor lê). */
export function getAdminBucket() {
  const name = process.env.FIREBASE_STORAGE_BUCKET ?? process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
  if (!name) throw new Error("Variável de ambiente ausente: NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET.");
  return getStorage(getAdminApp()).bucket(name);
}

/**
 * Token de acesso da conta de serviço do Firebase, para chamar outras APIs do
 * Google Cloud (ex.: Vertex AI). Reaproveita o token até perto de vencer.
 */
let cachedToken: { value: string; expiresAt: number } | null = null;
export async function getAdminAccessToken(): Promise<string> {
  if (cachedToken && Date.now() < cachedToken.expiresAt) return cachedToken.value;
  const credential = getAdminApp().options.credential;
  if (!credential) throw new Error("Credencial do Firebase Admin ausente.");
  const token = await credential.getAccessToken();
  // Renova 5 minutos antes de vencer
  cachedToken = { value: token.access_token, expiresAt: Date.now() + (token.expires_in - 300) * 1000 };
  return token.access_token;
}
