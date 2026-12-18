import "server-only";
import { getAdminDb } from "./firebaseAdmin";
import { publicLinks, type PublicLink } from "@/utils/linktree";

/**
 * Links do /linktree lidos pelo servidor. A página já chega com eles no HTML,
 * então aparecem mesmo quando o navegador do celular não consegue falar com o
 * banco (iPhone antigo, navegador dentro do Instagram/WhatsApp etc.).
 */
export async function getPublicLinks(): Promise<PublicLink[]> {
  const snap = await getAdminDb().collection("links").get();
  return publicLinks(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
}
