import { describe, expect, it } from "vitest";
import { DEFAULT_FAB_OUTSIDE, fabLayout, fabOpenOrder, normalizeFabMode, normalizeFabOutside } from "./floatingButtons";

describe("normalizeFabMode", () => {
  it("sem escolha fica como hoje (separados)", () => {
    expect(normalizeFabMode(undefined)).toBe("separados");
    expect(normalizeFabMode("qualquer")).toBe("separados");
  });

  it("aceita agrupados", () => {
    expect(normalizeFabMode("agrupados")).toBe("agrupados");
  });
});

describe("normalizeFabOutside", () => {
  it("sem escolha: voltar ao topo e busca ficam fora", () => {
    expect(normalizeFabOutside(undefined)).toEqual(DEFAULT_FAB_OUTSIDE);
    expect(DEFAULT_FAB_OUTSIDE).toEqual(["top", "search"]);
  });

  it("guarda só botões conhecidos, sem repetir", () => {
    expect(normalizeFabOutside(["info", "xpto", "info", 3])).toEqual(["info"]);
  });

  it("lista vazia vale (tudo dentro)", () => {
    expect(normalizeFabOutside([])).toEqual([]);
  });
});

describe("fabLayout", () => {
  const all = ["top", "search", "music", "events", "review", "info"] as const;

  it("padrão: topo acima do botão de opções, busca abaixo, o resto dentro (mais perto primeiro)", () => {
    expect(fabLayout([...all], ["top", "search"])).toEqual({
      above: ["top"],
      inside: ["info", "review", "events", "music"],
      below: ["search"],
    });
  });

  it("busca dentro fica mais perto do botão de opções", () => {
    expect(fabLayout([...all], ["top"]).inside).toEqual(["search", "info", "review", "events", "music"]);
  });

  it("fora segue a ordem de sempre (de cima para baixo)", () => {
    expect(fabLayout([...all], ["info", "top", "music"]).above).toEqual(["top", "music", "info"]);
  });

  it("só sobra um dentro: sem botão de opções, ele fica fora", () => {
    expect(fabLayout(["top", "review", "info", "search"], ["top", "review", "search"])).toEqual({
      above: ["top", "review", "info"],
      inside: [],
      below: ["search"],
    });
  });

  it("ignora o que não existe na página (sem busca, sem música, sem eventos)", () => {
    expect(fabLayout(["top", "review", "info"], ["top", "search"])).toEqual({
      above: ["top"],
      inside: ["info", "review"],
      below: [],
    });
  });
});

describe("fabOpenOrder", () => {
  it("leque aberto mostra todos (dentro e fora), do mais perto do botão de opções para o mais longe", () => {
    expect(fabOpenOrder(["top", "search", "music", "events", "review", "info"])).toEqual(["search", "info", "review", "events", "music", "top"]);
  });

  it("só o que existe na página", () => {
    expect(fabOpenOrder(["info", "top", "review"])).toEqual(["info", "review", "top"]);
  });
});
