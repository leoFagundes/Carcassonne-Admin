import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ALL_PERMISSIONS,
  NO_ACCESS,
  PERMISSION_SECTIONS,
  PROFILE_TEMPLATES,
  ROUTE_ACCESS,
  accessCan,
  canEditRoute,
  canOpenRoute,
  firstAllowedRoute,
  normalizePermissions,
  profileProblems,
  resolveAccess,
  sanitizeProfile,
  sectionState,
  togglePermission,
  toggleSection,
  type Permission,
} from "../catalog";

const can = (list: Permission[]) => (p: Permission) => list.includes(p);

describe("catálogo de permissões", () => {
  it("chaves únicas, no formato área.ação, e dependências dentro da mesma área", () => {
    const keys = ALL_PERMISSIONS.map((p) => p.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const s of PERMISSION_SECTIONS) {
      for (const p of s.permissions) {
        expect(p.key).toMatch(/^[a-z]+\.[a-z]+$/);
        if ("requires" in p) expect(s.permissions.some((x) => x.key === p.requires), p.key).toBe(true);
      }
    }
  });

  it("toda permissão aparece nas regras do banco ou numa rota/tela (nenhuma é enfeite)", () => {
    const rules = readFileSync("firestore.rules", "utf8");
    const routes = JSON.stringify(ROUTE_ACCESS);
    const viewOnly = ["reservas.ver", "mapa.ver", "aluguel.ver", "cardapio.ver", "colecao.ver", "eventos.ver", "musicas.ver", "links.ver", "usuarios.ver"];
    const uiOnly = ["cardapio.pdf", "config.estatisticas", "aluguel.operar", "aluguel.reembolsos", "aluguel.clientes", "usuarios.excluir", "pedidos.programa", "pedidos.salao", "pedidos.avulso"];
    for (const { key } of ALL_PERMISSIONS) {
      const covered = rules.includes(`'${key}'`) || routes.includes(`"${key}"`) || viewOnly.includes(key) || uiOnly.includes(key);
      expect(covered, key).toBe(true);
    }
  });

  it("normaliza: tira lixo e repetição, põe o 'ver' e segue a ordem do catálogo", () => {
    expect(normalizePermissions(["mapa.planta", "lixo", "mapa.planta", 3])).toEqual(["mapa.ver", "mapa.planta"]);
    expect(normalizePermissions(null)).toEqual([]);
  });

  it("marcar uma ação marca o 'ver'; tirar o 'ver' tira as ações", () => {
    let p = togglePermission([], "reservas.cancelar", true);
    expect(p).toEqual(["reservas.ver", "reservas.cancelar"]);
    p = togglePermission(p, "reservas.gerenciar", true);
    p = togglePermission(p, "reservas.ver", false);
    expect(p).toEqual([]);
    expect(togglePermission(["config.geral"], "config.temas", true)).toEqual(["config.geral", "config.temas"]);
  });

  it("área inteira e estado da área", () => {
    const all = toggleSection([], "colecao", true);
    expect(all).toEqual(["colecao.ver", "colecao.editar"]);
    expect(sectionState(all, "colecao")).toBe("all");
    expect(sectionState(["colecao.ver"], "colecao")).toBe("some");
    expect(sectionState([], "colecao")).toBe("none");
    expect(toggleSection(all, "colecao", false)).toEqual([]);
  });
});

describe("acesso de cada pessoa", () => {
  const profile = { id: "p1", name: "Atendimento", permissions: ["reservas.ver"] as Permission[] };
  it("master e sem perfil podem tudo; perfil só o que libera; perfil apagado, nada", () => {
    expect(accessCan(resolveAccess({ role: "master", profileId: "p1" }, profile), "usuarios.perfis")).toBe(true);
    expect(accessCan(resolveAccess({ role: "admin" }, null), "usuarios.perfis")).toBe(true);
    const a = resolveAccess({ role: "admin", profileId: "p1" }, profile);
    expect(a.kind).toBe("profile");
    expect(accessCan(a, "reservas.ver")).toBe(true);
    expect(accessCan(a, "reservas.cancelar")).toBe(false);
    // Recém-aprovado: sem acesso a nada (mesmo sem documento de perfil)
    const none = resolveAccess({ role: "admin", profileId: NO_ACCESS }, null);
    expect(none.kind).toBe("none");
    expect(accessCan(none, "reservas.ver")).toBe(false);
    expect(resolveAccess({ role: "master", profileId: NO_ACCESS }, null).kind).toBe("master");
    const gone = resolveAccess({ role: "admin", profileId: "p1" }, null);
    expect(gone.kind).toBe("missing");
    expect(accessCan(gone, "reservas.ver")).toBe(false);
    // Perfil carregado de outro id (troca em andamento) não vale
    expect(resolveAccess({ profileId: "p2" }, profile).kind).toBe("missing");
  });
});

describe("páginas", () => {
  it("abre se tiver alguma das permissões; páginas livres abrem sempre", () => {
    expect(canOpenRoute("/myreserves", can(["reservas.ver"]))).toBe(true);
    expect(canOpenRoute("/myreserves/freelancer", can(["reservas.ver"]))).toBe(false);
    expect(canOpenRoute("/menu/pdf", can(["cardapio.ver"]))).toBe(false);
    expect(canOpenRoute("/carcassonne", can(["config.temas"]))).toBe(true);
    expect(canOpenRoute("/ajuda", can([]))).toBe(true);
    expect(canOpenRoute("/mapafake", can([]))).toBe(true); // não é /mapa
  });
  it("só ver x mexer", () => {
    expect(canEditRoute("/collection", can(["colecao.ver"]))).toBe(false);
    expect(canEditRoute("/collection", can(["colecao.ver", "colecao.editar"]))).toBe(true);
    expect(canEditRoute("/ajuda", can([]))).toBe(true);
  });
  it("primeira página permitida", () => {
    expect(firstAllowedRoute(can(["links.ver"]), ["/myreserves", "/links"])).toBe("/links");
    expect(firstAllowedRoute(can([]), ["/myreserves"])).toBe("/ajuda");
  });
});

describe("perfis", () => {
  it("lê do banco com tolerância", () => {
    expect(sanitizeProfile("x", { name: "  " })).toBeNull();
    expect(sanitizeProfile("x", { name: "Bar", color: "vermelho", permissions: ["links.editar", "nada"] })).toMatchObject({
      id: "x",
      name: "Bar",
      color: "#e6c56b",
      permissions: ["links.ver", "links.editar"],
    });
  });
  it("problemas do formulário", () => {
    expect(profileProblems({ id: "", name: "", permissions: [] }, [])).toHaveLength(2);
    expect(profileProblems({ id: "b", name: "atendimento", permissions: ["links.ver"] }, [{ id: "a", name: "Atendimento" }])).toEqual(["Já existe um perfil com esse nome."]);
    expect(profileProblems({ id: "a", name: "Atendimento", permissions: ["links.ver"] }, [{ id: "a", name: "Atendimento" }])).toEqual([]);
  });
  it("modelos já vêm normalizados", () => {
    for (const t of PROFILE_TEMPLATES) expect(t.permissions).toEqual(normalizePermissions(t.permissions));
  });
});

describe("começar no Lançar pedidos", () => {
  it("quem tem a marca (e pode lançar) entra direto no Lançar; os outros seguem o caminho de sempre", async () => {
    const { landingAfterLogin } = await import("../catalog");
    const has = (...keys: string[]) => (p: string) => keys.includes(p);
    expect(landingAfterLogin(has("pedidos.lancar", "pedidos.salao"))).toBe("/lancar");
    expect(landingAfterLogin(has("pedidos.salao"))).toBeNull();
    expect(landingAfterLogin(has("pedidos.lancar"))).toBeNull();
  });

  it("no menu, o Lançar vai para o topo para quem tem a marca", async () => {
    const { withLaunchFirst } = await import("../catalog");
    const pages = [{ path: "/myreserves" }, { path: "/pedidos" }, { path: "/lancar" }];
    expect(withLaunchFirst(pages, () => true).map((p) => p.path)).toEqual(["/lancar", "/myreserves", "/pedidos"]);
    expect(withLaunchFirst(pages, (p) => p !== "pedidos.salao").map((p) => p.path)).toEqual(["/myreserves", "/pedidos", "/lancar"]);
  });

  it("a marca depende de poder lançar", async () => {
    const { PERMISSION_SECTIONS } = await import("../catalog");
    const p = PERMISSION_SECTIONS.flatMap((s) => [...s.permissions]).find((x) => x.key === "pedidos.salao");
    expect(p).toMatchObject({ requires: "pedidos.lancar" });
  });
});

describe("começar no Lançar: só por perfil", () => {
  it("master e acesso total não começam no Lançar; perfil com a marca, sim", async () => {
    const { accessCan, landingAfterLogin } = await import("../catalog");
    expect(accessCan({ kind: "master" }, "pedidos.salao")).toBe(false);
    expect(accessCan({ kind: "total" }, "pedidos.salao")).toBe(false);
    expect(accessCan({ kind: "master" }, "pedidos.lancar")).toBe(true);
    const salao = { kind: "profile" as const, profileId: "p", name: "Salão", permissions: new Set(["pedidos.lancar", "pedidos.salao"] as const) };
    expect(accessCan(salao, "pedidos.salao")).toBe(true);
    expect(landingAfterLogin((p) => accessCan({ kind: "total" }, p))).toBeNull();
    expect(landingAfterLogin((p) => accessCan(salao, p))).toBe("/lancar");
  });
});

describe("marcas opcionais", () => {
  it("\"Marcar tudo\" deixa de fora o que é preferência (começar no Lançar)", async () => {
    const { MARK_ALL } = await import("../catalog");
    expect(MARK_ALL).not.toContain("pedidos.salao");
    expect(MARK_ALL).toContain("pedidos.lancar");
  });
});
