import { describe, expect, it } from "vitest";
import { cubicBezier, photoFlight } from "./photoFlight";

const card = { left: 20, top: 300, width: 100, height: 100 };
const hero = { left: 0, top: 400, width: 400, height: 240 };
const radii = { card: "6px", hero: "16px 16px 0px 0px" };
const linear = (t: number) => t;

/** Retângulo que a moldura ocupa na tela numa pose. */
function frameOnScreen(pose: { dx: number; dy: number; sx: number; sy: number }) {
  return {
    left: hero.left + pose.dx,
    top: hero.top + pose.dy,
    width: hero.width * pose.sx,
    height: hero.height * pose.sy,
  };
}

describe("photoFlight", () => {
  it("a foto fica do tamanho que cobre o topo do detalhe, centrada na moldura", () => {
    // Foto 4:3 num topo 400×240: cobre pela largura (400×300), sobra 30 em cima e embaixo
    const { image } = photoFlight({ card, hero, aspect: 4 / 3, radii });
    expect(image).toEqual({ left: 0, top: -30, width: 400, height: 300 });
  });

  it("no card, a moldura encolhe até o card e a foto compensa para manter o corte", () => {
    const flight = photoFlight({ card, hero, aspect: 4 / 3, radii });
    const pose = flight.poseAt(0);
    expect(pose.frame).toBe("translate(20px, -100px) scale(0.25, 0.4167)");
    // No card 100×100 a foto 4:3 cobre com 133,3×100 (escala 1/3 da foto desenhada)
    expect(pose.ix * pose.sx).toBeCloseTo(1 / 3, 6);
    expect(pose.iy * pose.sy).toBeCloseTo(1 / 3, 6);
    expect(pose.image).toBe("scale(1.3333, 0.8)");
  });

  it("no topo do detalhe, nada deslocado nem escalado", () => {
    const pose = photoFlight({ card, hero, aspect: 4 / 3, radii }).poseAt(1);
    expect(pose.frame).toBe("translate(0px, 0px) scale(1, 1)");
    expect(pose.image).toBe("scale(1, 1)");
  });

  it("durante o voo a moldura vai do card ao topo e a foto sempre cobre a moldura", () => {
    for (const aspect of [0.5, 1, 4 / 3, 3]) {
      const flight = photoFlight({ card, hero, aspect, radii });
      for (const e of [0, 0.25, 0.5, 0.75, 1]) {
        const pose = flight.poseAt(e);
        const box = frameOnScreen(pose);
        expect(box.left).toBeCloseTo(card.left + (hero.left - card.left) * e, 6);
        expect(box.width).toBeCloseTo(card.width + (hero.width - card.width) * e, 6);
        expect(box.height).toBeCloseTo(card.height + (hero.height - card.height) * e, 6);
        // Tamanho da foto na tela = desenhada × compensação × moldura
        expect(flight.image.width * pose.ix * pose.sx).toBeGreaterThanOrEqual(box.width - 1e-6);
        expect(flight.image.height * pose.iy * pose.sy).toBeGreaterThanOrEqual(box.height - 1e-6);
      }
    }
  });

  it("os quadros do voo seguem a curva, do card ao topo (e o contrário ao fechar)", () => {
    const flight = photoFlight({ card, hero, aspect: 4 / 3, radii });
    const toHero = flight.frames("toHero", linear, 4);
    expect(toHero.map((frame) => frame.offset)).toEqual([0, 0.25, 0.5, 0.75, 1]);
    expect(toHero[0].frame).toBe(flight.poseAt(0).frame);
    expect(toHero[2].image).toBe(flight.poseAt(0.5).image);
    expect(toHero[4].frame).toBe(flight.poseAt(1).frame);
    const toCard = flight.frames("toCard", (t) => t * t, 2);
    expect(toCard[0].frame).toBe(flight.poseAt(1).frame);
    expect(toCard[1].frame).toBe(flight.poseAt(0.75).frame);
    expect(toCard[2].frame).toBe(flight.poseAt(0).frame);
  });

  it("os cantos da moldura saem iguais aos do card e nunca menores que os do topo", () => {
    // Moldura no card: 0,25 × 0,4167. Cantos de 6px no card → 24px e 14,4px na moldura
    const { radius } = photoFlight({ card, hero, aspect: 4 / 3, radii });
    expect(radius).toBe("24px 24px 24px 24px / 16px 16px 14.4px 14.4px");
  });

  it("sem proporção conhecida (desenho SVG), usa a do topo do detalhe", () => {
    const { image } = photoFlight({ card, hero, aspect: null, radii });
    expect(image).toEqual({ left: 0, top: 0, width: 400, height: 240 });
  });
});

describe("cubicBezier", () => {
  it("começa em 0 e termina em 1", () => {
    const ease = cubicBezier(0.23, 1, 0.32, 1);
    expect(ease(0)).toBe(0);
    expect(ease(1)).toBe(1);
  });

  it("a curva reta não muda o tempo", () => {
    const ease = cubicBezier(0, 0, 1, 1);
    for (const t of [0.1, 0.5, 0.9]) expect(ease(t)).toBeCloseTo(t, 4);
  });

  it("segue a curva do CSS (ease-in-out na metade dá metade)", () => {
    expect(cubicBezier(0.42, 0, 0.58, 1)(0.5)).toBeCloseTo(0.5, 4);
    // power4.out já está quase no fim na metade do tempo
    expect(cubicBezier(0.23, 1, 0.32, 1)(0.5)).toBeGreaterThan(0.9);
  });
});
