import { describe, expect, it } from "vitest";
import { controlsHelp } from "../controlsHelp";

describe("controlsHelp", () => {
  it("no toque: só as instruções de toque", () => {
    const rows = controlsHelp(true);
    expect(rows.map((r) => r.what)).toEqual(["Girar a vista", "Andar pelo mapa", "Aproximar e afastar", "Ir até um ponto", "Voltar ao começo"]);
    expect(rows[0].how).toBe("arrastar com um dedo");
    expect(rows.some((r) => /Mouse|Teclado/.test(r.how))).toBe(false);
  });

  it("com mouse: mouse e teclado, sem o toque", () => {
    const rows = controlsHelp(false);
    expect(rows[0].how).toBe("Mouse: arrastar com o botão esquerdo · Teclado: Q e E");
    expect(rows[2].how).toBe("Mouse: rodinha do mouse (vai na direção do ponteiro)");
    expect(rows.some((r) => /Toque/.test(r.how))).toBe(false);
  });
});
