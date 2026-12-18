import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildInfoIndex, itemDetail } from "../itemDetail";
import { createHold, HOLD_MS } from "../hold";
import { MENU_PLACEHOLDER, illustrationSrc } from "@/utils/menuIllustrations";
import type { LaunchCombo, LaunchItem } from "../orders";

const item = (code: number, refId: string, optionId: string, name: string, extra: Partial<LaunchItem> = {}): LaunchItem => ({
  kind: "item",
  code,
  refId,
  optionId,
  name,
  priceCents: 1000,
  sector: "bar",
  addons: [],
  sides: [],
  sidesOut: [],
  soldOut: false,
  ...extra,
});

const catalog = {
  items: [
    { id: "batata", type: "Porções", subtype: "Fritas", description: "  Batata rústica com páprica.  ", image: "https://img/batata.jpg", observation: ["Serve 2 pessoas"], isVegan: true },
    { id: "chopp", type: "Cervejas", subtype: "", description: "", image: "", isVegan: false },
    { id: "pizza", type: "Pizzas", subtype: "Doces", description: "Chocolate" },
  ],
  combos: [{ id: "casal", description: "Para dividir" }],
  categories: [
    { name: "Porções", illustration: "porcao", subtypes: [{ name: "Fritas" }] },
    { name: "Pizzas", illustration: "pizza", subtypes: [{ name: "Doces", illustration: "sobremesa" }] },
    { name: "Cervejas", subtypes: [] },
  ],
};

describe("detalhes do item no Lançar (segurar o item)", () => {
  const index = buildInfoIndex(catalog);

  it("item com uma opção: foto, descrição sem espaços sobrando, observações, categoria e vegano", () => {
    const batata = item(214, "batata", "u", "Batata frita", { addons: [{ id: "a", label: "Bacon", priceCents: 600 }], sides: ["Cheddar", "Barbecue"], sidesOut: ["Barbecue"] });
    const d = itemDetail({ kind: "group", group: { itemId: "batata", name: "Batata frita", subtype: "Fritas", options: [batata] } }, index);
    expect(d.title).toBe("Batata frita");
    expect(d.photo).toBe("https://img/batata.jpg");
    expect(d.description).toBe("Batata rústica com páprica.");
    expect(d.notes).toEqual(["Serve 2 pessoas"]);
    expect(d.tags).toEqual(["Porções", "Fritas", "Vegano"]);
    expect(d.sides).toEqual([
      { label: "Cheddar", out: false },
      { label: "Barbecue", out: true },
    ]);
    expect(d.addons).toEqual([{ label: "Bacon", priceCents: 600 }]);
    expect(d.options).toEqual([{ entry: batata, label: "Batata frita", code: 214, priceCents: 1000, unavailable: null }]);
  });

  it("sem foto: usa a ilustração da subcategoria, senão a da categoria, senão a padrão", () => {
    const pizza = itemDetail({ kind: "group", group: { itemId: "pizza", name: "Pizza", subtype: "Doces", options: [item(1, "pizza", "g", "Pizza")] } }, index);
    expect(pizza.photo).toBeNull();
    expect(pizza.placeholder).toBe(illustrationSrc("sobremesa"));
    const chopp = itemDetail({ kind: "group", group: { itemId: "chopp", name: "Chopp", subtype: "", options: [item(2, "chopp", "300", "Chopp (300ml)")] } }, index);
    expect(chopp.placeholder).toBe(MENU_PLACEHOLDER);
    expect(chopp.tags).toEqual(["Cervejas"]);
  });

  it("vários tamanhos: cada um com o rótulo curto, código, preço e se está em falta", () => {
    const p300 = item(101, "chopp", "300", "Chopp (300ml)");
    const p500 = item(102, "chopp", "500", "Chopp (500ml)", { soldOut: true });
    const d = itemDetail({ kind: "group", group: { itemId: "chopp", name: "Chopp", subtype: "", options: [p300, p500] } }, index);
    expect(d.options.map((o) => [o.label, o.code, o.unavailable])).toEqual([
      ["300ml", 101, null],
      ["500ml", 102, "em falta"],
    ]);
  });

  it("aba Favoritos (grupo com id do item + tamanho) ainda acha a foto pelo item", () => {
    const d = itemDetail({ kind: "group", group: { itemId: "batata:u", name: "Batata frita", subtype: "", options: [item(214, "batata", "u", "Batata frita")] } }, index);
    expect(d.photo).toBe("https://img/batata.jpg");
  });

  it("item fora do cardápio aparece como indisponível", () => {
    const off = item(214, "batata", "u", "Batata frita", { soldOut: true, offMenu: true });
    const d = itemDetail({ kind: "group", group: { itemId: "batata", name: "Batata frita", subtype: "", options: [off] } }, index);
    expect(d.options[0].unavailable).toBe("indisponível");
  });

  it("item interno (sem cadastro no cardápio): só o que o Lançar sabe, com a imagem padrão", () => {
    const d = itemDetail({ kind: "group", group: { itemId: "extra:rolha", name: "Rolha", subtype: "", options: [item(990, "extra:rolha", "", "Rolha")] } }, index);
    expect(d).toMatchObject({ title: "Rolha", photo: null, placeholder: MENU_PLACEHOLDER, description: "", notes: [], tags: [] });
  });

  it("combo: descrição e o que vem em cada parte", () => {
    const casal: LaunchCombo = {
      kind: "combo",
      code: 900,
      refId: "casal",
      name: "Combo Casal",
      priceCents: 9000,
      slots: [
        { id: "s1", label: "Pizza", qty: 1, choices: [{ itemId: "pizza", optionId: "g", name: "Calabresa", sector: "cozinha" }, { itemId: "pizza", optionId: "m", name: "Margherita", sector: "cozinha" }] },
        { id: "s2", label: "Chopp", qty: 2, choices: [{ itemId: "chopp", optionId: "300", name: "Chopp (300ml)", sector: "bar" }] },
      ],
    };
    const d = itemDetail({ kind: "combo", combo: casal }, index);
    expect(d.title).toBe("Combo Casal");
    expect(d.description).toBe("Para dividir");
    expect(d.photo).toBeNull();
    expect(d.parts).toEqual([
      { label: "Pizza", choices: ["Calabresa", "Margherita"] },
      { label: "2x Chopp", choices: ["Chopp (300ml)"] },
    ]);
    expect(d.options).toEqual([{ entry: casal, label: "Combo Casal", code: 900, priceCents: 9000, unavailable: null }]);
    expect(itemDetail({ kind: "combo", combo: { ...casal, soldOut: true } }, index).options[0].unavailable).toBe("em falta");
  });
});

describe("segurar para ver os detalhes", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("segurar parado o tempo todo abre e engole o toque (não lança)", () => {
    const onHold = vi.fn();
    const h = createHold(onHold);
    h.down(10, 10);
    vi.advanceTimersByTime(HOLD_MS);
    expect(onHold).toHaveBeenCalledTimes(1);
    expect(h.up()).toBe(true);
    expect(h.takeClick()).toBe(true);
    expect(h.takeClick()).toBe(false);
  });

  it("toque rápido não abre e deixa o toque lançar", () => {
    const onHold = vi.fn();
    const h = createHold(onHold);
    h.down(10, 10);
    vi.advanceTimersByTime(HOLD_MS - 100);
    expect(h.up()).toBe(false);
    vi.advanceTimersByTime(1000);
    expect(onHold).not.toHaveBeenCalled();
    expect(h.takeClick()).toBe(false);
  });

  it("arrastar o dedo (rolar a lista) cancela; tremidinha pequena não", () => {
    const onHold = vi.fn();
    const h = createHold(onHold);
    h.down(10, 10);
    h.move(14, 13);
    vi.advanceTimersByTime(HOLD_MS);
    expect(onHold).toHaveBeenCalledTimes(1);

    const scroll = vi.fn();
    const s = createHold(scroll);
    s.down(10, 10);
    s.move(10, 30);
    vi.advanceTimersByTime(HOLD_MS * 2);
    expect(scroll).not.toHaveBeenCalled();
  });

  it("cancelar (dedo saiu, rolagem do navegador) não abre", () => {
    const onHold = vi.fn();
    const h = createHold(onHold);
    h.down(0, 0);
    h.cancel();
    vi.advanceTimersByTime(HOLD_MS * 2);
    expect(onHold).not.toHaveBeenCalled();
  });

  it("um novo toque depois de abrir volta a lançar normalmente", () => {
    const h = createHold(() => {});
    h.down(0, 0);
    vi.advanceTimersByTime(HOLD_MS);
    h.up();
    h.down(0, 0);
    expect(h.up()).toBe(false);
    expect(h.takeClick()).toBe(false);
  });
});
