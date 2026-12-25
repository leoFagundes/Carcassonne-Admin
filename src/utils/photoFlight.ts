/**
 * Voo da foto entre o card e o topo do detalhe, só com `transform` e recorte
 * (`clip-path`). A foto é desenhada uma vez, no tamanho final, e a placa de
 * vídeo só move, escala e recorta. Nada de mudar largura e altura a cada
 * quadro, que obriga o celular a recalcular a página e redesenhar a foto (em
 * aparelho fraco, a foto chegava a sumir por um instante).
 */

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface FlightPose {
  /** Transform da foto (origem no centro dela). */
  image: string;
  /** Recorte da camada da foto, em coordenadas da tela. */
  clip: string;
  /** Transform do fundo, degradê e sombra (origem no canto de cima, à esquerda). */
  plate: string;
}

export interface PhotoFlight {
  /** Onde a foto é desenhada: cobrindo o topo do detalhe, centrada nele. */
  image: Rect;
  atCard: FlightPose;
  atHero: FlightPose;
}

/** Tamanho que cobre a caixa inteira (como `object-fit: cover`). */
function coverWidth(box: { width: number; height: number }, aspect: number) {
  return Math.max(box.width, box.height * aspect);
}

function clip(rect: Rect, viewport: { width: number; height: number }, radius: string) {
  const right = viewport.width - (rect.left + rect.width);
  const bottom = viewport.height - (rect.top + rect.height);
  return `inset(${rect.top}px ${right}px ${bottom}px ${rect.left}px round ${radius})`;
}

export function photoFlight({
  card,
  hero,
  aspect,
  viewport,
  radii,
}: {
  card: Rect;
  hero: Rect;
  /** Largura ÷ altura da foto; sem ela (desenho SVG), usa a do topo. */
  aspect: number | null;
  viewport: { width: number; height: number };
  radii: { card: string; hero: string };
}): PhotoFlight {
  const ratio = aspect && Number.isFinite(aspect) && aspect > 0 ? aspect : hero.width / hero.height;
  const width = coverWidth(hero, ratio);
  const height = width / ratio;
  const heroCenter = { x: hero.left + hero.width / 2, y: hero.top + hero.height / 2 };
  const cardCenter = { x: card.left + card.width / 2, y: card.top + card.height / 2 };
  const scale = coverWidth(card, ratio) / width;

  return {
    image: { left: heroCenter.x - width / 2, top: heroCenter.y - height / 2, width, height },
    atCard: {
      image: `translate(${cardCenter.x - heroCenter.x}px, ${cardCenter.y - heroCenter.y}px) scale(${scale})`,
      clip: clip(card, viewport, radii.card),
      plate: `translate(${card.left - hero.left}px, ${card.top - hero.top}px) scale(${card.width / hero.width}, ${card.height / hero.height})`,
    },
    atHero: {
      image: "translate(0px, 0px) scale(1)",
      clip: clip(hero, viewport, radii.hero),
      plate: "translate(0px, 0px) scale(1, 1)",
    },
  };
}

/** Lê de volta um transform "translate(Xpx, Ypx) scale(S)" (usado nos testes). */
export function parseTransform(transform: string): { x: number; y: number; scale: number } {
  const match = /translate\((-?[\d.e+-]+)px, (-?[\d.e+-]+)px\) scale\((-?[\d.e+-]+)\)/.exec(transform);
  if (!match) throw new Error(`transform inesperado: ${transform}`);
  return { x: Number(match[1]), y: Number(match[2]), scale: Number(match[3]) };
}
