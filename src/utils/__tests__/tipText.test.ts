import { describe, expect, it } from "vitest";
import { comboKeys, repeatsVisible, splitTip } from "../tipText";

describe("splitTip", () => {
  it("separa o atalho do fim", () => {
    expect(splitTip("Receber o que falta e fechar todas: R$ 292,61 (Ctrl+Shift+Enter)")).toEqual({
      text: "Receber o que falta e fechar todas: R$ 292,61",
      keys: ["Ctrl", "Shift", "Enter"],
    });
    expect(splitTip("Fechar (Esc)")).toEqual({ text: "Fechar", keys: ["Esc"] });
    expect(splitTip("Dia anterior (←)")).toEqual({ text: "Dia anterior", keys: ["←"] });
    expect(splitTip("Conta nova (+)")).toEqual({ text: "Conta nova", keys: ["+"] });
    expect(splitTip("Mês anterior (PageUp)").keys).toEqual(["PageUp"]);
  });
  it("atalho no meio do texto", () => {
    expect(splitTip("Situação da impressão (Alt+I) · programa desatualizado em 1 computador")).toEqual({
      text: "Situação da impressão · programa desatualizado em 1 computador",
      keys: ["Alt", "I"],
    });
  });
  it("só o atalho", () => expect(splitTip("Ctrl+Enter")).toEqual({ text: "", keys: ["Ctrl", "Enter"] }));
  it("atalho desligado some", () => expect(splitTip("Avulso (sem atalho)")).toEqual({ text: "Avulso", keys: [] }));
  it("parênteses que não são atalho ficam", () => {
    for (const t of ["Tirar do jogo (fica na Galeria)", "Conta 2 · 1003 (fechada)", "Cortesia (3)", "Meio a meio (G)", "Mapa em tela cheia", ""]) expect(splitTip(t)).toEqual({ text: t, keys: [] });
  });
});

it("comboKeys com a tecla +", () => {
  expect(comboKeys("Alt++")).toEqual(["Alt", "+"]);
  expect(comboKeys("+")).toEqual(["+"]);
  expect(comboKeys("Ctrl+Alt+Shift+F9")).toEqual(["Ctrl", "Alt", "Shift", "F9"]);
});

describe("repeatsVisible", () => {
  it("igual ou contida no que está escrito", () => {
    expect(repeatsVisible("Contas", "Contas")).toBe(true);
    expect(repeatsVisible("Descartar", "Descartar?")).toBe(true);
    expect(repeatsVisible("Ficha do cliente", "Ficha\n do\u00a0cliente  2")).toBe(true);
  });
  it("diz algo a mais, ou o item só tem ícone", () => {
    expect(repeatsVisible("Receber o que falta e fechar todas", "Fechar as 2")).toBe(false);
    expect(repeatsVisible("Fechar", "")).toBe(false);
    expect(repeatsVisible("Conta", "Contas")).toBe(false);
    expect(repeatsVisible("", "Contas")).toBe(false);
  });
});
