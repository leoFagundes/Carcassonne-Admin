import "server-only";
import { getAdminDb } from "./firebaseAdmin";
import { toPlainPayload } from "@/utils/publicPayload";

/**
 * Configurações gerais (já são de leitura pública no banco) lidas pelo
 * servidor: reserva para quando o navegador do celular não consegue ler o
 * banco direto (iPhone, navegador do Instagram/WhatsApp).
 */
export async function getPublicGeneralConfigs(): Promise<Record<string, unknown> | null> {
  const snap = await getAdminDb().collection("general-configs").limit(1).get();
  const doc = snap.docs[0];
  return doc ? (toPlainPayload({ _id: doc.id, ...doc.data() }) as Record<string, unknown>) : null;
}
