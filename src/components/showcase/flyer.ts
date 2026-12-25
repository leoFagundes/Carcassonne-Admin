"use client";

// Cópia da foto que voa entre o card e o topo do detalhe. Anima só transform,
// opacidade e recorte: a placa de vídeo cuida do movimento, mesmo com o
// processador do celular ocupado montando o detalhe (ver utils/photoFlight).

import { photoFlight, type FlightPose, type Rect } from "@/utils/photoFlight";
import { HERO_SHADE } from "./motion";

/** Curvas do GSAP usadas no detalhe, no formato do CSS. */
export const EASE = {
  /** power1.out */
  quadOut: "cubic-bezier(0.25, 0.46, 0.45, 0.94)",
  /** power1.in */
  quadIn: "cubic-bezier(0.55, 0.085, 0.68, 0.53)",
  /** power2.in */
  cubicIn: "cubic-bezier(0.55, 0.055, 0.675, 0.19)",
  /** power3.out */
  quartOut: "cubic-bezier(0.165, 0.84, 0.44, 1)",
  /** power3.in */
  quartIn: "cubic-bezier(0.895, 0.03, 0.685, 0.22)",
  /** power3.inOut */
  quartInOut: "cubic-bezier(0.77, 0, 0.175, 1)",
  /** power4.out */
  quintOut: "cubic-bezier(0.23, 1, 0.32, 1)",
} as const;

const FLY_SHADOW = "0px 18px 40px rgba(0,0,0,0.45)";

/** Proporção da primeira foto já carregada (null: desenho SVG ou ainda sem tamanho). */
export function imageAspect(...images: (HTMLImageElement | null | undefined)[]): number | null {
  for (const image of images) {
    if (image && image.naturalWidth > 0 && image.naturalHeight > 0) {
      return image.naturalWidth / image.naturalHeight;
    }
  }
  return null;
}

/** Cantos arredondados do elemento, como o CSS calculou. */
export function radiusOf(element: Element | null, fallback: string): string {
  if (!element) return fallback;
  const radius = getComputedStyle(element).borderRadius;
  return radius && !radius.includes("/") ? radius : fallback;
}

export interface PhotoFlyer {
  root: HTMLDivElement;
  image: HTMLImageElement;
  shade: HTMLDivElement;
  shadow: HTMLDivElement;
  /** Prepara (pausadas) as animações de movimento entre as duas posições. */
  fly: (direction: "toHero" | "toCard", timing: KeyframeAnimationOptions) => Animation[];
}

function place(element: HTMLElement, rect: Rect, extra: Partial<CSSStyleDeclaration> = {}) {
  Object.assign(element.style, {
    position: "absolute",
    left: `${rect.left}px`,
    top: `${rect.top}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
    ...extra,
  });
}

export function createPhotoFlyer({
  src,
  card,
  hero,
  aspect,
  radii,
  startAt,
}: {
  src: string;
  card: Rect;
  hero: Rect;
  aspect: number | null;
  radii: { card: string; hero: string };
  startAt: "card" | "hero";
}): PhotoFlyer {
  const root = document.createElement("div");
  root.setAttribute("aria-hidden", "true");
  Object.assign(root.style, {
    position: "fixed",
    inset: "0",
    zIndex: "70",
    pointerEvents: "none",
    contain: "strict",
  });
  document.body.appendChild(root);

  // As posições são relativas à camada (que cobre a tela toda)
  const frame = root.getBoundingClientRect();
  // Copia campo a campo: as medidas de um DOMRect não vêm com "...rect"
  const local = (rect: Rect): Rect => ({
    left: rect.left - frame.left,
    top: rect.top - frame.top,
    width: rect.width,
    height: rect.height,
  });
  const flight = photoFlight({
    card: local(card),
    hero: local(hero),
    aspect,
    viewport: { width: frame.width, height: frame.height },
    radii,
  });
  const start: FlightPose = startAt === "card" ? flight.atCard : flight.atHero;
  const heroRect = local(hero);
  const plate = { transformOrigin: "0 0", transform: start.plate, willChange: "transform" };

  // Sombra fora do recorte (o recorte cortaria a sombra)
  const shadow = document.createElement("div");
  place(shadow, heroRect, { ...plate, borderRadius: radii.hero, boxShadow: FLY_SHADOW, opacity: "0" });

  const clipLayer = document.createElement("div");
  Object.assign(clipLayer.style, { position: "absolute", inset: "0", clipPath: start.clip, willChange: "clip-path" });

  const background = document.createElement("div");
  place(background, heroRect, { ...plate, background: "#191714" });

  const image = document.createElement("img");
  image.src = src;
  image.alt = "";
  image.decoding = "async";
  place(image, flight.image, {
    display: "block",
    objectFit: "cover",
    maxWidth: "none",
    transformOrigin: "50% 50%",
    transform: start.image,
    willChange: "transform",
  });

  const shade = document.createElement("div");
  place(shade, heroRect, { ...plate, background: HERO_SHADE, opacity: startAt === "card" ? "0" : "1" });

  clipLayer.append(background, image, shade);
  root.append(shadow, clipLayer);

  const fly: PhotoFlyer["fly"] = (direction, timing) => {
    const [from, to] = direction === "toHero" ? [flight.atCard, flight.atHero] : [flight.atHero, flight.atCard];
    const options: KeyframeAnimationOptions = { fill: "both", ...timing };
    const animations = [
      image.animate([{ transform: from.image }, { transform: to.image }], options),
      clipLayer.animate([{ clipPath: from.clip }, { clipPath: to.clip }], options),
      ...[background, shade, shadow].map((element) =>
        element.animate([{ transform: from.plate }, { transform: to.plate }], options),
      ),
    ];
    animations.forEach((animation) => animation.pause());
    return animations;
  };

  return { root, image, shade, shadow, fly };
}
