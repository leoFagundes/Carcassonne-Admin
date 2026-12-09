/**
 * Quem está no admin agora (Usuários). Cada admin logado manda um "sinal de
 * vida" para adminPresence/{uid}: o horário do servidor e há quanto tempo
 * ninguém mexe (clique, tecla, toque, rolagem) em nenhuma aba do admin daquele
 * navegador. Mandar o tempo parado (e não a hora do último uso) evita erro com
 * relógio do computador adiantado ou atrasado.
 */

/** Sinal de vida: o temporizador olha a cada 30 s e manda se o último tem mais de 75 s. */
export const HEARTBEAT_CHECK_MS = 30_000;
export const HEARTBEAT_MS = 75_000;
/** Sem sinal há mais disso: fora (fechou, desligou, caiu a internet). */
export const OFFLINE_MS = 4 * 60_000;
/** Sem mexer há mais disso: ausente (admin aberto, pessoa longe). */
export const IDLE_MS = 5 * 60_000;
/** Teto do tempo parado guardado (30 dias). */
const MAX_IDLE_MS = 30 * 86_400_000;

export interface PresenceDoc {
  /** Horário (servidor) do último sinal, em ms. */
  seenAt: number | null;
  /** Há quanto tempo ninguém mexia, no momento do sinal. */
  idleMs: number;
  /** Avisou ao fechar a aba. */
  offline: boolean;
}

export type PresenceKind = "ativo" | "ausente" | "fora";

const ms = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (v && typeof v === "object" && typeof (v as { toMillis?: unknown }).toMillis === "function") return (v as { toMillis: () => number }).toMillis();
  return null;
};

export function sanitizePresence(raw: unknown): PresenceDoc {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const idle = typeof r.idleMs === "number" && Number.isFinite(r.idleMs) ? Math.min(Math.max(0, Math.round(r.idleMs)), MAX_IDLE_MS) : 0;
  return { seenAt: ms(r.seenAt), idleMs: idle, offline: r.offline === true };
}

/** Estado de agora e quando a pessoa mexeu no admin pela última vez. */
export function presenceOf(p: PresenceDoc | undefined, now: number): { kind: PresenceKind; lastActiveAt: number | null } {
  if (!p || p.seenAt === null) return { kind: "fora", lastActiveAt: null };
  const lastActiveAt = p.seenAt - p.idleMs;
  if (p.offline || now - p.seenAt > OFFLINE_MS) return { kind: "fora", lastActiveAt };
  return { kind: now - lastActiveAt < IDLE_MS ? "ativo" : "ausente", lastActiveAt };
}

/** Hora de mandar outro sinal? (o último pode ter sido de outra aba) */
export function heartbeatDue(now: number, lastWriteAt: number | null): boolean {
  return lastWriteAt === null || now - lastWriteAt > HEARTBEAT_MS;
}

/** Tempo sem mexer: "12 min" ou "2 h". */
export function awayFor(ms: number): string {
  const min = Math.max(0, Math.floor(ms / 60_000));
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h`;
}
