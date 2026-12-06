import { describe, expect, it } from "vitest";
import { ADMIN_PAGES, cleanAdminMenu, maintenancePage, orderedAdminPages, visibleAdminPages } from "../adminMenu";

const paths = (list: { path: string }[]) => list.map((p) => p.path);

describe("menu do admin", () => {
  it("sem configuração: ordem padrão, tudo visível, nada em manutenção", () => {
    expect(paths(orderedAdminPages(undefined))).toEqual(paths(ADMIN_PAGES));
    expect(paths(visibleAdminPages(null))).toEqual(paths(ADMIN_PAGES));
    expect(maintenancePage("/caixa", undefined)).toBeNull();
  });

  it("limpa caminhos desconhecidos, repetidos e nunca esconde Configurações", () => {
    expect(cleanAdminMenu({ order: ["/caixa", "/x", "/caixa"], hidden: ["/carcassonne", "/links", 3], maintenance: ["/carcassonne"] })).toEqual({
      order: ["/caixa"],
      hidden: ["/links"],
      maintenance: [],
    });
    expect(cleanAdminMenu("lixo")).toEqual({ order: [], hidden: [], maintenance: [] });
  });

  it("ordem salva vale; página nova entra perto de onde estaria no padrão", () => {
    // ordem salva antes de existir o Caixa (vinha depois do Aluguel)
    const order = paths(ADMIN_PAGES).filter((p) => p !== "/caixa").reverse();
    const result = paths(orderedAdminPages({ order }));
    expect(result).toHaveLength(ADMIN_PAGES.length);
    expect(result.indexOf("/caixa")).toBe(result.indexOf("/aluguel-admin") + 1);
    expect(result[0]).toBe("/carcassonne");
  });

  it("ocultos saem do menu", () => {
    expect(paths(visibleAdminPages({ hidden: ["/links", "/add"] }))).not.toContain("/links");
    expect(paths(visibleAdminPages({ hidden: ["/links", "/add"] }))).toHaveLength(ADMIN_PAGES.length - 2);
  });

  it("manutenção vale para a página e as subpáginas", () => {
    const config = { maintenance: ["/aluguel-admin"] };
    expect(maintenancePage("/aluguel-admin", config)?.label).toBe("Aluguel");
    expect(maintenancePage("/aluguel-admin/x", config)?.path).toBe("/aluguel-admin");
    expect(maintenancePage("/aluguel-admin-2", config)).toBeNull();
    expect(maintenancePage("/caixa", config)).toBeNull();
  });
});
