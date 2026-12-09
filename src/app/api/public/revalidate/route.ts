import { revalidateTag } from "next/cache";
import { ApiError, readJson, requireAdmin, withApi } from "@/services/server/apiHelpers";
import { PUBLIC_AREAS, publicTag, type PublicArea } from "@/utils/publicChange";

export const dynamic = "force-dynamic";

/**
 * O admin salvou algo do cardápio ou do acervo: o pacote pronto vence na hora
 * e a próxima visita já recebe a versão nova. Só administradores chamam.
 */
export const POST = withApi(async (req) => {
  await requireAdmin(req);
  const body = await readJson<{ areas?: unknown }>(req);
  const areas = Array.isArray(body.areas) ? body.areas.filter((a): a is PublicArea => PUBLIC_AREAS.includes(a as PublicArea)) : [];
  if (!areas.length) throw new ApiError(400, "invalid", "Área inválida.");
  for (const area of new Set(areas)) revalidateTag(publicTag(area), { expire: 0 });
  return { areas };
});
