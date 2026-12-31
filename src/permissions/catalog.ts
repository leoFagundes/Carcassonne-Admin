/**
 * Perfis de permissão do admin: o catálogo de tudo o que um perfil pode
 * liberar, separado por área. As mesmas chaves valem na tela (menu, páginas,
 * abas), nas rotas do servidor e nas regras do banco (firestore.rules).
 *
 * Regra de ouro: cada área tem uma permissão "ver" (abre a página) e as outras
 * dependem dela. Marcar uma ação marca o "ver" junto; desmarcar o "ver" tira
 * as ações da área.
 */

export const PERMISSION_SECTIONS = [
  {
    id: "reservas",
    title: "Reservas",
    description: "A lista de reservas do dia, o calendário e os freelancers.",
    permissions: [
      { key: "reservas.ver", label: "Ver as reservas", description: "Abre Reservas: lista do dia, calendário, busca e impressão." },
      { key: "reservas.gerenciar", label: "Criar e editar reservas", description: "Nova reserva, mudar dados, mesa e marcar quem chegou.", requires: "reservas.ver" },
      { key: "reservas.cancelar", label: "Cancelar e excluir reservas", description: "Cancela a reserva do cliente ou apaga o registro.", requires: "reservas.ver" },
      { key: "reservas.freelancers", label: "Freelancers", description: "Cadastro e escala dos freelancers.", requires: "reservas.ver" },
      { key: "reservas.config", label: "Configurações de reserva", description: "Lotação, horários, dias bloqueados e limites (engrenagem).", requires: "reservas.ver" },
    ],
  },
  {
    id: "mapa",
    title: "Mapa de mesas",
    description: "O mapa do dia, a planta do pub e os armários de jogos.",
    permissions: [
      { key: "mapa.ver", label: "Ver o mapa", description: "Abre o Mapa: mesas do dia, planta e armários (só olhar)." },
      { key: "mapa.dia", label: "Mexer no mapa do dia", description: "Juntar e mover mesas, mudar o estado e sentar cliente sem reserva.", requires: "mapa.ver" },
      { key: "mapa.planta", label: "Editar a planta", description: "Modo Planta: paredes, mesas, móveis e andares (vale para todos os dias).", requires: "mapa.ver" },
      { key: "mapa.jogos", label: "Organizar os jogos nos armários", description: "Guardar, mover e tirar jogos; categorias e fotos dos armários.", requires: "mapa.ver" },
      { key: "mapa.config", label: "Configurações do mapa", description: "Sincronização com as reservas e o que os clientes veem no site.", requires: "mapa.ver" },
    ],
  },
  {
    id: "aluguel",
    title: "Aluguel de jogos",
    description: "Pedidos, retiradas, devoluções, pagamentos e clientes do aluguel.",
    permissions: [
      { key: "aluguel.ver", label: "Ver aluguéis e pedidos", description: "Abre o Aluguel: pedidos, aluguéis em andamento e histórico." },
      { key: "aluguel.operar", label: "Atender os aluguéis", description: "Novo aluguel, retirada, devolução, prazo e conferência dos jogos.", requires: "aluguel.ver" },
      { key: "aluguel.reembolsos", label: "Reembolsos e pagamentos", description: "Reembolsar, cancelar pedido pago e cobrar no balcão.", requires: "aluguel.ver" },
      { key: "aluguel.jogos", label: "Jogos do aluguel", description: "Cadastrar, editar e tirar jogos do aluguel.", requires: "aluguel.ver" },
      { key: "aluguel.clientes", label: "Clientes do aluguel", description: "Ver os dados e o histórico dos clientes e bloquear contas.", requires: "aluguel.ver" },
      { key: "aluguel.regras", label: "Regras e configurações", description: "Preços, prazos, regras e pagamento online.", requires: "aluguel.ver" },
    ],
  },
  {
    id: "caixa",
    title: "Caixa",
    description: "Fechamento do dia, números do mês e repique da equipe.",
    permissions: [
      { key: "caixa.ver", label: "Ver o caixa", description: "Abre o Caixa: números do mês, estatísticas e repique de cada funcionário." },
      { key: "caixa.lancar", label: "Fechar o dia", description: "Lançar, corrigir e excluir o fechamento de um dia.", requires: "caixa.ver" },
      { key: "caixa.config", label: "Configurar o caixa", description: "Formas de pagamento e taxas, equipe, meta do mês, porcentagens e travar o mês.", requires: "caixa.ver" },
    ],
  },
  {
    id: "pedidos",
    title: "Pedidos",
    description: "Lançar pedidos (garçons), comandas ao vivo, fechar a conta, o cardápio de vendas e o programa de impressão.",
    permissions: [
      { key: "pedidos.ver", label: "Ver Pedidos", description: "Abre Pedidos e baixa o programa de impressão das comandas." },
      {
        key: "pedidos.lancar",
        label: "Lançar pedidos",
        description: "Para os garçons: abre a tela Lançar pedidos (comanda, mesa e códigos) e manda os itens para as impressoras. Não abre o resto de Pedidos.",
      },
      {
        key: "pedidos.avulso",
        label: "Lançar item avulso",
        description: "No Lançar pedidos: põe na comanda um item fora do cardápio, com o nome e o preço digitados na hora. Sem ela, o botão Avulso não aparece.",
        requires: "pedidos.lancar",
      },
      {
        key: "pedidos.salao",
        label: "Começar no Lançar pedidos",
        description:
          "Para quem atende no salão: ao entrar no sistema, abre direto o Lançar pedidos, que fica em primeiro no menu. Só vale marcada no perfil (acesso total e master não começam no Lançar).",
        requires: "pedidos.lancar",
        optIn: true,
      },
      {
        key: "pedidos.aovivo",
        label: "Ver comandas ao vivo",
        description: "Aba Ao vivo em Pedidos: comandas abertas, pedidos de cada uma e situação da impressão.",
        requires: "pedidos.ver",
      },
      {
        key: "pedidos.fechar",
        label: "Fechar contas",
        description:
          "Na aba Ao vivo: fecha a conta (junta comandas, divide, registra os pagamentos e imprime a conta). Entrada, combos automáticos, desconto por consumo e serviço entram sozinhos. Abre a aba Contas.",
        requires: "pedidos.aovivo",
      },
      {
        key: "pedidos.desconto",
        label: "Dar desconto e cortesia",
        description: "No fechamento: desconto em R$ ou %, cortesia e cancelar item, em qualquer linha (inclusive a entrada) ou na conta toda, sempre com o motivo.",
        requires: "pedidos.fechar",
      },
      { key: "pedidos.programa", label: "Atualizar o programa", description: "Envia uma nova versão do programa de impressão para download.", requires: "pedidos.ver" },
      {
        key: "pedidos.cardapio",
        label: "Editar o cardápio de vendas",
        description: "Códigos, preços de venda, setores de impressão, combos (e se cada um junta sozinho na conta), as regras do fechamento (entrada, serviço, desconto por consumo) e as impressoras dos computadores do pub. Não muda o cardápio que o cliente vê.",
        requires: "pedidos.ver",
      },
      {
        key: "pedidos.imprimir",
        label: "Imprimir as comandas",
        description: "Para a conta logada no computador do pub: o programa de impressão lê os pedidos e marca como impressos.",
        requires: "pedidos.ver",
      },
    ],
  },
  {
    id: "cardapio",
    title: "Cardápio",
    description: "Itens, combos, avisos, categorias, popups e o PDF.",
    permissions: [
      { key: "cardapio.ver", label: "Ver o cardápio", description: "Abre o Cardápio do admin." },
      { key: "cardapio.editar", label: "Editar o cardápio", description: "Criar, editar, esconder e apagar itens, combos, avisos, categorias e popups.", requires: "cardapio.ver" },
      { key: "cardapio.pdf", label: "Baixar o PDF", description: "Gerar o cardápio em PDF para imprimir.", requires: "cardapio.ver" },
    ],
  },
  {
    id: "colecao",
    title: "Coleção",
    description: "Os jogos do pub mostrados na Ludoteca do site.",
    permissions: [
      { key: "colecao.ver", label: "Ver a coleção", description: "Abre a Coleção do admin." },
      { key: "colecao.editar", label: "Editar a coleção", description: "Cadastrar, editar, esconder e apagar jogos.", requires: "colecao.ver" },
    ],
  },
  {
    id: "eventos",
    title: "Eventos",
    description: "Quiz, bolão e votação de fantasias.",
    permissions: [
      { key: "eventos.ver", label: "Ver os eventos", description: "Abre Eventos: resultados e participantes." },
      { key: "eventos.gerenciar", label: "Gerenciar os eventos", description: "Criar, editar, abrir, encerrar e apagar eventos e participações.", requires: "eventos.ver" },
    ],
  },
  {
    id: "musicas",
    title: "Músicas",
    description: "As sugestões de música dos clientes.",
    permissions: [
      { key: "musicas.ver", label: "Ver as sugestões", description: "Abre Músicas." },
      { key: "musicas.gerenciar", label: "Gerenciar as sugestões", description: "Marcar como tocada, apagar e ligar ou desligar as sugestões no site.", requires: "musicas.ver" },
    ],
  },
  {
    id: "links",
    title: "Links",
    description: "A página de links (linktree) do site.",
    permissions: [
      { key: "links.ver", label: "Ver os links", description: "Abre Links." },
      { key: "links.editar", label: "Editar os links", description: "Criar, editar, ordenar e apagar links.", requires: "links.ver" },
    ],
  },
  {
    id: "configuracoes",
    title: "Configurações",
    description: "A página Configurações, aba por aba.",
    permissions: [
      { key: "config.estatisticas", label: "Estatísticas", description: "Reservas, aluguel, e-mails, links e uso do banco de dados." },
      { key: "config.geral", label: "Configurações gerais", description: "Dados do pub, horários, logo, áreas do site, aviso e sessão." },
      { key: "config.temas", label: "Temas do site", description: "Trocar e agendar o tema de datas especiais." },
      { key: "config.emails", label: "E-mails", description: "Editar e testar os e-mails que o site envia." },
      { key: "config.mural", label: "Galeria: mural de fotos", description: "Fotos do mural do site (Configurações → Galeria). Os vídeos de como jogar usam a permissão dos jogos do aluguel." },
    ],
  },
  {
    id: "usuarios",
    title: "Usuários",
    description: "Quem entra no admin e o que cada um pode fazer.",
    permissions: [
      { key: "usuarios.ver", label: "Ver os usuários", description: "Abre Usuários: administradores, pedidos de acesso e perfis." },
      { key: "usuarios.aprovar", label: "Aprovar e remover acessos", description: "Aprovar ou recusar pedidos e tirar o acesso de alguém.", requires: "usuarios.ver" },
      { key: "usuarios.excluir", label: "Excluir contas", description: "Apagar de vez o login e os dados de uma conta.", requires: "usuarios.ver" },
      { key: "usuarios.perfis", label: "Perfis de permissão", description: "Criar, editar e apagar perfis e trocar o perfil de cada pessoa.", requires: "usuarios.ver" },
    ],
  },
] as const satisfies readonly {
  id: string;
  title: string;
  description: string;
  permissions: readonly { key: string; label: string; description: string; requires?: string; optIn?: boolean }[];
}[];

type Section = (typeof PERMISSION_SECTIONS)[number];
export type PermissionSection = Section;
export type SectionId = Section["id"];
export type Permission = Section["permissions"][number]["key"];
export type PermissionDef = { key: Permission; label: string; description: string; requires?: Permission; /** Preferência: só vale marcada no perfil (acesso total e master não ganham). */ optIn?: boolean };

export const ALL_PERMISSIONS: PermissionDef[] = PERMISSION_SECTIONS.flatMap((s) => s.permissions as readonly PermissionDef[]);
const BY_KEY = new Map(ALL_PERMISSIONS.map((p) => [p.key, p]));

export const isPermission = (v: unknown): v is Permission => typeof v === "string" && BY_KEY.has(v as Permission);
export const permissionDef = (key: Permission): PermissionDef => BY_KEY.get(key)!;

/** Só chaves conhecidas, sem repetir, com o "ver" de cada ação (na ordem do catálogo). */
export function normalizePermissions(list: unknown): Permission[] {
  const set = new Set<Permission>(Array.isArray(list) ? list.filter(isPermission) : []);
  for (const key of [...set]) {
    const req = BY_KEY.get(key)?.requires;
    if (req) set.add(req);
  }
  return ALL_PERMISSIONS.map((p) => p.key).filter((k) => set.has(k));
}

/** Marca ou desmarca uma permissão respeitando as dependências. */
export function togglePermission(current: readonly Permission[], key: Permission, on: boolean): Permission[] {
  const set = new Set(current);
  if (on) {
    set.add(key);
    const req = BY_KEY.get(key)?.requires;
    if (req) set.add(req);
  } else {
    set.delete(key);
    // Sem o "ver", as ações da área saem junto
    for (const p of ALL_PERMISSIONS) if (p.requires === key) set.delete(p.key);
  }
  return normalizePermissions([...set]);
}

/** Marca ou desmarca a área inteira. */
export function toggleSection(current: readonly Permission[], sectionId: SectionId, on: boolean): Permission[] {
  const keys = (PERMISSION_SECTIONS.find((s) => s.id === sectionId)?.permissions ?? []).map((p) => p.key as Permission);
  const set = new Set(current);
  for (const k of keys) {
    if (on) set.add(k);
    else set.delete(k);
  }
  return normalizePermissions([...set]);
}

export function sectionState(current: readonly Permission[], sectionId: SectionId): "all" | "some" | "none" {
  const keys = (PERMISSION_SECTIONS.find((s) => s.id === sectionId)?.permissions ?? []).map((p) => p.key as Permission);
  const n = keys.filter((k) => current.includes(k)).length;
  return n === 0 ? "none" : n === keys.length ? "all" : "some";
}

// ───────────── acesso de cada pessoa ─────────────

/**
 * - master: tudo, sempre (não dá para limitar);
 * - total: admin sem perfil (como era antes dos perfis) — tudo;
 * - none: "Sem acesso" (recém-aprovado) — nada, só a Ajuda;
 * - profile: só o que o perfil libera;
 * - missing: o perfil dela foi apagado — nada (só a Ajuda).
 */
/**
 * "Sem acesso": o padrão de quem acabou de ser aprovado. Não é um perfil
 * (não tem documento): nada é liberado até alguém escolher o perfil da pessoa.
 * No banco, a regra procura /permissionProfiles/sem-acesso, não acha e recusa.
 */
export const NO_ACCESS = "sem-acesso";

export type Access =
  | { kind: "master" }
  | { kind: "total" }
  | { kind: "none" }
  | { kind: "profile"; profileId: string; name: string; permissions: ReadonlySet<Permission> }
  | { kind: "missing"; profileId: string };

export function resolveAccess(
  admin: { role?: string; profileId?: string | null } | null | undefined,
  profile: { id: string; name: string; permissions: readonly Permission[] } | null | undefined,
): Access {
  if (admin?.role === "master") return { kind: "master" };
  if (!admin?.profileId) return { kind: "total" };
  if (admin.profileId === NO_ACCESS) return { kind: "none" };
  if (!profile || profile.id !== admin.profileId) return { kind: "missing", profileId: admin.profileId };
  return { kind: "profile", profileId: profile.id, name: profile.name, permissions: new Set(profile.permissions) };
}

/** Preferências, não acessos: só valem marcadas no perfil (acesso total e master não ganham). */
export const OPT_IN_PERMISSIONS: ReadonlySet<string> = new Set(ALL_PERMISSIONS.filter((p) => p.optIn).map((p) => p.key));
/** O que o "Marcar tudo" do perfil marca (sem as preferências). */
export const MARK_ALL: Permission[] = ALL_PERMISSIONS.filter((p) => !p.optIn).map((p) => p.key);

export function accessCan(access: Access, key: Permission): boolean {
  if (access.kind === "master" || access.kind === "total") return !OPT_IN_PERMISSIONS.has(key);
  if (access.kind === "missing" || access.kind === "none") return false;
  return access.permissions.has(key);
}

// ───────────── páginas do admin ─────────────

/**
 * Quem abre cada página: qualquer uma das permissões (a mais específica
 * primeiro: /menu/pdf antes de /menu). Páginas fora da lista (Ajuda, jogo da
 * cobrinha) abrem para todo admin.
 */
export const ROUTE_ACCESS: { prefix: string; anyOf: Permission[]; title: string }[] = [
  { prefix: "/myreserves/freelancer", anyOf: ["reservas.freelancers"], title: "Freelancers" },
  { prefix: "/myreserves", anyOf: ["reservas.ver"], title: "Reservas" },
  { prefix: "/mapa", anyOf: ["mapa.ver"], title: "Mapa" },
  { prefix: "/aluguel-admin", anyOf: ["aluguel.ver"], title: "Aluguel" },
  { prefix: "/caixa", anyOf: ["caixa.ver"], title: "Caixa" },
  { prefix: "/pedidos", anyOf: ["pedidos.ver"], title: "Pedidos" },
  { prefix: "/lancar", anyOf: ["pedidos.lancar"], title: "Lançar pedidos" },
  // Endereço antigo: leva para o Lançar → Dividir conta
  { prefix: "/calculadora", anyOf: ["pedidos.lancar"], title: "Dividir conta" },
  { prefix: "/menu/pdf", anyOf: ["cardapio.pdf"], title: "PDF do cardápio" },
  { prefix: "/menu", anyOf: ["cardapio.ver"], title: "Cardápio" },
  { prefix: "/collection", anyOf: ["colecao.ver"], title: "Coleção" },
  { prefix: "/eventos", anyOf: ["eventos.ver"], title: "Eventos" },
  { prefix: "/musicRecommendation", anyOf: ["musicas.ver"], title: "Músicas" },
  { prefix: "/links", anyOf: ["links.ver"], title: "Links" },
  { prefix: "/usuarios", anyOf: ["usuarios.ver"], title: "Usuários" },
  { prefix: "/carcassonne", anyOf: ["config.estatisticas", "config.geral", "config.temas", "config.emails", "config.mural", "reservas.config", "aluguel.regras"], title: "Configurações" },
  { prefix: "/add", anyOf: ["reservas.gerenciar", "colecao.editar", "cardapio.editar", "eventos.gerenciar", "links.editar", "aluguel.operar"], title: "Adicionar" },
];

const matches = (pathname: string, prefix: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);

export function routeRule(pathname: string) {
  return ROUTE_ACCESS.find((r) => matches(pathname, r.prefix)) ?? null;
}

export function canOpenRoute(pathname: string, can: (p: Permission) => boolean): boolean {
  const rule = routeRule(pathname);
  return !rule || rule.anyOf.some(can);
}

/**
 * A permissão de mexer (não só ver) de cada página — sem ela a página abre
 * com o aviso "só para ver".
 */
export const ROUTE_EDIT: { prefix: string; anyOf: Permission[] }[] = [
  { prefix: "/myreserves/freelancer", anyOf: ["reservas.freelancers"] },
  { prefix: "/myreserves", anyOf: ["reservas.gerenciar", "reservas.cancelar"] },
  { prefix: "/mapa", anyOf: ["mapa.dia", "mapa.planta", "mapa.jogos", "mapa.config"] },
  { prefix: "/aluguel-admin", anyOf: ["aluguel.operar", "aluguel.reembolsos", "aluguel.jogos", "aluguel.clientes", "aluguel.regras"] },
  { prefix: "/caixa", anyOf: ["caixa.lancar", "caixa.config"] },
  { prefix: "/pedidos", anyOf: ["pedidos.programa", "pedidos.cardapio", "pedidos.aovivo", "pedidos.fechar"] },
  { prefix: "/lancar", anyOf: ["pedidos.lancar"] },
  { prefix: "/menu/pdf", anyOf: ["cardapio.pdf"] },
  { prefix: "/menu", anyOf: ["cardapio.editar"] },
  { prefix: "/collection", anyOf: ["colecao.editar"] },
  { prefix: "/eventos", anyOf: ["eventos.gerenciar"] },
  { prefix: "/musicRecommendation", anyOf: ["musicas.gerenciar"] },
  { prefix: "/links", anyOf: ["links.editar"] },
  { prefix: "/usuarios", anyOf: ["usuarios.aprovar", "usuarios.excluir", "usuarios.perfis"] },
];

export function canEditRoute(pathname: string, can: (p: Permission) => boolean): boolean {
  const rule = ROUTE_EDIT.find((r) => matches(pathname, r.prefix));
  return !rule || rule.anyOf.some(can);
}

/** Marca (no navegador) que a pessoa acabou de entrar: decide a primeira página uma vez só. */
export const JUST_SIGNED_IN = "admin-acabou-de-entrar";

/** Para onde ir logo depois de entrar (null = o caminho de sempre). */
export function landingAfterLogin(can: (p: Permission) => boolean): string | null {
  return can("pedidos.salao") && can("pedidos.lancar") ? "/lancar" : null;
}

/** Menu lateral: quem começa no Lançar vê o Lançar em primeiro. */
export function withLaunchFirst<T extends { path: string }>(pages: T[], can: (p: Permission) => boolean): T[] {
  if (!landingAfterLogin(can)) return pages;
  return [...pages.filter((p) => p.path === "/lancar"), ...pages.filter((p) => p.path !== "/lancar")];
}

/** A primeira página que a pessoa pode abrir (para onde mandar quem cai numa sem acesso). */
export function firstAllowedRoute(can: (p: Permission) => boolean, order: string[]): string {
  return order.find((path) => canOpenRoute(path, can)) ?? "/ajuda";
}

// ───────────── perfis ─────────────

export const PROFILE_COLORS = ["#e6c56b", "#34d399", "#60a5fa", "#f472b6", "#f59e0b", "#a78bfa", "#f87171", "#2dd4bf"] as const;

export interface PermissionProfile {
  id: string;
  name: string;
  description: string;
  color: string;
  permissions: Permission[];
  createdAt?: number;
  updatedAt?: number;
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export function sanitizeProfile(id: string, raw: unknown): PermissionProfile | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const name = str(r.name, 40);
  if (!name) return null;
  const color = typeof r.color === "string" && /^#[0-9a-f]{6}$/i.test(r.color) ? r.color : PROFILE_COLORS[0];
  return {
    id,
    name,
    description: str(r.description, 200),
    color,
    permissions: normalizePermissions(r.permissions),
    createdAt: typeof r.createdAt === "number" ? r.createdAt : undefined,
    updatedAt: typeof r.updatedAt === "number" ? r.updatedAt : undefined,
  };
}

/** Problemas do formulário do perfil (vazio = pode salvar). */
export function profileProblems(draft: Pick<PermissionProfile, "id" | "name" | "permissions">, others: Pick<PermissionProfile, "id" | "name">[]): string[] {
  const out: string[] = [];
  const name = draft.name.trim();
  if (!name) out.push("Dê um nome ao perfil.");
  else if (others.some((o) => o.id !== draft.id && o.name.trim().toLowerCase() === name.toLowerCase())) out.push("Já existe um perfil com esse nome.");
  if (!draft.permissions.length) out.push("Marque pelo menos uma permissão.");
  return out;
}

/** Modelos para começar um perfil (o gerente ajusta depois). */
export const PROFILE_TEMPLATES: { name: string; description: string; color: string; permissions: Permission[] }[] = [
  {
    name: "Atendimento",
    description: "Reservas e mapa do dia, sem mexer em configurações.",
    color: "#34d399",
    permissions: normalizePermissions(["reservas.gerenciar", "reservas.cancelar", "mapa.dia", "colecao.ver", "cardapio.ver", "musicas.gerenciar"]),
  },
  {
    name: "Aluguel",
    description: "Atende os aluguéis de jogos no balcão.",
    color: "#60a5fa",
    permissions: normalizePermissions(["aluguel.operar", "aluguel.clientes", "colecao.ver", "mapa.ver"]),
  },
  {
    name: "Caixa",
    description: "Fecha o caixa do dia e acompanha o mês e o repique.",
    color: "#fbbf24",
    permissions: normalizePermissions(["caixa.lancar"]),
  },
  {
    name: "Cardápio e eventos",
    description: "Cuida do cardápio, dos eventos e dos links.",
    color: "#f472b6",
    permissions: normalizePermissions(["cardapio.editar", "cardapio.pdf", "eventos.gerenciar", "links.editar", "config.mural"]),
  },
];
