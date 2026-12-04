import { describe, expect, it } from "vitest";
import {
  QUICK_FILTERS,
  allQuickOptions,
  fitQuickLabel,
  passesQuick,
  quickFiltersOf,
  sanitizeCustomQuick,
  sortRentalGames,
  suggestQuickLabel,
  timesRented,
} from "../catalogSort";

const opt = (...ids: string[]) => allQuickOptions().filter((o) => ids.includes(o.id));

const games = [
  { id: "a", name: "Azul", timesRented: 2, price: 30 },
  { id: "b", name: "Bang", timesRented: 0, price: 20 },
  { id: "c", name: "Catan", timesRented: 5, price: 50 },
  { id: "d", name: "Dixit", price: 40 },
  { id: "e", name: "Everdell", timesRented: 2, price: 60 },
];
const price = (g: (typeof games)[number]) => g.price;
const ids = (list: { id: string }[]) => list.map((g) => g.id).join("");
const on = { searching: false, popularityOn: true };

describe("ordem do catálogo do aluguel", () => {
  it("padrão: mais pedidos primeiro; empate e quem nunca foi alugado por nome", () => {
    expect(ids(sortRentalGames(games, "default", price, on))).toBe("caebd");
  });

  it("padrão com a opção do admin desligada: alfabética", () => {
    expect(ids(sortRentalGames(games, "default", price, { ...on, popularityOn: false }))).toBe("abcde");
  });

  it("nome e preço (escolhas do cliente)", () => {
    expect(ids(sortRentalGames(games, "name", price, on))).toBe("abcde");
    expect(ids(sortRentalGames(games, "price_asc", price, on))).toBe("badce");
    expect(ids(sortRentalGames(games, "price_desc", price, on))).toBe("ecdab");
  });

  it("com busca, mantém a ordem de relevância", () => {
    expect(ids(sortRentalGames(games, "default", price, { ...on, searching: true }))).toBe("abcde");
  });

  it("contagem inválida vale 0", () => {
    expect(timesRented({ timesRented: -3 })).toBe(0);
    expect(timesRented({ timesRented: Number.NaN })).toBe(0);
    expect(timesRented({})).toBe(0);
    expect(timesRented({ timesRented: 4.7 })).toBe(4);
  });

  it("atalhos de filtro padrão", () => {
    const game = { minPlayers: 2, maxPlayers: 4, playTime: 30, difficulty: "Leve", types: ["Família"] };
    const free = { availability: { state: "available" as const }, onSale: false, price: 30 };
    expect(passesQuick(game, opt("two", "quick", "light", "available"), free)).toBe(true);
    expect(passesQuick(game, opt("group"), free)).toBe(false);
    expect(passesQuick(game, opt("promo"), free)).toBe(false);
    expect(passesQuick(game, opt("available"), { ...free, availability: { state: "rented" } })).toBe(false);
  });
});

const optionIds = (list: { id: string }[]) => list.map((o) => o.id);
const coop = { id: "c-coop", label: "Cooperativos", rules: [{ kind: "type", values: ["Cooperativo"] }] };

describe("atalhos escolhidos e criados pelo pub", () => {
  it("sem escolha salva, todos (os padrão e os criados)", () => {
    expect(optionIds(quickFiltersOf(undefined))).toEqual(QUICK_FILTERS.map((o) => o.id));
    expect(optionIds(quickFiltersOf({ customQuickFilters: [coop] }))).toEqual([...QUICK_FILTERS.map((o) => o.id), "c-coop"]);
  });

  it("só os ligados, na ordem escolhida pelo pub, sem repetir nem inventar", () => {
    expect(optionIds(quickFiltersOf({ quickFilters: ["c-coop", "light", "two", "two", "xyz"], customQuickFilters: [coop] }))).toEqual([
      "c-coop",
      "light",
      "two",
    ]);
    expect(quickFiltersOf({ quickFilters: [] })).toEqual([]);
  });

  const game = { id: "g1", minPlayers: 2, maxPlayers: 6, playTime: 45, difficulty: "Médio", types: ["Cooperativo", "Família"] };
  const extra = { availability: { state: "available" as const }, onSale: false, price: 40, now: Date.UTC(2026, 11, 10) };
  const make = (...rules: unknown[]) => allQuickOptions({ customQuickFilters: [{ id: "c-x", label: "x", rules }] }).filter((o) => o.custom);

  it("cada condição filtra o que promete", () => {
    expect(passesQuick(game, make({ kind: "type", values: ["Blefe", "Família"] }), extra)).toBe(true);
    expect(passesQuick(game, make({ kind: "type", values: ["Blefe"] }), extra)).toBe(false);
    expect(passesQuick(game, make({ kind: "players", value: 6 }), extra)).toBe(true);
    expect(passesQuick(game, make({ kind: "players", value: 7 }), extra)).toBe(false);
    expect(passesQuick(game, make({ kind: "groupMin", value: 6 }), extra)).toBe(true);
    expect(passesQuick(game, make({ kind: "groupMin", value: 8 }), extra)).toBe(false);
    expect(passesQuick(game, make({ kind: "maxTime", value: 30 }), extra)).toBe(false);
    expect(passesQuick(game, make({ kind: "minTime", value: 45 }), extra)).toBe(true);
    expect(passesQuick(game, make({ kind: "minTime", value: 60 }), extra)).toBe(false);
    expect(passesQuick(game, make({ kind: "difficulty", values: ["Leve", "Médio"] }), extra)).toBe(true);
    expect(passesQuick(game, make({ kind: "maxPrice", value: 39 }), extra)).toBe(false);
    expect(passesQuick(game, make({ kind: "games", values: ["g1", "g9"] }), extra)).toBe(true);
    expect(passesQuick({ ...game, id: "g2" }, make({ kind: "games", values: ["g1"] }), extra)).toBe(false);
    expect(passesQuick(game, make({ kind: "promo" }), extra)).toBe(false);
    expect(passesQuick(game, make({ kind: "available" }), { ...extra, availability: { state: "rented" } })).toBe(false);
  });

  it("novidade: cadastrado nos últimos N dias (sem data, não entra)", () => {
    const tenDaysAgo = { seconds: (extra.now - 10 * 86_400_000) / 1000 };
    expect(passesQuick({ ...game, createdAt: tenDaysAgo }, make({ kind: "new", value: 30 }), extra)).toBe(true);
    expect(passesQuick({ ...game, createdAt: tenDaysAgo }, make({ kind: "new", value: 7 }), extra)).toBe(false);
    expect(passesQuick(game, make({ kind: "new", value: 30 }), extra)).toBe(false);
  });

  it("várias condições: o jogo precisa passar em todas", () => {
    const combo = make({ kind: "type", values: ["Cooperativo"] }, { kind: "maxTime", value: 60 }, { kind: "players", value: 4 });
    expect(passesQuick(game, combo, extra)).toBe(true);
    expect(passesQuick({ ...game, playTime: 90 }, combo, extra)).toBe(false);
  });

  it("limpa o que veio do banco: condição inválida sai, repetida fica a primeira, sem condição o atalho some", () => {
    const [clean] = sanitizeCustomQuick([
      {
        id: "c-a",
        label: "",
        icon: "crown",
        rules: [
          { kind: "players", value: 6 },
          { kind: "players", value: 3 },
          { kind: "maxTime", value: 9999 },
          { kind: "inventado" },
          { kind: "type", values: ["  Blefe ", "Blefe", 3] },
        ],
      },
    ]);
    expect(clean).toEqual({
      id: "c-a",
      label: "Para 6 · Blefe",
      icon: "crown",
      rules: [
        { kind: "players", value: 6 },
        { kind: "type", values: ["Blefe"] },
      ],
    });
    expect(sanitizeCustomQuick([{ id: "c-b", label: "x", rules: [{ kind: "games", values: [] }] }])).toEqual([]);
    expect(sanitizeCustomQuick([{ id: "sem-prefixo", label: "x", rules: [{ kind: "promo" }] }])).toEqual([]);
    expect(sanitizeCustomQuick([{ id: "c-i", label: "x", icon: "inventado", rules: [{ kind: "promo" }] }])[0].icon).toBeUndefined();
  });

  it("aceita o formato antigo (uma condição só: kind + value)", () => {
    expect(
      sanitizeCustomQuick([
        { id: "c-old", label: "Coop", kind: "type", value: "Cooperativo" },
        { id: "c-old2", label: "", kind: "maxTime", value: 120 },
      ]),
    ).toEqual([
      { id: "c-old", label: "Coop", rules: [{ kind: "type", values: ["Cooperativo"] }] },
      { id: "c-old2", label: "Até 2h", rules: [{ kind: "maxTime", value: 120 }] },
    ]);
  });

  it("nomes sugeridos e corte de nome comprido", () => {
    expect(suggestQuickLabel([{ kind: "maxPrice", value: 25 }])).toBe("Até R$ 25");
    expect(suggestQuickLabel([{ kind: "games", values: ["a"] }])).toBe("Escolhas da casa");
    expect(suggestQuickLabel([{ kind: "minTime", value: 90 }, { kind: "groupMin", value: 5 }])).toBe("90 min ou mais · Para 5 ou…");
    expect(fitQuickLabel("Alocação de Trabalhadores")).toBe("Alocação de Trabalhadores");
    expect(fitQuickLabel("Construção de Baralho e Alocação")).toBe("Construção de Baralho e…");
    expect(fitQuickLabel("  Party   game ")).toBe("Party game");
  });
});
