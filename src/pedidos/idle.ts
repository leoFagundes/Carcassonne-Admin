/** Comanda esquecida (Ao vivo): aberta sem pedido novo há muito tempo (regra em Regras, desligada por padrão). */

type IdleLike = { lastOrderAt: number | null; openedAt: number | null };

/** Minutos desde o último pedido (ou desde que abriu). */
export function idleMinutes(c: IdleLike, now: number): number {
  const since = c.lastOrderAt ?? c.openedAt;
  return since === null ? 0 : Math.max(0, Math.floor((now - since) / 60_000));
}

export const isIdle = (c: IdleLike, rule: { enabled: boolean; minutes: number } | null, now: number) => !!rule?.enabled && idleMinutes(c, now) >= rule.minutes;

/** "45 min", "2h", "2h10". */
export function idleLabel(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h}h${String(m).padStart(2, "0")}` : `${h}h`;
}
