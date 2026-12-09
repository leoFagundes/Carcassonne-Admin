import { RENTAL_TZ, diffDays, todaySP } from "@/rental/dates";

/**
 * Último acesso de uma conta: o mais recente entre o login (senha) e a última
 * renovação da sessão (o Firebase renova mais ou menos a cada hora enquanto o
 * admin fica aberto). Datas em ms.
 */
export function lastAccess(signInAt: number | null, refreshAt: number | null, now: number = Date.now()): { at: number | null; label: string } {
  const at = Math.max(signInAt ?? 0, refreshAt ?? 0) || null;
  if (!at) return { at: null, label: "nunca entrou" };
  const days = diffDays(todaySP(new Date(at)), todaySP(new Date(now)));
  const time = new Intl.DateTimeFormat("pt-BR", { timeZone: RENTAL_TZ, hour: "2-digit", minute: "2-digit" }).format(at);
  if (days <= 0) return { at, label: `hoje às ${time}` };
  if (days === 1) return { at, label: `ontem às ${time}` };
  const date = new Intl.DateTimeFormat("pt-BR", { timeZone: RENTAL_TZ, day: "2-digit", month: "2-digit", year: "numeric" }).format(at);
  return { at, label: date };
}
