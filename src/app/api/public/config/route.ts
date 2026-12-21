import { withApi } from "@/services/server/apiHelpers";
import { getPublicGeneralConfigs } from "@/services/server/publicConfig";

export const dynamic = "force-dynamic";

/** Configurações gerais do site (sem login), lidas pelo servidor. */
export const GET = withApi(async () => ({ configs: await getPublicGeneralConfigs() }));
