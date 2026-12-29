// Menu lateral do admin (Configurações → Geral → Menu do admin): categorias,
// ordem, itens ocultos e páginas em manutenção (abrem só com a senha de testes).

export interface AdminMenuConfig {
  /** Ordem escolhida (caminhos). Página nova que não está aqui entra na posição padrão. */
  order?: string[];
  /** Fora do menu (a página continua abrindo pelo endereço). */
  hidden?: string[];
  /** Pede a senha de testes para abrir. */
  maintenance?: string[];
  /** Páginas que nascem em manutenção e alguém já liberou. */
  released?: string[];
  /** Categorias, na ordem (cada página em uma). Sem isso, valem as do padrão. */
  groups?: (Pick<AdminMenuGroup, "id" | "name" | "paths"> & Partial<Pick<AdminMenuGroup, "collapsible" | "startOpen">>)[];
}

/** Categoria do menu lateral. */
export interface AdminMenuGroup {
  id: string;
  name: string;
  /** Páginas, na ordem. */
  paths: string[];
  /** Dá para fechar e abrir pelo cabeçalho. */
  collapsible: boolean;
  /** Como começa num aparelho que ainda não mexeu (só vale se dá para fechar). */
  startOpen: boolean;
}

export interface AdminPage {
  path: string;
  label: string;
  /** Página nova em construção: começa em manutenção até alguém tirar (Menu do admin). */
  startsInMaintenance?: boolean;
}

/** Ordem padrão do menu. */
export const ADMIN_PAGES: AdminPage[] = [
  { path: "/myreserves", label: "Reservas" },
  { path: "/aluguel-admin", label: "Aluguel" },
  { path: "/caixa", label: "Caixa" },
  { path: "/pedidos", label: "Pedidos", startsInMaintenance: true },
  { path: "/lancar", label: "Lançar", startsInMaintenance: true },
  { path: "/calculadora", label: "Calculadora", startsInMaintenance: true },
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

/** Categorias do padrão (quem nunca mexeu nas categorias). */
export const DEFAULT_MENU_GROUPS: { id: string; name: string; paths: string[] }[] = [
  { id: "dia-a-dia", name: "Dia a dia", paths: ["/myreserves", "/mapa", "/lancar", "/calculadora", "/pedidos", "/caixa", "/aluguel-admin"] },
  { id: "site", name: "Site", paths: ["/menu", "/collection", "/eventos", "/musicRecommendation", "/links"] },
  { id: "administracao", name: "Administração", paths: ["/add", "/usuarios", "/carcassonne"] },
];
export const MAX_MENU_GROUPS = 12;
export const MENU_GROUP_NAME_MAX = 30;

/** Configurações nunca some nem entra em manutenção (é onde se desfaz isso). */
export const LOCKED_PAGE = "/carcassonne";

const KNOWN = new Set(ADMIN_PAGES.map((p) => p.path));
const paths = (v: unknown): string[] =>
  Array.isArray(v)
    ? [
        ...new Set(
          v.filter((p): p is string => typeof p === "string" && KNOWN.has(p)),
        ),
      ]
    : [];

/**
 * Configuração lida do banco: só caminhos conhecidos, sem repetir; Configurações
 * sempre livre. Página que nasce em manutenção fica nela até ser liberada.
 */
export function cleanAdminMenu(raw: unknown): Required<Omit<AdminMenuConfig, "groups">> {
  const r =
    typeof raw === "object" && raw !== null
      ? (raw as Record<string, unknown>)
      : {};
  const released = paths(r.released);
  const born = ADMIN_PAGES.filter(
    (p) => p.startsInMaintenance && !released.includes(p.path),
  ).map((p) => p.path);
  return {
    order: paths(r.order),
    hidden: paths(r.hidden).filter((p) => p !== LOCKED_PAGE),
    maintenance: [...new Set([...paths(r.maintenance), ...born])].filter(
      (p) => p !== LOCKED_PAGE,
    ),
    released,
  };
}

/** Pôr ou tirar uma página da manutenção (o que salvar no Menu do admin). */
export function toggleMaintenance(
  config: AdminMenuConfig | null | undefined,
  path: string,
): Required<Omit<AdminMenuConfig, "groups">> {
  const menu = cleanAdminMenu(config);
  const on = menu.maintenance.includes(path);
  const startsIn = ADMIN_PAGES.find(
    (p) => p.path === path,
  )?.startsInMaintenance;
  return {
    ...menu,
    maintenance: on
      ? menu.maintenance.filter((p) => p !== path)
      : [...menu.maintenance, path],
    // Página que nasce em manutenção: tirar fica registrado, senão ela voltaria sozinha
    released: startsIn
      ? on
        ? [...new Set([...menu.released, path])]
        : menu.released.filter((p) => p !== path)
      : menu.released,
  };
}

/** Páginas na ordem escolhida; as que faltam na ordem salva entram onde estariam no padrão. */
export function orderedAdminPages(
  config?: AdminMenuConfig | null,
): AdminPage[] {
  if (savedGroups(config).length) return menuGroups(config).flatMap((g) => g.paths).map(pageOf);
  return legacyOrder(config);
}

const pageOf = (path: string) => ADMIN_PAGES.find((p) => p.path === path)!;

/** Ordem antiga (sem categorias): `order` salvo, com as páginas novas no lugar do padrão. */
function legacyOrder(config?: AdminMenuConfig | null): AdminPage[] {
  const order = cleanAdminMenu(config).order;
  if (!order.length) return ADMIN_PAGES;
  const result = order.map((path) => ADMIN_PAGES.find((p) => p.path === path)!);
  ADMIN_PAGES.forEach((page, index) => {
    if (result.includes(page)) return;
    // Depois da página que vem antes dela no padrão (ou no começo)
    const before = ADMIN_PAGES.slice(0, index)
      .reverse()
      .find((p) => result.includes(p));
    result.splice(before ? result.indexOf(before) + 1 : 0, 0, page);
  });
  return result;
}

const under = (pathname: string, path: string) =>
  pathname === path || pathname.startsWith(`${path}/`);

/** A página aberta está em manutenção? Devolve a página (para o título) ou null. */
export function maintenancePage(
  pathname: string,
  config?: AdminMenuConfig | null,
): AdminPage | null {
  const list = cleanAdminMenu(config).maintenance;
  const path = list.find((p) => under(pathname, p));
  return path ? ADMIN_PAGES.find((p) => p.path === path)! : null;
}

const GROUP_ID = /^[a-z0-9-]{1,40}$/;

/** Categorias salvas, limpas (id válido e único, nome, páginas conhecidas sem repetir entre elas). */
function savedGroups(config?: AdminMenuConfig | null): AdminMenuGroup[] {
  const raw = (config as { groups?: unknown } | null | undefined)?.groups;
  if (!Array.isArray(raw)) return [];
  const ids = new Set<string>();
  const used = new Set<string>();
  const out: AdminMenuGroup[] = [];
  for (const item of raw) {
    if (typeof item !== "object" || item === null) continue;
    const g = item as Record<string, unknown>;
    if (typeof g.id !== "string" || !GROUP_ID.test(g.id) || ids.has(g.id)) continue;
    ids.add(g.id);
    const name = typeof g.name === "string" ? g.name.trim().slice(0, MENU_GROUP_NAME_MAX) : "";
    const list = paths(g.paths).filter((p) => !used.has(p));
    list.forEach((p) => used.add(p));
    out.push({ id: g.id, name: name || "Sem nome", paths: list, collapsible: g.collapsible !== false, startOpen: g.startOpen !== false });
    if (out.length >= MAX_MENU_GROUPS) break;
  }
  return out;
}

/**
 * Categorias do menu, com todas as páginas (cada uma numa só). Sem categorias
 * salvas: as do padrão, na ordem antiga. Página que não está em nenhuma entra
 * na categoria do padrão dela (se existir) ou na última.
 */
export function menuGroups(config?: AdminMenuConfig | null): AdminMenuGroup[] {
  let groups = savedGroups(config);
  if (!groups.length) {
    const order = legacyOrder(config).map((p) => p.path);
    groups = DEFAULT_MENU_GROUPS.map((g) => ({
      ...g,
      paths: [...g.paths].sort((a, b) => order.indexOf(a) - order.indexOf(b)),
      collapsible: true,
      startOpen: true,
    }));
  }
  const placed = new Set(groups.flatMap((g) => g.paths));
  for (const page of ADMIN_PAGES) {
    if (placed.has(page.path)) continue;
    const home = DEFAULT_MENU_GROUPS.find((g) => g.paths.includes(page.path));
    const target = groups.find((g) => g.id === home?.id) ?? groups[groups.length - 1];
    target.paths = [...target.paths, page.path];
  }
  return groups;
}

/**
 * O que a barra lateral mostra para esta pessoa: páginas visíveis e liberadas,
 * por categoria (categoria vazia some). Uma categoria só não precisa de
 * cabeçalho: as páginas vão para o topo. Quem começa no Lançar tem ele no topo.
 */
export function sidebarSections(
  config: AdminMenuConfig | null | undefined,
  canOpen: (path: string) => boolean,
  launchFirst: boolean,
): { top: AdminPage[]; groups: { group: AdminMenuGroup; pages: AdminPage[] }[] } {
  const hidden = new Set(cleanAdminMenu(config).hidden);
  const shown = (path: string) => !hidden.has(path) && canOpen(path);
  const lancarOnTop = launchFirst && shown("/lancar");
  const groups = menuGroups(config)
    .map((group) => ({ group, pages: group.paths.filter((p) => shown(p) && !(lancarOnTop && p === "/lancar")).map(pageOf) }))
    .filter((g) => g.pages.length > 0);
  const top = lancarOnTop ? [pageOf("/lancar")] : [];
  if (groups.length === 1) return { top: [...top, ...groups[0].pages], groups: [] };
  return { top, groups };
}

// ───────────── editar categorias (Configurações → Menu do admin) ─────────────

/** Sobe ou desce a página; na ponta da categoria, passa para a vizinha. */
export function moveMenuPage(groups: AdminMenuGroup[], path: string, delta: -1 | 1): AdminMenuGroup[] {
  const gi = groups.findIndex((g) => g.paths.includes(path));
  if (gi < 0) return groups;
  const next = groups.map((g) => ({ ...g, paths: [...g.paths] }));
  const list = next[gi].paths;
  const i = list.indexOf(path);
  const j = i + delta;
  if (j >= 0 && j < list.length) {
    [list[i], list[j]] = [list[j], list[i]];
    return next;
  }
  const other = next[gi + delta];
  if (!other) return groups;
  list.splice(i, 1);
  if (delta < 0) other.paths.push(path);
  else other.paths.unshift(path);
  return next;
}

/** Passa a página para o fim de outra categoria. */
export function movePageToGroup(groups: AdminMenuGroup[], path: string, groupId: string): AdminMenuGroup[] {
  if (!groups.some((g) => g.id === groupId)) return groups;
  return groups.map((g) => ({ ...g, paths: g.id === groupId ? [...g.paths.filter((p) => p !== path), path] : g.paths.filter((p) => p !== path) }));
}

export function moveMenuGroup(groups: AdminMenuGroup[], id: string, delta: -1 | 1): AdminMenuGroup[] {
  const i = groups.findIndex((g) => g.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= groups.length) return groups;
  const next = [...groups];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

export function addMenuGroup(groups: AdminMenuGroup[], name: string): AdminMenuGroup[] {
  if (groups.length >= MAX_MENU_GROUPS) return groups;
  let n = groups.length + 1;
  while (groups.some((g) => g.id === `categoria-${n}`)) n++;
  return [...groups, { id: `categoria-${n}`, name: name.trim().slice(0, MENU_GROUP_NAME_MAX) || "Nova categoria", paths: [], collapsible: true, startOpen: true }];
}

/** Apaga a categoria; as páginas dela vão para o fim da anterior (ou o começo da seguinte). A última não sai. */
export function removeMenuGroup(groups: AdminMenuGroup[], id: string): AdminMenuGroup[] {
  const i = groups.findIndex((g) => g.id === id);
  if (i < 0 || groups.length <= 1) return groups;
  const moved = groups[i].paths;
  const rest = groups.filter((g) => g.id !== id).map((g) => ({ ...g, paths: [...g.paths] }));
  if (i > 0) rest[i - 1].paths.push(...moved);
  else rest[0].paths.unshift(...moved);
  return rest;
}

/** Itens do menu que aparecem, na ordem. */
export function visibleAdminPages(
  config?: AdminMenuConfig | null,
): AdminPage[] {
  const hidden = new Set(cleanAdminMenu(config).hidden);
  return orderedAdminPages(config).filter((p) => !hidden.has(p.path));
}

/** Páginas fora do menu, com nome próprio na aba do navegador. */
const EXTRA_TITLES: { path: string; label: string }[] = [
  { path: "/myreserves/freelancer", label: "Freelancers" },
  { path: "/menu/pdf", label: "Cardápio em PDF" },
  { path: "/minha-conta", label: "Minha conta" },
  { path: "/ajuda", label: "Ajuda" },
  { path: "/snake", label: "Snake" },
  { path: "/lenda", label: "A Lenda" },
];

/** Nome da página do admin ("Pedidos"), ou null fora delas. O caminho mais específico vence. */
export function adminPageLabel(pathname: string): string | null {
  const match = [...EXTRA_TITLES, ...ADMIN_PAGES]
    .filter((p) => under(pathname, p.path))
    .sort((a, b) => b.path.length - a.path.length)[0];
  return match?.label ?? null;
}

/** "Pedidos · Carcassonne": nome da página na aba do navegador. */
export function adminPageTitle(pathname: string): string {
  const label = adminPageLabel(pathname);
  return label ? `${label} · Carcassonne` : "Carcassonne Admin";
}
