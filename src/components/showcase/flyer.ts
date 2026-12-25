"use client";

// Cópia da foto que voa entre o card e o topo do detalhe. Anima só transform
// e opacidade: a placa de vídeo cuida do movimento inteiro (cantos
// arredondados incluídos), mesmo com o processador do celular ocupado
// montando o detalhe (ver utils/photoFlight).

import { cubicBezier, photoFlight, type Rect } from "@/utils/photoFlight";
import { HERO_SHADE } from "./motion";

type Curve = readonly [number, number, number, number];

/** Curvas do detalhe (nomes do GSAP), nos números do `cubic-bezier` do CSS. */
export const CURVES = {
  /** power1.out */
  quadOut: [0.25, 0.46, 0.45, 0.94],
  /** power1.in */
  quadIn: [0.55, 0.085, 0.68, 0.53],
  /** power2.in */
  cubicIn: [0.55, 0.055, 0.675, 0.19],
  /** power3.out */
  quartOut: [0.165, 0.84, 0.44, 1],
  /** power3.in */
  quartIn: [0.895, 0.03, 0.685, 0.22],
  /** power3.inOut */
  quartInOut: [0.77, 0, 0.175, 1],
  /** power4.out */
  quintOut: [0.23, 1, 0.32, 1],
  /** back.out: passa um pouco do ponto e volta */
  backOut: [0.175, 0.885, 0.32, 1.275],
} as const satisfies Record<string, Curve>;

type CurveName = keyof typeof CURVES;

/** As mesmas curvas, como texto do CSS (para `element.animate`). */
export const EASE = Object.fromEntries(
  Object.entries(CURVES).map(([name, curve]) => [name, `cubic-bezier(${curve.join(", ")})`]),
) as Record<CurveName, string>;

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
  fly: (
    direction: "toHero" | "toCard",
    timing: { duration: number; curve: CurveName; delay?: number },
  ) => Animation[];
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
  const layer = root.getBoundingClientRect();
  // Copia campo a campo: as medidas de um DOMRect não vêm com "...rect"
  const local = (rect: Rect): Rect => ({
    left: rect.left - layer.left,
    top: rect.top - layer.top,
    width: rect.width,
    height: rect.height,
  });
  const heroRect = local(hero);
  const flight = photoFlight({ card: local(card), hero: heroRect, aspect, radii });
  const start = flight.poseAt(startAt === "card" ? 0 : 1);
  const moving = { transformOrigin: "0 0", transform: start.frame, willChange: "transform" };

  // Sombra fora da moldura (o recorte da moldura cortaria a sombra)
  const shadow = document.createElement("div");
  place(shadow, heroRect, { ...moving, borderRadius: flight.radius, boxShadow: FLY_SHADOW, opacity: "0" });

  // Moldura: recorta a foto com os cantos arredondados e encolhe até o card
  const frame = document.createElement("div");
  place(frame, heroRect, { ...moving, overflow: "hidden", borderRadius: flight.radius, background: "#191714" });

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
  Object.assign(shade.style, {
    position: "absolute",
    inset: "0",
    background: HERO_SHADE,
    opacity: startAt === "card" ? "0" : "1",
    willChange: "opacity",
  });

  frame.append(image, shade);
  root.append(shadow, frame);

  const fly: PhotoFlyer["fly"] = (direction, { duration, curve, delay = 0 }) => {
    // Um quadro a cada ~25 ms; entre eles, o navegador anda em linha reta
    const steps = Math.max(8, Math.ceil(duration / 25));
    const [x1, y1, x2, y2] = CURVES[curve];
    const keyframes = flight.frames(direction, cubicBezier(x1, y1, x2, y2), steps);
    const options: KeyframeAnimationOptions = { duration, delay, fill: "both", easing: "linear" };
    const frameKeys = keyframes.map(({ offset, frame: transform }) => ({ offset, transform }));
    const animations = [
      frame.animate(frameKeys, options),
      shadow.animate(frameKeys, options),
      image.animate(
        keyframes.map(({ offset, image: transform }) => ({ offset, transform })),
        options,
      ),
    ];
    animations.forEach((animation) => animation.pause());
    return animations;
  };

  return { root, image, shade, shadow, fly };
}
