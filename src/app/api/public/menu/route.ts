import { withApi } from "@/services/server/apiHelpers";
import { getPublicMenu } from "@/services/server/publicData";

export const dynamic = "force-dynamic";

/**
 * Cardápio do cliente num pacote só (sem login). O servidor guarda o resultado
 * e só volta ao banco quando o admin salva algo do cardápio (ou a cada 10 min).
 */
export const GET = withApi(async () => getPublicMenu());
