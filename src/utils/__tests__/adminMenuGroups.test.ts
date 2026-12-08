import { describe, expect, it } from "vitest";
import {
  ADMIN_PAGES,
  addMenuGroup,
  DEFAULT_MENU_GROUPS,
  menuGroups,
  moveMenuGroup,
  moveMenuPage,
  orderedAdminPages,
  removeMenuGroup,
  sidebarSections,
  type AdminMenuGroup,
} from "../adminMenu";

const flat = (groups: AdminMenuGroup[]) => groups.flatMap((g) => g.paths);

describe("categorias do menu", () => {
  it("sem categorias salvas: as do padrão, com todas as páginas uma vez só", () => {
    const groups = menuGroups(undefined);
    expect(groups.map((g) => g.id)).toEqual(DEFAULT_MENU_GROUPS.map((g) => g.id));
    expect(flat(groups).sort()).toEqual(ADMIN_PAGES.map((p) => p.path).sort());
    expect(groups.every((g) => g.collapsible && g.startOpen)).toBe(true);
  });

  it("sem categorias salvas, a ordem antiga vale dentro de cada categoria", () => {
    const groups = menuGroups({ order: ["/mapa", "/myreserves"] });
    const dia = groups.find((g) => g.id === "dia-a-dia")!;
    expect(dia.paths.indexOf("/mapa")).toBeLessThan(dia.paths.indexOf("/myreserves"));
  });

  it("limpa o que vem do banco: página repetida, desconhecida, nome vazio e id inválido", () => {
    const groups = menuGroups({
      groups: [
        { id: "a", name: "  Salão ", paths: ["/myreserves", "/x", "/myreserves"], collapsible: false, startOpen: false },
        { id: "b", name: "", paths: ["/myreserves", "/caixa"] },
        { id: "a", name: "Repetida", paths: ["/links"] },
        { id: "Com Espaço", name: "Ruim", paths: ["/menu"] },
        "lixo",
      ],
    } as never);
    expect(groups.map((g) => g.id)).toEqual(["a", "b"]);
    expect(groups[0]).toMatchObject({ name: "Salão", paths: ["/myreserves"], collapsible: false, startOpen: false });
    expect(groups[1].name).toBe("Sem nome");
    expect(groups[1].paths[0]).toBe("/caixa");
    // as que sobraram entram em alguma categoria
    expect(flat(groups).sort()).toEqual(ADMIN_PAGES.map((p) => p.path).sort());
  });

  it("página nova (fora de todas as categorias salvas) entra na última", () => {
    const groups = menuGroups({ groups: [{ id: "a", name: "A", paths: ["/myreserves"] }, { id: "b", name: "B", paths: ["/carcassonne"] }] });
    expect(groups[1].paths[0]).toBe("/carcassonne");
    expect(groups[1].paths).toContain("/caixa");
    expect(groups[0].paths).toEqual(["/myreserves"]);
  });

  it("com categorias, a ordem das páginas (para o primeiro destino liberado) segue as categorias", () => {
    const config = { groups: [{ id: "a", name: "A", paths: ["/carcassonne", "/links"] }] };
    expect(orderedAdminPages(config).slice(0, 2).map((p) => p.path)).toEqual(["/carcassonne", "/links"]);
  });
});

describe("barra lateral por permissão", () => {
  const config = {
    groups: [
      { id: "dia", name: "Dia a dia", paths: ["/myreserves", "/lancar", "/caixa"] },
      { id: "site", name: "Site", paths: ["/menu", "/links"] },
      { id: "adm", name: "Administração", paths: ["/usuarios", "/carcassonne"] },
    ],
    hidden: ["/links"],
  };

  it("some a categoria sem nenhuma página liberada e os ocultos", () => {
    const s = sidebarSections(config, (p) => ["/myreserves", "/lancar", "/caixa", "/menu", "/links"].includes(p), false);
    expect(s.top).toEqual([]);
    expect(s.groups.map((g) => g.group.id)).toEqual(["dia", "site"]);
    expect(s.groups[1].pages.map((p) => p.path)).toEqual(["/menu"]);
  });

  it("uma categoria só: sem cabeçalho (as páginas vão para o topo)", () => {
    const s = sidebarSections(config, (p) => p === "/myreserves" || p === "/caixa", false);
    expect(s.groups).toEqual([]);
    expect(s.top.map((p) => p.path)).toEqual(["/myreserves", "/caixa"]);
  });

  it("quem começa no Lançar: Lançar fica no topo, fora das categorias", () => {
    const s = sidebarSections(config, (p) => ["/myreserves", "/lancar", "/caixa", "/menu"].includes(p), true);
    expect(s.top.map((p) => p.path)).toEqual(["/lancar"]);
    expect(s.groups[0].pages.map((p) => p.path)).toEqual(["/myreserves", "/caixa"]);
  });
});

describe("editar categorias", () => {
  const base: AdminMenuGroup[] = [
    { id: "a", name: "A", paths: ["/myreserves", "/caixa"], collapsible: true, startOpen: true },
    { id: "b", name: "B", paths: ["/menu"], collapsible: true, startOpen: true },
  ];

  it("subir e descer dentro da categoria; na ponta, passa para a vizinha", () => {
    expect(moveMenuPage(base, "/caixa", -1)[0].paths).toEqual(["/caixa", "/myreserves"]);
    const down = moveMenuPage(base, "/caixa", 1);
    expect(down[0].paths).toEqual(["/myreserves"]);
    expect(down[1].paths).toEqual(["/caixa", "/menu"]);
    const up = moveMenuPage(base, "/menu", -1);
    expect(up[0].paths).toEqual(["/myreserves", "/caixa", "/menu"]);
    expect(up[1].paths).toEqual([]);
    expect(moveMenuPage(base, "/myreserves", -1)).toEqual(base);
  });

  it("mover categoria, criar e apagar (as páginas vão para a vizinha)", () => {
    expect(moveMenuGroup(base, "b", -1).map((g) => g.id)).toEqual(["b", "a"]);
    const added = addMenuGroup(base, "Nova");
    expect(added).toHaveLength(3);
    expect(added[2]).toMatchObject({ name: "Nova", paths: [], collapsible: true, startOpen: true });
    expect(new Set(added.map((g) => g.id)).size).toBe(3);
    const removed = removeMenuGroup(base, "b");
    expect(removed.map((g) => g.id)).toEqual(["a"]);
    expect(removed[0].paths).toEqual(["/myreserves", "/caixa", "/menu"]);
    expect(removeMenuGroup(removeMenuGroup(base, "b"), "a")).toHaveLength(1);
    expect(removeMenuGroup(base, "a")[0].paths).toEqual(["/myreserves", "/caixa", "/menu"]);
  });
});
