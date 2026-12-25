import { describe, expect, it } from "vitest";
import { photoFlight, parseTransform } from "./photoFlight";

const viewport = { width: 400, height: 800 };
const card = { left: 20, top: 300, width: 100, height: 100 };
const hero = { left: 0, top: 400, width: 400, height: 240 };
const radii = { card: "6px", hero: "16px 16px 0px 0px" };

describe("photoFlight", () => {
  it("a foto fica do tamanho que cobre o topo do detalhe, centrada nele", () => {
    // Foto 4:3 num topo 400×240: cobre pela largura (400×300), sobra em cima e embaixo
    const { image } = photoFlight({ card, hero, aspect: 4 / 3, viewport, radii });
    expect(image).toEqual({ left: 0, top: 370, width: 400, height: 300 });
  });

  it("no card, a foto aparece com o mesmo corte do card (cover no quadrado)", () => {
    // No card 100×100 a foto 4:3 cobre com 133,3×100: escala 133,3/400
    const { atCard } = photoFlight({ card, hero, aspect: 4 / 3, viewport, radii });
    const t = parseTransform(atCard.image);
    expect(t.scale).toBeCloseTo(133.333 / 400, 4);
    // Centro da foto vai do centro do topo (200, 520) ao centro do card (70, 350)
    expect(t.x).toBeCloseTo(-130, 6);
    expect(t.y).toBeCloseTo(-170, 6);
  });

  it("no topo do detalhe, a foto fica sem deslocamento nem escala", () => {
    const { atHero } = photoFlight({ card, hero, aspect: 4 / 3, viewport, radii });
    expect(atHero.image).toBe("translate(0px, 0px) scale(1)");
    expect(atHero.plate).toBe("translate(0px, 0px) scale(1, 1)");
  });

  it("o recorte vai do card ao topo, com os cantos de cada um", () => {
    const { atCard, atHero } = photoFlight({ card, hero, aspect: 4 / 3, viewport, radii });
    expect(atCard.clip).toBe("inset(300px 280px 400px 20px round 6px)");
    expect(atHero.clip).toBe("inset(400px 0px 160px 0px round 16px 16px 0px 0px)");
  });

  it("degradê e fundo encolhem do topo para o tamanho do card", () => {
    const { atCard } = photoFlight({ card, hero, aspect: 4 / 3, viewport, radii });
    expect(atCard.plate).toBe("translate(20px, -100px) scale(0.25, 0.4166666666666667)");
  });

  it("a foto sempre cobre o recorte durante o voo", () => {
    for (const aspect of [0.5, 1, 4 / 3, 3]) {
      const f = photoFlight({ card, hero, aspect, viewport, radii });
      const start = parseTransform(f.atCard.image);
      for (const p of [0, 0.25, 0.5, 0.75, 1]) {
        const scale = start.scale + (1 - start.scale) * p;
        const clipW = card.width + (hero.width - card.width) * p;
        const clipH = card.height + (hero.height - card.height) * p;
        expect(f.image.width * scale).toBeGreaterThanOrEqual(clipW - 1e-6);
        expect(f.image.height * scale).toBeGreaterThanOrEqual(clipH - 1e-6);
      }
    }
  });

  it("sem proporção conhecida (desenho SVG), usa a do topo do detalhe", () => {
    const { image } = photoFlight({ card, hero, aspect: null, viewport, radii });
    expect(image).toEqual(hero);
  });
});
