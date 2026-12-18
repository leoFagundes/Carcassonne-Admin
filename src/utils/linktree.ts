import { addDays, todaySP } from "@/rental/dates";

/**
 * Ordem do /linktree: só os visíveis; os destacados primeiro (entre eles, a
 * ordem normal) e depois os outros na ordem normal.
 */
export function linktreeOrder<T extends { order?: number; isFeatured?: boolean; isVisible?: boolean }>(links: T[]): T[] {
  return links
    .filter((l) => l.isVisible !== false)
    .sort((a, b) => Number(!!b.isFeatured) - Number(!!a.isFeatured) || (a.order ?? 9999) - (b.order ?? 9999));
}

/** Dia (AAAA-MM-DD, Brasília) em que um clique ou acesso é contado. */
export function linktreeDay(now: Date = new Date()): string {
  return todaySP(now);
}

export type LinktreePeriod = "7d" | "30d" | "3m" | "6m" | "1y" | "all" | "custom";

const PERIOD_DAYS: Partial<Record<LinktreePeriod, number>> = { "7d": 7, "30d": 30, "3m": 90, "6m": 180, "1y": 365 };

/**
 * Início e fim (inclusivos, AAAA-MM-DD de Brasília) do período das
 * estatísticas. "7 dias" = hoje e os 6 dias antes. `start` nulo = desde sempre.
 */
export function periodRange(
  period: LinktreePeriod,
  customStart: string,
  customEnd: string,
  now: Date = new Date(),
): { start: string | null; end: string } {
  const today = linktreeDay(now);
  if (period === "custom") return { start: customStart || null, end: customEnd || today };
  const days = PERIOD_DAYS[period];
  return { start: days ? addDays(today, -(days - 1)) : null, end: today };
}

/** Soma das contagens por dia dentro do período. */
export function sumInRange(byDay: Record<string, number> | undefined, start: string | null, end: string): number {
  let total = 0;
  for (const [day, n] of Object.entries(byDay ?? {})) {
    if ((start && day < start) || day > end) continue;
    total += Number(n) || 0;
  }
  return total;
}

/** Primeiro dia com contagem (AAAA-MM-DD), ou "" sem nenhuma. */
export function firstDay(...maps: (Record<string, number> | undefined)[]): string {
  const days = maps.flatMap((m) => Object.keys(m ?? {})).sort();
  return days[0] ?? "";
}

/**
 * Série para o gráfico de acessos: um ponto por dia até 62 dias; acima disso,
 * um por mês. Dias e meses sem acesso entram com zero. Sem início (desde
 * sempre), começa no primeiro dia com acesso.
 */
export function viewsSeries(
  byDay: Record<string, number> | undefined,
  start: string | null,
  end: string,
): { key: string; label: string; views: number }[] {
  const from = start ?? firstDay(byDay);
  if (!from || from > end) return [];
  const span = Math.round((Date.parse(end) - Date.parse(from)) / 864e5) + 1;
  if (span <= 62) {
    const out: { key: string; label: string; views: number }[] = [];
    for (let d = from; d <= end; d = addDays(d, 1))
      out.push({ key: d, label: `${d.slice(8, 10)}/${d.slice(5, 7)}`, views: Number(byDay?.[d]) || 0 });
    return out;
  }
  const months = new Map<string, number>();
  for (let m = from.slice(0, 7); m <= end.slice(0, 7); m = nextMonth(m)) months.set(m, 0);
  for (const [day, n] of Object.entries(byDay ?? {}))
    if (day >= from && day <= end) months.set(day.slice(0, 7), (months.get(day.slice(0, 7)) ?? 0) + (Number(n) || 0));
  return [...months].map(([m, views]) => ({ key: m, label: `${m.slice(5, 7)}/${m.slice(2, 4)}`, views }));
}

const nextMonth = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
};

/** O que o /linktree manda para o servidor: um acesso à página ou um clique num link. */
export type LinktreeEvent = { kind: "view" } | { kind: "click"; id: string };

/** Endereço da rota que conta acessos e cliques. */
export const LINKTREE_TRACK_URL = "/api/public/linktree";

/** Lê o corpo do envio; null = inválido (id de link só com letras e números, como os do Firestore). */
export function parseLinktreeEvent(body: unknown): LinktreeEvent | null {
  if (!body || typeof body !== "object") return null;
  const { kind, id } = body as { kind?: unknown; id?: unknown };
  if (kind === "view") return { kind: "view" };
  if (kind === "click" && typeof id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(id)) return { kind: "click", id };
  return null;
}

/** Robôs que rodam a página (buscadores, prévias de link): não contam. */
export function isBotAgent(userAgent: string | null): boolean {
  if (!userAgent) return true;
  return /bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|embedly|whatsapp|telegram/i.test(userAgent);
}

/** O que a página /linktree precisa de cada link (sem contagem de cliques). */
export interface PublicLink {
  id: string;
  name: string;
  description: string;
  icon: string;
  url: string;
  order?: number;
  isVisible: boolean;
  isFeatured: boolean;
}

const str = (v: unknown) => (typeof v === "string" ? v : "");

/**
 * Links lidos no servidor, prontos para a página: só os campos que ela usa,
 * sem os ocultos e sem os que não têm endereço, já na ordem do linktree.
 */
export function publicLinks(docs: (Record<string, unknown> & { id: string })[]): PublicLink[] {
  const list = docs.map((d) => ({
    id: d.id,
    name: str(d.name),
    description: str(d.description),
    icon: str(d.icon),
    url: str(d.url),
    order: typeof d.order === "number" && Number.isFinite(d.order) ? d.order : undefined,
    isVisible: d.isVisible !== false,
    isFeatured: d.isFeatured === true,
  }));
  return linktreeOrder(list.filter((l) => l.url.trim() !== ""));
}
