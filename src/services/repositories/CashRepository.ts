import {
  deleteField,
  collection,
  doc,
  documentId,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { auth, db } from "@/services/firebaseConfig";
import { ATTENDANCE_COLLECTION } from "./DayAttendanceRepository";
import { CASH_COLLECTIONS, sanitizeCashDay, sanitizeCashMonth, sanitizeCashSettings, sanitizeManagerBonus } from "@/caixa/defaults";
import type { CashActor, CashDay, CashManagerBonus, CashMonth, CashSettings } from "@/caixa/types";
import { PEDIDOS_CONFIG_COLLECTION } from "@/pedidos/config";
import { cleanTurnHour, TURN_HOUR_DOC } from "@/pedidos/turnHour";

// Caixa no Firestore: configuração, dias fechados (com histórico) e meses.
// As regras (firestore.rules) conferem as permissões caixa.* e o mês travado.

/** Sem campos `undefined` (o Firestore recusa). */
const plain = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** Quem está mexendo agora (vai no dia e no histórico). */
export function currentActor(): CashActor {
  const user = auth.currentUser;
  return { uid: user?.uid ?? "desconhecido", name: user?.displayName || user?.email || "Admin" };
}

const settingsRef = () => doc(db, CASH_COLLECTIONS.config, CASH_COLLECTIONS.settingsDoc);
/** Documento separado: salvar as Configurações (documento inteiro) não apaga a regra do bônus. */
const bonusRef = () => doc(db, CASH_COLLECTIONS.config, CASH_COLLECTIONS.bonusDoc);
/** Cópia só da virada do dia, para Pedidos (todo admin lê; a configuração do Caixa, não). */
const turnRef = () => doc(db, PEDIDOS_CONFIG_COLLECTION, TURN_HOUR_DOC);
const dayRef = (date: string) => doc(db, CASH_COLLECTIONS.days, date);
const monthRef = (ym: string) => doc(db, CASH_COLLECTIONS.months, ym);

/** Sem os campos de controle (para guardar no histórico). */
function dayData(day: CashDay) {
  const { createdAt, updatedAt, ...rest } = day;
  void createdAt;
  void updatedAt;
  return plain(rest);
}

const CashRepository = {
  subscribeSettings(onData: (s: CashSettings) => void, onError?: (e: Error) => void) {
    return onSnapshot(
      settingsRef(),
      (snap) => onData(sanitizeCashSettings(snap.exists() ? snap.data() : undefined)),
      (e) => onError?.(e),
    );
  },

  async saveSettings(settings: CashSettings) {
    await setDoc(settingsRef(), { ...plain(settings), updatedAt: serverTimestamp(), updatedBy: currentActor() });
    // Pedidos usa a mesma virada. Se a cópia falhar, o Caixa já salvou; WorkdayTurnSync tenta de novo.
    await CashRepository.saveTurnHour(settings.dayTurnHour).catch((e) => console.error("Erro ao copiar a virada do dia para Pedidos:", e));
  },

  /** Copia a virada do dia para Pedidos (pedidosConfig/virada). */
  async saveTurnHour(hour: number) {
    await setDoc(turnRef(), { hour, updatedAt: serverTimestamp() });
  },

  /** Virada do dia copiada para Pedidos (null = ainda não copiada). */
  subscribeTurnHour(onData: (hour: number | null) => void, onError?: (e: Error) => void) {
    return onSnapshot(
      turnRef(),
      (snap) => onData(snap.exists() ? cleanTurnHour(snap.data().hour) : null),
      (e) => onError?.(e),
    );
  },

  /** Dias fechados do mês ("AAAA-MM"), ao vivo. */
  subscribeMonthDays(ym: string, onData: (days: CashDay[]) => void, onError?: (e: Error) => void) {
    const q = query(
      collection(db, CASH_COLLECTIONS.days),
      where(documentId(), ">=", `${ym}-01`),
      where(documentId(), "<=", `${ym}-31`),
    );
    return onSnapshot(
      q,
      (snap) => onData(snap.docs.map((d) => sanitizeCashDay(d.id, d.data())).filter((d): d is CashDay => d !== null)),
      (e) => onError?.(e),
    );
  },

  /** Dias fechados entre duas datas ("AAAA-MM-DD", inclusive), uma vez (Estatísticas). */
  async loadDaysBetween(from: string, to: string): Promise<CashDay[]> {
    const snap = await getDocs(query(collection(db, CASH_COLLECTIONS.days), where(documentId(), ">=", from), where(documentId(), "<=", to)));
    return snap.docs.map((d) => sanitizeCashDay(d.id, d.data())).filter((d): d is CashDay => d !== null);
  },

  subscribeMonth(ym: string, onData: (m: CashMonth) => void, onError?: (e: Error) => void) {
    return onSnapshot(
      monthRef(ym),
      (snap) => onData(sanitizeCashMonth(snap.exists() ? snap.data() : undefined)),
      (e) => onError?.(e),
    );
  },

  /** Última regra do bônus do gerente salva (null = nunca salva). */
  subscribeManagerBonus(onData: (rule: CashManagerBonus | null) => void, onError?: (e: Error) => void) {
    return onSnapshot(
      bonusRef(),
      (snap) => onData(sanitizeManagerBonus(snap.exists() ? snap.data() : undefined)),
      (e) => onError?.(e),
    );
  },

  /**
   * Regra do bônus do gerente de um mês. `asLatest`: também vira a regra dos
   * meses sem regra própria (o mês atual e os seguintes). Tudo num lote só.
   */
  async saveManagerBonus(ym: string, rule: CashManagerBonus, asLatest: boolean) {
    const batch = writeBatch(db);
    batch.set(monthRef(ym), { managerBonus: plain(rule), updatedAt: serverTimestamp() }, { merge: true });
    if (asLatest) batch.set(bonusRef(), { ...plain(rule), updatedAt: serverTimestamp(), updatedBy: currentActor() });
    await batch.commit();
  },

  async saveMonth(ym: string, patch: { goal?: number; locked?: boolean; managerBonus?: CashManagerBonus }) {
    const extra =
      patch.locked === undefined
        ? {}
        : patch.locked
          ? { lockedBy: currentActor(), lockedAt: serverTimestamp() }
          : { lockedBy: null, lockedAt: null };
    await setDoc(monthRef(ym), { ...patch, ...extra, updatedAt: serverTimestamp() }, { merge: true });
  },

  /**
   * Saldo negativo de alguém no mês (consumo maior que o repique): passa para o
   * mês seguinte ("carry") ou foi acertado por fora ("settled"). null desfaz.
   */
  async saveStaffBalance(ym: string, staffId: string, decision: { action: "carry" | "settled"; cents: number; name: string } | null) {
    const value = decision ? { ...decision, by: currentActor(), at: Date.now() } : deleteField();
    await setDoc(monthRef(ym), { staffBalances: { [staffId]: value }, updatedAt: serverTimestamp() }, { merge: true });
  },

  /** Lança ou corrige um dia; a versão anterior vai para o histórico, no mesmo lote. */
  async saveDay(day: Omit<CashDay, "createdBy" | "updatedBy" | "createdAt" | "updatedAt">, previous: CashDay | null) {
    const actor = currentActor();
    const batch = writeBatch(db);
    const ref = dayRef(day.date);
    batch.set(ref, {
      ...plain(day),
      createdBy: previous?.createdBy ?? actor,
      createdAt: previous?.createdAt ?? serverTimestamp(),
      updatedBy: actor,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(collection(ref, CASH_COLLECTIONS.history)), {
      action: previous ? "update" : "create",
      at: serverTimestamp(),
      by: actor,
      before: previous ? dayData(previous) : null,
      after: plain(day),
    });
    // Clientes também vai para o público do dia (dayAttendance), que o gráfico de Estatísticas usa.
    // Sem clientes, apaga: o gráfico volta a contar pelas reservas.
    const attendance = doc(db, ATTENDANCE_COLLECTION, day.date);
    if (day.customers > 0) batch.set(attendance, { date: day.date, people: day.customers, updatedAt: serverTimestamp() });
    else batch.delete(attendance);
    await batch.commit();
  },

  /**
   * Só os clientes de um dia ainda sem fechamento (enquanto os valores não
   * são lançados no Caixa). Vai para o público do dia, que o gráfico de
   * Estatísticas usa; o dia continua sem fechamento no Caixa.
   */
  async saveCustomersOnly(date: string, people: number) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isInteger(people) || people <= 0) throw new Error("Clientes inválidos.");
    const actor = currentActor();
    await setDoc(doc(db, ATTENDANCE_COLLECTION, date), { date, people, updatedAt: serverTimestamp(), updatedBy: actor.name });
  },

  /**
   * Reseta dias (um ou o mês inteiro) num lote só: some tudo ou nada. Cada dia
   * deixa uma cópia no histórico. O público do dia (Clientes, nas Estatísticas)
   * sai junto: o gráfico volta a contar pelas reservas.
   */
  async deleteDays(days: CashDay[]) {
    if (!days.length) return;
    const batch = writeBatch(db);
    const actor = currentActor();
    for (const day of days) {
      const ref = dayRef(day.date);
      batch.delete(ref);
      batch.set(doc(collection(ref, CASH_COLLECTIONS.history)), {
        action: "delete",
        at: serverTimestamp(),
        by: actor,
        before: dayData(day),
        after: null,
      });
      batch.delete(doc(db, ATTENDANCE_COLLECTION, day.date));
    }
    await batch.commit();
  },

  /** Reseta um dia. */
  async deleteDay(day: CashDay) {
    await CashRepository.deleteDays([day]);
  },
};

export default CashRepository;
