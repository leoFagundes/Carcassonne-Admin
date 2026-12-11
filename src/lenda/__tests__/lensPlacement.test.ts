import { describe, expect, it } from "vitest";
import { lensPlacement } from "../lensPlacement";

describe("lensPlacement", () => {
  it("no mouse, a lente fica em cima do ponteiro", () => {
    expect(lensPlacement({ x: 100, y: 50, w: 640, h: 270, touch: false }, 150)).toEqual({ cx: 100, cy: 50 });
  });

  it("no toque, com espaço, a lente fica acima do dedo", () => {
    const p = lensPlacement({ x: 300, y: 250, w: 640, h: 270, touch: true }, 120);
    expect(p.cx).toBe(300);
    expect(p.cy).toBeLessThan(250 - 60);
  });

  it("no toque, numa gravura baixa (celular), a lente vai para o lado e fica dentro dela", () => {
    const w = 330, h = 139, size = 120;
    for (const [x, y] of [[10, 5], [165, 70], [320, 130], [250, 0]]) {
      const p = lensPlacement({ x, y, w, h, touch: true }, size);
      // não tapa o dedo
      expect(Math.hypot(p.cx - x, p.cy - y)).toBeGreaterThan(size / 2);
      // não sai do papel (folga de 8 px)
      expect(p.cx - size / 2).toBeGreaterThanOrEqual(-8);
      expect(p.cx + size / 2).toBeLessThanOrEqual(w + 8);
      expect(p.cy - size / 2).toBeGreaterThanOrEqual(-8);
      expect(p.cy + size / 2).toBeLessThanOrEqual(h + 8);
    }
  });
});
