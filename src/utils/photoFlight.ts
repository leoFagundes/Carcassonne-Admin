/**
 * Voo da foto entre o card e o topo do detalhe, só com `transform`.
 *
 * Uma moldura do tamanho do topo (cantos arredondados, `overflow: hidden`)
 * encolhe até o card com escala; a foto dentro dela recebe a escala inversa,
 * para manter o mesmo corte de `object-fit: cover`. Tudo é desenhado uma vez,
 * no tamanho final, e a placa de vídeo só move e escala — nem o recorte é
 * recalculado a cada quadro (o `clip-path` animado roda no processador e, em
 * celular fraco, ficava para trás da foto).
 *
 * Moldura e foto andam juntas em quadros calculados aqui (um a cada ~25 ms),
 * com a curva já aplicada: assim a compensação bate em todo o caminho.
 */

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export type Ease = (t: number) => number;

export interface FlightPose {
  /** Deslocamento e escala da moldura (origem no canto de cima, à esquerda). */
  dx: number;
  dy: number;
  sx: number;
  sy: number;
  /** Escala da foto dentro da moldura (origem no centro dela). */
  ix: number;
  iy: number;
  /** `transform` da moldura. */
  frame: string;
  /** `transform` da foto. */
  image: string;
}

export interface FlightKeyframe {
  offset: number;
  frame: string;
  image: string;
}

export interface PhotoFlight {
  /** Onde a foto é desenhada dentro da moldura: cobrindo o topo, centrada. */
  image: Rect;
  /** `border-radius` da moldura (em coordenadas do topo). */
  radius: string;
  /** Pose no ponto `progress` do caminho (0 = card, 1 = topo). */
  poseAt: (progress: number) => FlightPose;
  /** Quadros do voo, já com a curva aplicada. */
  frames: (direction: "toHero" | "toCard", ease: Ease, steps: number) => FlightKeyframe[];
}

/** Largura que cobre a caixa inteira (como `object-fit: cover`). */
function coverWidth(box: { width: number; height: number }, aspect: number) {
  return Math.max(box.width, box.height * aspect);
}

const round = (value: number, digits: number) => Number(value.toFixed(digits)) + 0;

/** Cantos de um `border-radius` ("6px", "16px 16px 0px 0px") em px, na ordem do CSS. */
function corners(radius: string): [number, number, number, number] {
  const values = radius
    .trim()
    .split(/\s+/)
    .map((part) => Number.parseFloat(part) || 0);
  const [a = 0, b = a, c = a, d = b] = values;
  return [a, b, c, d];
}

export function photoFlight({
  card,
  hero,
  aspect,
  radii,
}: {
  card: Rect;
  hero: Rect;
  /** Largura ÷ altura da foto; sem ela (desenho SVG), usa a do topo. */
  aspect: number | null;
  radii: { card: string; hero: string };
}): PhotoFlight {
  const ratio = aspect && Number.isFinite(aspect) && aspect > 0 ? aspect : hero.width / hero.height;
  const width = coverWidth(hero, ratio);
  const height = width / ratio;

  const poseAt = (progress: number): FlightPose => {
    const lerp = (a: number, b: number) => a + (b - a) * progress;
    const box = {
      left: lerp(card.left, hero.left),
      top: lerp(card.top, hero.top),
      width: lerp(card.width, hero.width),
      height: lerp(card.height, hero.height),
    };
    const sx = box.width / hero.width;
    const sy = box.height / hero.height;
    const dx = box.left - hero.left;
    const dy = box.top - hero.top;
    // Escala da foto na tela (cobrindo a moldura), dividida pela da moldura
    const cover = coverWidth(box, ratio) / width;
    const ix = cover / sx;
    const iy = cover / sy;
    return {
      dx,
      dy,
      sx,
      sy,
      ix,
      iy,
      frame: `translate(${round(dx, 2)}px, ${round(dy, 2)}px) scale(${round(sx, 4)}, ${round(sy, 4)})`,
      image: `scale(${round(ix, 4)}, ${round(iy, 4)})`,
    };
  };

  // Cantos: no card ficam iguais aos dele; no topo, nunca menores que os do
  // detalhe (a foto do painel já está por baixo quando a cópia pousa)
  const atCard = poseAt(0);
  const cardCorners = corners(radii.card);
  const heroCorners = corners(radii.hero);
  const cornerX = cardCorners.map((r, i) => round(Math.max(r / atCard.sx, heroCorners[i]), 2));
  const cornerY = cardCorners.map((r, i) => round(Math.max(r / atCard.sy, heroCorners[i]), 2));
  const radius = `${cornerX.map((r) => `${r}px`).join(" ")} / ${cornerY.map((r) => `${r}px`).join(" ")}`;

  const frames: PhotoFlight["frames"] = (direction, ease, steps) =>
    Array.from({ length: steps + 1 }, (_, index) => {
      const offset = index / steps;
      const eased = ease(offset);
      const pose = poseAt(direction === "toHero" ? eased : 1 - eased);
      return { offset, frame: pose.frame, image: pose.image };
    });

  return {
    image: {
      left: (hero.width - width) / 2,
      top: (hero.height - height) / 2,
      width,
      height,
    },
    radius,
    poseAt,
    frames,
  };
}

/**
 * Curva `cubic-bezier(x1, y1, x2, y2)` do CSS como função do tempo (0–1),
 * para calcular os quadros do voo com a mesma curva das outras animações.
 */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): Ease {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sampleX = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sampleY = (t: number) => ((ay * t + by) * t + cy) * t;
  const slopeX = (t: number) => (3 * ax * t + 2 * bx) * t + cx;

  const solve = (x: number) => {
    // Newton primeiro; se a inclinação some, divide o intervalo ao meio
    let t = x;
    for (let i = 0; i < 8; i++) {
      const error = sampleX(t) - x;
      if (Math.abs(error) < 1e-6) return t;
      const slope = slopeX(t);
      if (Math.abs(slope) < 1e-6) break;
      t -= error / slope;
    }
    let low = 0;
    let high = 1;
    t = x;
    for (let i = 0; i < 30; i++) {
      const value = sampleX(t);
      if (Math.abs(value - x) < 1e-6) return t;
      if (value < x) low = t;
      else high = t;
      t = (low + high) / 2;
    }
    return t;
  };

  return (time) => {
    if (time <= 0) return 0;
    if (time >= 1) return 1;
    return sampleY(solve(time));
  };
}
