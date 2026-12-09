/**
 * O que o programa guarda no computador além da configuração:
 * - as últimas 20 impressões (para imprimir de novo sem abrir o site);
 * - o registro em arquivo, um por dia, dos últimos 14 dias.
 */
import type { TicketLine } from "../../../src/pedidos/printJobs";

export const MAX_RECENT = 20;
export const LOG_KEEP_DAYS = 14;

export type RecentPrint = {
  id: string;
  at: number;
  docName: string;
  printerId: string;
  printerName: string;
  lines: TicketLine[];
};

export function pushRecent(list: RecentPrint[], item: RecentPrint): RecentPrint[] {
  return [item, ...list.filter((x) => x.id !== item.id)].slice(0, MAX_RECENT);
}

/** O código que sai no fim do papel ("#rfKCtD"): as 6 primeiras letras do pedido. */
export const recentCode = (r: RecentPrint) => r.id.slice(0, 6);

/** Busca pelo código (com ou sem "#") ou pelo nome ("Comanda 1015 Bar"). */
export function filterRecent(list: RecentPrint[], query: string): RecentPrint[] {
  const q = query.trim().replace(/^#/, "").toLowerCase();
  if (!q) return list;
  return list.filter((r) => recentCode(r).toLowerCase().includes(q) || r.docName.toLowerCase().includes(q));
}

export function sanitizeRecent(raw: unknown): RecentPrint[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((r): r is RecentPrint => {
      const o = (r && typeof r === "object" ? r : {}) as Record<string, unknown>;
      return (
        typeof o.id === "string" &&
        typeof o.at === "number" &&
        typeof o.docName === "string" &&
        typeof o.printerId === "string" &&
        typeof o.printerName === "string" &&
        Array.isArray(o.lines)
      );
    })
    .slice(0, MAX_RECENT);
}

/** Data de Brasília ("AAAA-MM-DD"). */
const brDate = (ms: number) => new Date(ms - 3 * 3_600_000).toISOString().slice(0, 10);

export const logFileName = (ms: number) => `${brDate(ms)}.log`;

/** Registros mais velhos que 14 dias (hoje conta como um). Outros arquivos ficam. */
export function logsToDelete(names: string[], now: number): string[] {
  const oldest = brDate(now - (LOG_KEEP_DAYS - 1) * 86_400_000);
  return names.filter((n) => /^\d{4}-\d{2}-\d{2}\.log$/.test(n) && n.slice(0, 10) < oldest);
}
