import { withApi } from "@/services/server/apiHelpers";
import { getPublicAcervo } from "@/services/server/publicData";

export const dynamic = "force-dynamic";

/**
 * Acervo do cliente (jogos visíveis) num pacote só (sem login). O servidor
 * guarda o resultado e só volta ao banco quando o admin salva um jogo (ou a
 * cada 10 min).
 */
export const GET = withApi(async () => getPublicAcervo());
