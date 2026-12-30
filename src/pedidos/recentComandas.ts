/**
 * Comandas recentes do Lançar: as últimas em que a conta lançou neste aparelho,
 * para abrir com um toque. Cada conta liga ou não em Meus favoritos
 * (admins/{uid}.launchRecents; sem o campo = desligado). A lista fica só no
 * aparelho, por conta, e some depois de um turno.
 */
import { MAX_COMANDA, MAX_TABLE } from "./orders";

export type RecentComanda = { number: number; table: number; at: number };

export const MAX_RECENTS = 6;
export const RECENT_MAX_AGE_MS = 12 * 60 * 60 * 1000;
export const recentsKey = (uid: string) => `carcassonne.lancar.recentes.${uid}`;

type Store = Pick<Storage, "getItem" | "setItem">;
const int = (v: unknown, min: number, max: number) => (typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null);

/** Só o que vale: número e mesa certos, sem repetir, deste turno, a mais nova primeiro. */
export function sanitizeRecents(raw: unknown, now: number): RecentComanda[] {
  if (!Array.isArray(raw)) return [];
  const out: RecentComanda[] = [];
  for (const r of raw) {
    const x = (r && typeof r === "object" ? r : {}) as Record<string, unknown>;
    const number = int(x.number, 1, MAX_COMANDA);
    const table = int(x.table, 1, MAX_TABLE);
    const at = int(x.at, 0, Number.MAX_SAFE_INTEGER);
    if (number === null || table === null || at === null || now - at > RECENT_MAX_AGE_MS || out.some((o) => o.number === number)) continue;
    out.push({ number, table, at });
  }
  return out.sort((a, b) => b.at - a.at).slice(0, MAX_RECENTS);
}

/** Lançou nestas comandas: vão para o começo da lista (com a mesa de agora). */
export function bumpRecents(list: RecentComanda[], sent: { number: number; table: number }[], now: number): RecentComanda[] {
  const fresh = sent.map((s) => ({ number: s.number, table: s.table, at: now }));
  return sanitizeRecents([...fresh, ...list], now);
}

export function readRecents(store: Store, uid: string, now: number): RecentComanda[] {
  try {
    return sanitizeRecents(JSON.parse(store.getItem(recentsKey(uid)) ?? "[]"), now);
  } catch {
    return [];
  }
}

export function writeRecents(store: Store, uid: string, list: RecentComanda[]): void {
  try {
    store.setItem(recentsKey(uid), JSON.stringify(list));
  } catch {
    // Sem espaço no navegador: só não guarda
  }
}
