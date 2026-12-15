import { withApi } from "@/services/server/apiHelpers";
import { getAdminDb } from "@/services/server/firebaseAdmin";
import { publicWall, sanitizeStone, type WallStone } from "@/lenda/core";

// A faixa da entrada mostra 2 fiadas: não precisa ler a muralha inteira
const LOGIN_WALL_MAX = 32;

// Muralha da entrada (sem login): só os nomes gravados. As regras do banco
// continuam fechando a coleção (cada pedra guarda as contas de quem gravou).
export const GET = withApi(async () => {
  const snap = await getAdminDb().collection("lendaMuralha").orderBy("solvedAt", "desc").limit(LOGIN_WALL_MAX).get();
  const stones = snap.docs.map((d) => sanitizeStone(d.id, d.data())).filter((s): s is WallStone => s !== null);
  return { stones: publicWall(stones, LOGIN_WALL_MAX) };
});
