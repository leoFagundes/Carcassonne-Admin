import { describe, expect, it } from "vitest";
import {
  clientLocations,
  findHint,
  gameIdFromSearch,
  mapLinkFor,
  placeParts,
  publicPlan,
  publicShelves,
  startLevel,
  visibleShelves,
} from "../publicMap";
import type { ShelfContent } from "../shelves";
import type { FloorPlan, PlanElement } from "../types";

const el = (p: Partial<PlanElement> & Pick<PlanElement, "id">): PlanElement => ({ level: "t", kind: "gameshelf", x: 0, y: 0, w: 0.85, d: 0.45, rot: 0, ...p });

const PLAN: FloorPlan = {
  levelHeight: 3,
  levels: [
    { id: "m", name: "Mezanino", order: 1, bg: { url: "https://x/y.jpg", x: 0, y: 0, w: 10, h: 10, opacity: 0.5 } },
    { id: "t", name: "Térreo", order: 0 },
  ],
  elements: [
    el({ id: "room", kind: "room", label: "Salão", x: 0, y: 0, w: 20, d: 20 }),
    el({ id: "s1", x: 1 }),
    el({ id: "s2", x: 2, hidden: true }),
    el({ id: "s3", x: 3, label: "Estante da escada" }),
    el({ id: "t1", kind: "table", x: 5, label: "1" }),
    el({ id: "t2", kind: "table", x: 6, label: "2", hidden: true }),
    el({ id: "mt", kind: "table", level: "m", x: 1 }),
  ],
};

const game = (key: string, name: string, gameId?: string) => ({ key, name, ...(gameId ? { gameId } : {}) });
const CONTENTS = new Map<string, ShelfContent>([
  ["s1", { id: "s1", photo: { url: "u", path: "p" }, slots: { top: { games: [game("a", "Catan", "catan"), game("b", "Segredo", "secreto")], photo: { url: "u2", path: "p2" } } } }],
  ["s2", { id: "s2", slots: { top: { games: [game("c", "Catan", "catan")] } } }],
  ["s3", { id: "s3", slots: { top: { games: [game("d", "Jogo sem cadastro")] }, u1: { games: [game("e", "Catan", "catan")] } } }],
]);

describe("mapa dos clientes", () => {
  it("planta sem o que está escondido, sem fundos e com os andares em ordem", () => {
    const p = publicPlan(PLAN);
    expect(p.elements.map((e) => e.id)).toEqual(["room", "s1", "s3", "t1", "mt"]);
    expect(p.levels.map((l) => l.id)).toEqual(["t", "m"]);
    expect(p.levels.every((l) => !("bg" in l))).toBe(true);
    expect(PLAN.elements).toHaveLength(7); // não mexe na original
  });

  it("abre no andar com mais mesas", () => {
    expect(startLevel(PLAN)).toBe("t");
    expect(startLevel({ ...PLAN, elements: [] })).toBe("m");
  });

  it("armários: tira jogos escondidos e as fotos, mantém os sem cadastro", () => {
    const out = publicShelves(CONTENTS, new Set(["secreto"]));
    expect(out.get("s1")!.slots.top.games.map((g) => g.key)).toEqual(["a"]);
    expect(out.get("s1")!.photo).toBeUndefined();
    expect(out.get("s1")!.slots.top.photo).toBeUndefined();
    expect(out.get("s3")!.slots.top.games.map((g) => g.name)).toEqual(["Jogo sem cadastro"]);
  });

  it("onde está: ignora armários escondidos e mantém os nomes do admin", () => {
    const loc = clientLocations(PLAN, CONTENTS).get("catan")!;
    expect(loc.map((l) => l.shelfId)).toEqual(["s1", "s3"]);
    // s2 escondido ainda conta na numeração: s1 é o "Armário 1", s3 tem nome próprio
    expect(loc.map((l) => l.shelfName)).toEqual(["Armário 1", "Estante da escada"]);
    expect(clientLocations(PLAN, new Map([["s2", CONTENTS.get("s2")!]])).has("catan")).toBe(false);
    expect(visibleShelves(PLAN).map((s) => s.el.id)).toEqual(["s1", "s3"]);
  });

  it("dicas para achar: plaquinha e posição na fileira", () => {
    const contents = new Map(CONTENTS);
    contents.set("s3", { id: "s3", slots: { u1: { label: { kind: "custom", id: "c1" }, games: [game("x", "Azul", "azul"), game("e", "Catan", "catan"), game("y", "Dixit", "dixit")] } } });
    const loc = clientLocations(PLAN, contents).get("catan")!.find((l) => l.shelfId === "s3")!;
    const customs = [{ id: "c1", name: "Jogos para 2", color: "#e6c56b" }];
    expect(findHint(loc, PLAN, contents.get("s3"), customs, "catan")).toEqual({
      shelfName: "Estante da escada",
      where: "Salão (Térreo)",
      slotName: "Prateleira 1",
      sign: "Jogos para 2",
      position: { n: 2, total: 3 },
    });
    // Sem plaquinha nem outros jogos no espaço; um andar só
    const first = clientLocations(PLAN, CONTENTS).get("catan")![0];
    const one = new Map(CONTENTS);
    one.set("s1", { id: "s1", slots: { top: { games: [game("a", "Catan", "catan")] } } });
    expect(findHint(first, { levels: [PLAN.levels[1]] }, one.get("s1"), [], "catan")).toMatchObject({ where: "Salão", sign: null, position: null });
  });

  it("lugar em palavras (com o andar quando tem mais de um)", () => {
    const [first] = clientLocations(PLAN, CONTENTS).get("catan")!;
    expect(placeParts(first, PLAN)).toEqual(["Térreo", "Salão", "Armário 1", "Em cima"]);
    expect(placeParts(first, { levels: [PLAN.levels[1]] })).toEqual(["Salão", "Armário 1", "Em cima"]);
  });

  it("link e leitura do ?jogo=", () => {
    expect(mapLinkFor("ab c")).toBe("/salao?jogo=ab%20c");
    expect(gameIdFromSearch("?jogo=ab%20c")).toBe("ab c");
    expect(gameIdFromSearch("?jogo=")).toBeNull();
    expect(gameIdFromSearch("")).toBeNull();
    expect(gameIdFromSearch(`?jogo=${"x".repeat(81)}`)).toBeNull();
    expect(gameIdFromSearch("?jogo=a/b")).toBeNull();
  });
});
