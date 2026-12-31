import { describe, expect, it } from "vitest";
import { MODAL_COLORS, modalColorOf, modalColorVars } from "../modalColors";

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (over: string, under: string, a: number) => rgb(over).map((c, i) => c * a + rgb(under)[i] * (1 - a));
const lum = (c: number[]) => {
  const [r, g, b] = c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: number[], b: number[]) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

describe("cor das janelas do admin", () => {
  it("nove opções, sem repetir, e a primeira é a original", () => {
    expect(MODAL_COLORS).toHaveLength(9);
    expect(new Set(MODAL_COLORS.map((c) => c.id)).size).toBe(9);
    expect(MODAL_COLORS[0].id).toBe("hoje");
  });
  it("cor desconhecida ou vazia volta para a original", () => {
    expect(modalColorOf(undefined).id).toBe("hoje");
    expect(modalColorOf("roxo").id).toBe("hoje");
    expect(modalColorOf("mogno").id).toBe("mogno");
  });
  it("quem usava uma cor que saiu da lista fica com a mais parecida", () => {
    expect(["feltro", "vinho", "noite", "preto"].map((id) => modalColorOf(id).id)).toEqual(["bronze", "mogno", "ebano", "ebano"]);
  });
  it("só tons quentes (mais vermelho que azul) ou o cinza neutro: nada de verde ou azul", () => {
    for (const c of MODAL_COLORS.filter((x) => x.id !== "carvao")) {
      const [r, g, b] = rgb(c.bg);
      expect(r >= g && g >= b, c.id).toBe(true);
    }
  });
  it("texto apagado (60%), títulos e botão dourados continuam fáceis de ler em todas", () => {
    for (const c of MODAL_COLORS)
      for (const under of [c.bg, c.input]) {
        expect(contrast(mix(c.ink, under, 0.6), rgb(under)), `${c.id} texto em ${under}`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(rgb("#e6c56b"), rgb(under)), `${c.id} dourado em ${under}`).toBeGreaterThanOrEqual(7);
      }
  });
  it("vira as variáveis do CSS", () => {
    expect(modalColorVars(modalColorOf("mogno"))["--modal-bg"]).toBe("#28170f");
  });
});
