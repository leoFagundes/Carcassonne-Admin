import { getPublicLinks } from "@/services/server/publicLinks";
import type { PublicLink } from "@/utils/linktree";
import LinktreeView from "./linktreeView";

// Lê os links a cada acesso: mudança feita no admin aparece na hora.
export const dynamic = "force-dynamic";

/**
 * Os links já vêm prontos do servidor, dentro do HTML. Assim a página funciona
 * mesmo em celulares onde o navegador não consegue ler o banco (iPhone antigo,
 * navegador do Instagram/WhatsApp) ou não roda o JavaScript do site.
 */
export default async function LinktreePage() {
  let links: PublicLink[] | null = null;
  try {
    links = await getPublicLinks();
  } catch (error) {
    console.error("Erro ao ler os links do linktree no servidor:", error);
  }
  return <LinktreeView initialLinks={links} />;
}
