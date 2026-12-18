import { withApi } from "@/services/server/apiHelpers";
import { getAdminDb } from "@/services/server/firebaseAdmin";
import { getPublicLinks } from "@/services/server/publicLinks";
import { recordLinktreeEvent } from "@/services/server/linktreeService";
import { isBotAgent, parseLinktreeEvent } from "@/utils/linktree";

export const dynamic = "force-dynamic";

/**
 * Links visíveis do /linktree (sem login). A página já vem com eles do
 * servidor; isto é a reserva caso essa primeira leitura tenha falhado.
 */
export const GET = withApi(async () => ({ links: await getPublicLinks() }));

/**
 * Acessos à página /linktree e cliques nos links (sem login).
 * O site manda por navigator.sendBeacon, que chega mesmo quando a página fecha
 * ou troca de app logo depois do toque; por isso a resposta é sempre vazia
 * (204) e nunca bloqueia nada. Robôs (buscadores, prévias de link) não contam.
 */
export async function POST(req: Request): Promise<Response> {
  if (isBotAgent(req.headers.get("user-agent"))) return new Response(null, { status: 204 });
  let body: unknown;
  try {
    body = JSON.parse(await req.text());
  } catch {
    return new Response(null, { status: 400 });
  }
  const event = parseLinktreeEvent(body);
  if (!event) return new Response(null, { status: 400 });
  try {
    const found = await recordLinktreeEvent(getAdminDb(), event);
    return new Response(null, { status: found ? 204 : 404 });
  } catch (error) {
    console.error("Erro ao contar acesso/clique do linktree:", error);
    return new Response(null, { status: 500 });
  }
}
