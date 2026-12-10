import { describe, expect, it } from "vitest";
import { ADMIN_PAGES, adminPageTitle, cleanAdminMenu, maintenancePage, orderedAdminPages, toggleMaintenance, visibleAdminPages } from "../adminMenu";

const paths = (list: { path: string }[]) => list.map((p) => p.path);

describe("menu do admin", () => {
  it("sem configuração: ordem padrão, tudo visível, só as páginas novas em manutenção", () => {
    expect(paths(orderedAdminPages(undefined))).toEqual(paths(ADMIN_PAGES));
    expect(paths(visibleAdminPages(null))).toEqual(paths(ADMIN_PAGES));
    expect(maintenancePage("/caixa", undefined)).toBeNull();
    expect(maintenancePage("/pedidos", undefined)?.label).toBe("Pedidos");
  });

  it("limpa caminhos desconhecidos, repetidos e nunca esconde Configurações", () => {
    expect(cleanAdminMenu({ order: ["/caixa", "/x", "/caixa"], hidden: ["/carcassonne", "/links", 3], maintenance: ["/carcassonne"] })).toEqual({
      order: ["/caixa"],
      hidden: ["/links"],
      maintenance: ["/pedidos", "/lancar", "/calculadora"],
      released: [],
    });
    expect(cleanAdminMenu("lixo")).toEqual({ order: [], hidden: [], maintenance: ["/pedidos", "/lancar", "/calculadora"], released: [] });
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

  it("página que nasce em manutenção: sai quando liberada e não volta sozinha", () => {
    const off = toggleMaintenance(undefined, "/pedidos");
    expect(off.maintenance).not.toContain("/pedidos");
    expect(off.released).toEqual(["/pedidos"]);
    expect(maintenancePage("/pedidos", off)).toBeNull();
    const on = toggleMaintenance(off, "/pedidos");
    expect(on.maintenance).toContain("/pedidos");
    expect(on.released).toEqual([]);
  });

  it("página comum: pôr e tirar da manutenção não mexe nas liberadas", () => {
    const on = toggleMaintenance(undefined, "/caixa");
    expect(on.maintenance).toEqual(["/pedidos", "/lancar", "/calculadora", "/caixa"]);
    expect(toggleMaintenance(on, "/caixa").maintenance).toEqual(["/pedidos", "/lancar", "/calculadora"]);
    expect(toggleMaintenance(on, "/caixa").released).toEqual([]);
  });
});

describe("adminPageTitle", () => {
  it("usa o nome do menu e o caminho mais específico", () => {
    expect(adminPageTitle("/pedidos")).toBe("Pedidos · Carcassonne");
    expect(adminPageTitle("/myreserves")).toBe("Reservas · Carcassonne");
    expect(adminPageTitle("/myreserves/freelancer")).toBe("Freelancers · Carcassonne");
    expect(adminPageTitle("/minha-conta")).toBe("Minha conta · Carcassonne");
    expect(adminPageTitle("/lenda")).toBe("A Lenda · Carcassonne");
    expect(adminPageTitle("/pedidosx")).toBe("Carcassonne Admin");
  });
});
