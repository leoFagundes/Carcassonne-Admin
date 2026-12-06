import { readJson, requirePermission, withApi } from "@/services/server/apiHelpers";
import { renameVideoCategory } from "@/services/server/videoService";

/** Admin: renomeia uma categoria dos vídeos sem jogo ("to" vazio = tira a categoria). */
export const POST = withApi(async (req) => {
  await requirePermission(req, "aluguel.jogos");
  const b = ((await readJson<unknown>(req)) ?? {}) as Record<string, unknown>;
  return renameVideoCategory(b.from, b.to);
});
