import { collection, doc, limit, onSnapshot, orderBy, query } from "firebase/firestore";
import { db } from "@/services/firebaseConfig";
import { sanitizeProgress, sanitizeStone, type LendaProgress, type WallStone } from "@/lenda/core";

// Lenda da Muralha no navegador: só leitura. Quem grava é o servidor
// (src/services/server/lenda). A muralha é pública (aparece no login);
// o progresso só o próprio admin lê.

const WALL = "lendaMuralha";
const PROGRESS = "lendaProgress";

/** Sem permissão (regras ainda não publicadas) é aviso, não erro: não abre a tela de erro do Next em dev. */
function report(message: string, e: unknown) {
  if ((e as { code?: unknown } | null)?.code === "permission-denied") console.warn(message, e);
  else console.error(message, e);
}

const LendaRepository = {
  /** Pedras da muralha, mais novas primeiro, ao vivo. Com erro, muralha vazia. */
  subscribeWall(onData: (stones: WallStone[]) => void, max?: number): () => void {
    const q = query(collection(db, WALL), orderBy("solvedAt", "desc"), limit(max ?? 60));
    return onSnapshot(
      q,
      (snap) => onData(snap.docs.map((d) => sanitizeStone(d.id, d.data())).filter((s): s is WallStone => s !== null)),
      (e) => {
        report("Erro ao ler a muralha:", e);
        onData([]);
      },
    );
  },

  /** Progresso do próprio admin (null = ainda não começou ou sem acesso). */
  subscribeProgress(uid: string, onData: (progress: LendaProgress | null) => void): () => void {
    return onSnapshot(
      doc(db, PROGRESS, uid),
      (snap) => onData(snap.exists() ? sanitizeProgress(snap.data()) : null),
      (e) => {
        report("Erro ao ler o progresso da lenda:", e);
        onData(null);
      },
    );
  },
};

export default LendaRepository;
