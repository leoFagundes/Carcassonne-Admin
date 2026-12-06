import { db } from "@/services/firebaseConfig";
import { collection, documentId, getDocs, onSnapshot, query, where } from "firebase/firestore";

/**
 * Quantas pessoas vieram de fato num dia (com e sem reserva). Um documento por
 * dia: /dayAttendance/{YYYY-MM-DD}. Usado no gráfico "Clientes por mês".
 *
 * Quem grava é o Caixa: o campo Clientes de cada fechamento vem para cá (e sai
 * ao resetar o dia). Antes, era anotado em Reservas; dias antigos podem ter
 * números de lá.
 */
export const ATTENDANCE_COLLECTION = "dayAttendance";
export interface DayAttendanceType {
  date: string;
  people: number;
}

class DayAttendanceRepository {
  static collectionName = ATTENDANCE_COLLECTION;

  /** Público anotado nos dias do mês ("AAAA-MM"), ao vivo: data → pessoas. */
  static subscribeMonth(ym: string, onData: (byDate: Map<string, number>) => void, onError?: (e: Error) => void) {
    const q = query(collection(db, this.collectionName), where(documentId(), ">=", `${ym}-01`), where(documentId(), "<=", `${ym}-31`));
    return onSnapshot(
      q,
      (snap) => {
        const out = new Map<string, number>();
        for (const d of snap.docs) {
          const people = Number(d.data()?.people);
          if (Number.isFinite(people) && people >= 0) out.set(d.id, people);
        }
        onData(out);
      },
      (e) => onError?.(e),
    );
  }

  static async getAll(): Promise<DayAttendanceType[]> {
    try {
      const snap = await getDocs(collection(db, this.collectionName));
      return snap.docs
        .map((d) => ({ date: d.id, people: Number(d.data()?.people) }))
        .filter((a) => /^\d{4}-\d{2}-\d{2}$/.test(a.date) && Number.isFinite(a.people));
    } catch (error) {
      console.error("Erro ao ler o público dos dias:", error);
      return [];
    }
  }
}

export default DayAttendanceRepository;
