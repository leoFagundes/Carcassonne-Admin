import { requireAdmin, withApi } from "@/services/server/apiHelpers";
import { listHelpVideos } from "@/services/server/videoService";

/** Qualquer admin: vídeos da Galeria ligados a guias da Ajuda. */
export const POST = withApi(async (req) => {
  await requireAdmin(req);
  return listHelpVideos();
});
