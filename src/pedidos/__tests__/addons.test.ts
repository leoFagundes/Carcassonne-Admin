import { describe, expect, it } from "vitest";
import { addonLabels, addonNames, addonOut, addonsCents, linkAddonList, MAX_ADDON_QTY, MAX_LINE_ADDONS, pickedQty, refreshAddons, setAddonQty, type Addon, type LaunchAddon } from "../addons";
import { sanitizeAddonLists } from "../config";

const bacon: LaunchAddon = { id: "b", label: "Bacon", priceCents: 500 };
const molho: LaunchAddon = { id: "m", label: "Molho extra", priceCents: 300, choices: ["Barbecue", "Alho"], choicesOut: ["Alho"] };

describe("extras com quantidade e opções", () => {
  it("mais de um do mesmo extra soma no preço e sai com a quantidade", () => {
    let l: Addon[] = setAddonQty([], bacon, 1);
    expect(l).toEqual([{ id: "b", label: "Bacon", priceCents: 500 }]);
    l = setAddonQty(l, bacon, 2);
    expect(pickedQty(l, "b")).toBe(2);
    expect(addonsCents(l)).toBe(1000);
    expect(addonLabels({ addons: l })).toEqual(["+ 2x Bacon"]);
    expect(setAddonQty(l, bacon, 0)).toEqual([]);
    expect(pickedQty(setAddonQty(l, bacon, 99), "b")).toBe(MAX_ADDON_QTY);
  });
  it("opções diferentes do mesmo extra contam separado e saem juntas", () => {
    const l = setAddonQty(setAddonQty([], molho, 1, "Barbecue"), molho, 2, "Alho");
    expect(addonsCents(l)).toBe(900);
    expect(addonLabels({ addons: l })).toEqual(["+ Molho extra: Barbecue, 2x Alho"]);
  });
  it("detalhe escrito: junto do extra quando é um só, à parte com mais de um", () => {
    const um = setAddonQty([], molho, 1);
    expect(addonLabels({ addons: um, addonNote: "pesto" })).toEqual(["+ Molho extra (pesto)"]);
    expect(addonLabels({ addons: setAddonQty(um, bacon, 1), addonNote: "pesto" })).toEqual(["+ Molho extra", "+ Bacon", "extras: pesto"]);
  });
  it("respeita o limite de extras na linha", () => {
    let l: Addon[] = [];
    for (let i = 0; i < MAX_LINE_ADDONS + 3; i++) l = setAddonQty(l, { id: `x${i}`, label: "X", priceCents: 1 }, 1);
    expect(l).toHaveLength(MAX_LINE_ADDONS);
  });
  it("opção em falta: avisa, e o Pedir de novo deixa de fora", () => {
    const l = setAddonQty(setAddonQty(setAddonQty([], molho, 1, "Barbecue"), molho, 1, "Alho"), bacon, 2);
    expect(addonOut(l, [molho, bacon])).toBe("Alho");
    expect(refreshAddons(l, [molho, { ...bacon, priceCents: 600 }])).toEqual([
      { id: "m", label: "Molho extra", priceCents: 300, choice: "Barbecue" },
      { id: "b", label: "Bacon", priceCents: 600, qty: 2 },
    ]);
  });
});

describe("listas de opções", () => {
  const items = [
    { id: "1", sale: { addons: [{ label: "Molho extra" }, { label: "Bacon" }] } },
    { id: "2", sale: { addons: [{ label: "molho extra ", listId: "L" }] } },
    { id: "3", sale: null },
  ];
  it("conta em quantos itens está cada extra", () => {
    expect(addonNames(items, "L")).toEqual([
      { label: "Molho extra", items: 2, linked: 1 },
      { label: "Bacon", items: 1, linked: 0 },
    ]);
  });
  it("liga e desliga pelo nome, só nos itens que mudam", () => {
    expect(linkAddonList(items, "Molho extra", "L", true)).toEqual({ "1": { addons: [{ label: "Molho extra", listId: "L" }, { label: "Bacon" }] } });
    expect(linkAddonList(items, "Molho extra", "L", false)).toEqual({ "2": { addons: [{ label: "molho extra " }] } });
  });
  it("limpa o que vem do banco", () => {
    const l = sanitizeAddonLists([{ id: "L", name: " Molhos ", options: ["Alho", "alho", "", 3, "Barbecue"] }, { id: "", name: "x", options: [] }, null]);
    expect(l).toEqual([{ id: "L", name: "Molhos", options: ["Alho", "Barbecue"] }]);
  });
});
