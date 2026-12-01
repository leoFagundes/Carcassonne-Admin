import { describe, expect, it } from "vitest";
import { customModelId, guessSize, sanitizeFurniture, sanitizeLibrary, sizeLabel } from "../furniture";

const URL = "https://firebasestorage.googleapis.com/v0/b/x/o/furniture-models%2Fa.glb?alt=media";
const base = { id: "m-1", name: "Sofá", category: "moveis", url: URL, path: "furniture-models/a.glb", w: 2, d: 0.9, h: 0.8, rot: 90 };

describe("móveis importados", () => {
  it("aceita um modelo válido e limpa o resto", () => {
    expect(sanitizeFurniture({ ...base, extra: 1, category: "nada", rot: 100 })).toEqual({ ...base, rot: 90 });
  });

  it("recusa links fora do Storage e caminhos fora da pasta", () => {
    expect(sanitizeFurniture({ ...base, url: "https://exemplo.com/a.glb" })).toBeNull();
    expect(sanitizeFurniture({ ...base, path: "outra/a.glb" })).toBeNull();
    expect(sanitizeFurniture({ ...base, name: "" })).toBeNull();
  });

  it("limita as medidas e guarda as imagens só com link e caminho", () => {
    const f = sanitizeFurniture({ ...base, w: 99, h: 0, top: URL, topPath: "furniture-models/t.png", thumb: URL })!;
    expect(f.w).toBe(12);
    expect(f.h).toBe(0.05);
    expect(f.top).toBe(URL);
    expect(f.thumb).toBeUndefined();
  });

  it("biblioteca sem repetidos", () => {
    expect(sanitizeLibrary({ list: [base, base, { id: "x" }] })).toHaveLength(1);
    expect(sanitizeLibrary(null)).toEqual([]);
  });

  it("acha a unidade do arquivo", () => {
    expect(guessSize({ w: 200, d: 90, h: 80 })).toEqual({ w: 2, d: 0.9, h: 0.8 }); // centímetros
    expect(guessSize({ w: 0.5, d: 0.5, h: 1 })).toEqual({ w: 0.5, d: 0.5, h: 1 }); // metros
    expect(guessSize({ w: 1800, d: 400, h: 900 })).toEqual({ w: 1.8, d: 0.4, h: 0.9 }); // milímetros
  });

  it("id do modelo e rótulo de medida", () => {
    expect(customModelId({ kind: "custom", variant: "m-1" })).toBe("m-1");
    expect(customModelId({ kind: "gameshelf", variant: "m-1" })).toBeNull();
    expect(sizeLabel({ w: 1.2, d: 0.45, h: 1.8 })).toBe("120 × 45 × 180 cm");
  });
});
