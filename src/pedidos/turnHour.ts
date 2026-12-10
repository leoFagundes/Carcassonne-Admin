import { useSyncExternalStore } from "react";

/**
 * Virada do dia de trabalho dos Pedidos: a mesma do Caixa (Caixa →
 * Configurações → Virada do dia). Antes dessa hora ainda é o dia anterior.
 *
 * A configuração do Caixa só é lida por quem vê o Caixa; por isso o Caixa
 * copia só a hora em pedidosConfig/virada, que todo admin lê
 * (WorkdayTurnSync, no layout do admin, mantém o valor daqui em dia).
 * O último valor fica guardado no aparelho: a tela já abre com a hora certa.
 */

export const DEFAULT_TURN_HOUR = 6;
/** Documento em pedidosConfig com a cópia da hora: { hour, updatedAt }. */
export const TURN_HOUR_DOC = "virada";
const STORAGE_KEY = "workday_turn_hour";

/** Hora inteira de 0 a 12 (o mesmo limite do Caixa); qualquer outra coisa = null. */
export function cleanTurnHour(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 12 ? value : null;
}

function stored(): number {
  if (typeof window === "undefined") return DEFAULT_TURN_HOUR;
  try {
    return cleanTurnHour(Number(window.localStorage.getItem(STORAGE_KEY) ?? NaN)) ?? DEFAULT_TURN_HOUR;
  } catch {
    return DEFAULT_TURN_HOUR;
  }
}

let hour = stored();
const listeners = new Set<() => void>();

/** Hora da virada agora (para funções fora do React). */
export function workdayTurnHour(): number {
  return hour;
}

/** Troca a hora (vinda do banco). Valor inválido volta ao padrão. */
export function setWorkdayTurnHour(value: unknown): void {
  const next = cleanTurnHour(value) ?? DEFAULT_TURN_HOUR;
  if (next === hour) return;
  hour = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, String(next));
  } catch {
    // sem localStorage (modo privado): vale só nesta aba
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** A hora da virada num componente: redesenha quando ela muda. */
export function useWorkdayTurnHour(): number {
  return useSyncExternalStore(subscribe, workdayTurnHour, () => DEFAULT_TURN_HOUR);
}
