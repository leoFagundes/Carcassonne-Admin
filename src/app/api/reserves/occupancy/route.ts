import { withApi } from "@/services/server/apiHelpers";
import { dayOccupancy } from "@/services/server/reserveService";

export const dynamic = "force-dynamic";

/** Pessoas confirmadas por dia ("AAAA-MM-DD" → número), de hoje em diante. Sem nenhum dado pessoal. */
export const GET = withApi(async () => ({ days: await dayOccupancy() }));
