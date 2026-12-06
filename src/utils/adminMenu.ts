// Menu lateral do admin (Configurações → Geral → Menu do admin): ordem, itens
// ocultos e páginas em manutenção (abrem só com a senha de testes).

export interface AdminMenuConfig {
  /** Ordem escolhida (caminhos). Página nova que não está aqui entra na posição padrão. */
  order?: string[];
  /** Fora do menu (a página continua abrindo pelo endereço). */
  hidden?: string[];
  /** Pede a senha de testes para abrir. */
  maintenance?: string[];
}

export interface AdminPage {
  path: string;
  label: string;
}

/** Ordem padrão do menu. */
export const ADMIN_PAGES: AdminPage[] = [
  { path: "/myreserves", label: "Reservas" },
  { path: "/aluguel-admin", label: "Aluguel" },
  { path: "/caixa", label: "Caixa" },
  { path: "/collection", label: "Coleção" },
  { path: "/menu", label: "Cardápio" },
  { path: "/mapa", label: "Mapa" },
  { path: "/musicRecommendation", label: "Músicas" },
  { path: "/links", label: "Links" },
  { path: "/eventos", label: "Eventos" },
  { path: "/add", label: "Adicionar" },
  { path: "/usuarios", label: "Usuários" },
  { path: "/carcassonne", label: "Configurações" },
];

/** Configurações nunca some nem entra em manutenção (é onde se desfaz isso). */
export const LOCKED_PAGE = "/carcassonne";

const KNOWN = new Set(ADMIN_PAGES.map((p) => p.path));
const paths = (v: unknown): string[] =>
  Array.isArray(v) ? [...new Set(v.filter((p): p is string => typeof p === "string" && KNOWN.has(p)))] : [];

/** Configuração lida do banco: só caminhos conhecidos, sem repetir; Configurações sempre livre. */
export function cleanAdminMenu(raw: unknown): Required<AdminMenuConfig> {
  const r = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  return {
    order: paths(r.order),
    hidden: paths(r.hidden).filter((p) => p !== LOCKED_PAGE),
    maintenance: paths(r.maintenance).filter((p) => p !== LOCKED_PAGE),
  };
}

/** Páginas na ordem escolhida; as que faltam na ordem salva entram onde estariam no padrão. */
export function orderedAdminPages(config?: AdminMenuConfig | null): AdminPage[] {
  const order = cleanAdminMenu(config).order;
  if (!order.length) return ADMIN_PAGES;
  const result = order.map((path) => ADMIN_PAGES.find((p) => p.path === path)!);
  ADMIN_PAGES.forEach((page, index) => {
    if (result.includes(page)) return;
    // Depois da página que vem antes dela no padrão (ou no começo)
    const before = ADMIN_PAGES.slice(0, index).reverse().find((p) => result.includes(p));
    result.splice(before ? result.indexOf(before) + 1 : 0, 0, page);
  });
  return result;
}

const under = (pathname: string, path: string) => pathname === path || pathname.startsWith(`${path}/`);

/** A página aberta está em manutenção? Devolve a página (para o título) ou null. */
export function maintenancePage(pathname: string, config?: AdminMenuConfig | null): AdminPage | null {
  const list = cleanAdminMenu(config).maintenance;
  const path = list.find((p) => under(pathname, p));
  return path ? ADMIN_PAGES.find((p) => p.path === path)! : null;
}

/** Itens do menu que aparecem, na ordem. */
export function visibleAdminPages(config?: AdminMenuConfig | null): AdminPage[] {
  const hidden = new Set(cleanAdminMenu(config).hidden);
  return orderedAdminPages(config).filter((p) => !hidden.has(p.path));
}
