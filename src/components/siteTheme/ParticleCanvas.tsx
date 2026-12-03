"use client";

import { useEffect, useRef } from "react";
import { useParticleFactor } from "./sceneKit";

export type Rgb = readonly [number, number, number];

export type ParticleKind =
  | "snow" // flocos macios caindo, com profundidade
  | "bokeh" // flocos grandes e desfocados, bem na frente
  | "ember" // brasas subindo e tremulando
  | "petal" // pétalas girando enquanto caem
  | "bubble" // bolhinhas de chopp subindo
  | "confetti" // confete girando e virando enquanto cai
  | "glitter" // purpurina: brilhos de quatro pontas piscando
  | "heart" // coraçõezinhos subindo devagar
  | "clover" // trevos caindo
  | "tile" // peças do Carcassonne (estrada, cidade, mosteiro) caindo
  | "dust"; // poeira flutuando na luz da lamparina (login)

interface ParticleCanvasProps {
  kind: ParticleKind;
  /** Partículas a cada 100.000 px² — a quantidade acompanha o tamanho da tela. */
  density: number;
  max: number;
  /** Use uma constante (fora do componente): trocar o array reinicia a animação. */
  colors: readonly Rgb[];
  /**
   * "front": poucas partículas grandes e desfocadas, perto de quem olha
   * (camada da frente). Padrão: espalhadas em várias distâncias.
   */
  depth?: "all" | "front";
}

type Sprite = "soft" | "glow" | "star" | "petal" | "heart" | "clover" | "bubble" | "tile";

interface Look {
  /** 1 cai, -1 sobe. */
  dir: 1 | -1;
  size: [number, number];
  speed: [number, number];
  drift: [number, number];
  sway: [number, number];
  alpha: [number, number];
  spin: number;
  /** Quanto o vento empurra. */
  wind: number;
  sprite: Sprite | "confetti";
  /** Tamanho desenhado em relação ao raio. */
  draw: number;
}

const LOOKS: Record<ParticleKind, Look> = {
  snow: { dir: 1, size: [1.1, 3.1], speed: [14, 30], drift: [-4, 4], sway: [5, 14], alpha: [0.5, 0.95], spin: 0, wind: 1, sprite: "soft", draw: 3.2 },
  bokeh: { dir: 1, size: [5, 9], speed: [26, 40], drift: [-6, 6], sway: [8, 18], alpha: [0.18, 0.32], spin: 0, wind: 1, sprite: "soft", draw: 3.4 },
  ember: { dir: -1, size: [0.9, 2.2], speed: [12, 30], drift: [-3, 3], sway: [6, 14], alpha: [0.5, 0.95], spin: 0, wind: 0.6, sprite: "glow", draw: 6 },
  petal: { dir: 1, size: [3.2, 6], speed: [14, 28], drift: [-6, 6], sway: [10, 22], alpha: [0.6, 0.92], spin: 1.6, wind: 1.2, sprite: "petal", draw: 2.6 },
  bubble: { dir: -1, size: [1.4, 3.8], speed: [12, 30], drift: [-2, 2], sway: [3, 9], alpha: [0.4, 0.8], spin: 0, wind: 0.2, sprite: "bubble", draw: 2.8 },
  confetti: { dir: 1, size: [2.4, 4.2], speed: [18, 40], drift: [-8, 8], sway: [10, 24], alpha: [0.75, 1], spin: 3, wind: 1.3, sprite: "confetti", draw: 1 },
  glitter: { dir: 1, size: [1, 2.4], speed: [5, 13], drift: [-3, 3], sway: [4, 10], alpha: [0.55, 1], spin: 0.5, wind: 0.5, sprite: "star", draw: 3.4 },
  heart: { dir: -1, size: [3.2, 6], speed: [8, 18], drift: [-3, 3], sway: [8, 16], alpha: [0.45, 0.85], spin: 0.4, wind: 0.4, sprite: "heart", draw: 2.8 },
  clover: { dir: 1, size: [3, 5.2], speed: [12, 26], drift: [-5, 5], sway: [8, 18], alpha: [0.65, 0.95], spin: 1.4, wind: 1, sprite: "clover", draw: 2.8 },
  tile: { dir: 1, size: [4, 6.5], speed: [10, 22], drift: [-4, 4], sway: [6, 14], alpha: [0.6, 0.92], spin: 0.9, wind: 0.6, sprite: "tile", draw: 2.4 },
  dust: { dir: -1, size: [0.5, 1.7], speed: [2.5, 9], drift: [-3, 3], sway: [3, 9], alpha: [0.25, 0.7], spin: 0, wind: 0.3, sprite: "glow", draw: 9 },
};

interface Particle {
  x: number;
  y: number;
  /** Distância: 0 = longe (pequena, lenta, apagada), 1 = perto. */
  z: number;
  r: number;
  vx: number;
  vy: number;
  phase: number;
  freq: number;
  amp: number;
  alpha: number;
  rot: number;
  spin: number;
  color: number;
  variant: number;
}

const TAU = Math.PI * 2;
const rand = (min: number, max: number) => min + Math.random() * (max - min);
const SPRITE = 64;

const rgba = ([r, g, b]: Rgb, a: number) => `rgba(${r},${g},${b},${a})`;
const shade = ([r, g, b]: Rgb, k: number): Rgb =>
  k >= 0
    ? [Math.round(r + (255 - r) * k), Math.round(g + (255 - g) * k), Math.round(b + (255 - b) * k)]
    : [Math.round(r * (1 + k)), Math.round(g * (1 + k)), Math.round(b * (1 + k))];

/**
 * Desenho de cada partícula, feito uma vez por cor (e por desfoque) num
 * canvas pequeno — bem mais barato que desenhar formas e gradientes a cada
 * quadro.
 */
function makeSprite(sprite: Sprite, color: Rgb, blur: number, variant: number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SPRITE;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  const c = SPRITE / 2;
  ctx.translate(c, c);
  switch (sprite) {
    case "soft": {
      // Floco macio: quanto mais perto, mais desfocado
      const core = [0.34, 0.2, 0.08][blur];
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, c);
      g.addColorStop(0, rgba(color, 1));
      g.addColorStop(core, rgba(color, blur === 0 ? 0.95 : 0.7));
      g.addColorStop(core + 0.25, rgba(color, blur === 0 ? 0.25 : 0.3));
      g.addColorStop(1, rgba(color, 0));
      ctx.fillStyle = g;
      ctx.fillRect(-c, -c, SPRITE, SPRITE);
      break;
    }
    case "glow": {
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, c);
      g.addColorStop(0, rgba(shade(color, 0.6), 1));
      g.addColorStop(0.08, rgba(color, 1));
      g.addColorStop(0.25, rgba(color, 0.4));
      g.addColorStop(1, rgba(color, 0));
      ctx.fillStyle = g;
      ctx.fillRect(-c, -c, SPRITE, SPRITE);
      break;
    }
    case "star": {
      // Brilho de quatro pontas com halo
      const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, c * 0.6);
      halo.addColorStop(0, rgba(color, 0.55));
      halo.addColorStop(1, rgba(color, 0));
      ctx.fillStyle = halo;
      ctx.fillRect(-c, -c, SPRITE, SPRITE);
      ctx.fillStyle = rgba(shade(color, 0.5), 1);
      ctx.beginPath();
      const L = c * 0.95;
      const w = c * 0.09;
      ctx.moveTo(0, -L);
      ctx.quadraticCurveTo(w, -w, L, 0);
      ctx.quadraticCurveTo(w, w, 0, L);
      ctx.quadraticCurveTo(-w, w, -L, 0);
      ctx.quadraticCurveTo(-w, -w, 0, -L);
      ctx.fill();
      break;
    }
    case "petal": {
      const g = ctx.createLinearGradient(-c * 0.8, -c * 0.4, c * 0.8, c * 0.4);
      g.addColorStop(0, rgba(shade(color, 0.45), 1));
      g.addColorStop(0.55, rgba(color, 1));
      g.addColorStop(1, rgba(shade(color, -0.35), 1));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-c * 0.8, 0);
      ctx.bezierCurveTo(-c * 0.4, -c * 0.55, c * 0.5, -c * 0.5, c * 0.8, 0);
      ctx.bezierCurveTo(c * 0.5, c * 0.45, -c * 0.4, c * 0.5, -c * 0.8, 0);
      ctx.fill();
      ctx.strokeStyle = rgba(shade(color, -0.45), 0.45);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-c * 0.7, 0);
      ctx.quadraticCurveTo(0, -c * 0.06, c * 0.65, 0);
      ctx.stroke();
      break;
    }
    case "heart": {
      const r = c * 0.62;
      const g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, 0, 0, 0, r * 1.3);
      g.addColorStop(0, rgba(shade(color, 0.55), 1));
      g.addColorStop(0.45, rgba(color, 1));
      g.addColorStop(1, rgba(shade(color, -0.4), 1));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(0, r * 0.9);
      ctx.bezierCurveTo(-r * 1.4, -r * 0.1, -r * 0.7, -r * 1.2, 0, -r * 0.45);
      ctx.bezierCurveTo(r * 0.7, -r * 1.2, r * 1.4, -r * 0.1, 0, r * 0.9);
      ctx.fill();
      break;
    }
    case "clover": {
      const r = c * 0.36;
      for (let k = 0; k < 3; k++) {
        const a = (k * TAU) / 3 - Math.PI / 2;
        const x = Math.cos(a) * r * 0.95;
        const y = Math.sin(a) * r * 0.95;
        const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, 0, x, y, r * 1.1);
        g.addColorStop(0, rgba(shade(color, 0.45), 1));
        g.addColorStop(1, rgba(shade(color, -0.3), 1));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, TAU);
        ctx.fill();
      }
      ctx.strokeStyle = rgba(shade(color, -0.35), 1);
      ctx.lineWidth = 2.4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(0, r * 0.4);
      ctx.quadraticCurveTo(r * 0.5, r * 1.4, r * 0.2, r * 2.1);
      ctx.stroke();
      break;
    }
    case "bubble": {
      const r = c * 0.6;
      const g = ctx.createRadialGradient(0, 0, r * 0.6, 0, 0, r);
      g.addColorStop(0, rgba(color, 0.08));
      g.addColorStop(0.85, rgba(color, 0.55));
      g.addColorStop(1, rgba(color, 0.95));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.fill();
      // Reflexo
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.beginPath();
      ctx.ellipse(-r * 0.38, -r * 0.4, r * 0.22, r * 0.12, -0.7, 0, TAU);
      ctx.fill();
      break;
    }
    case "tile": {
      // Peça do Carcassonne em miniatura: campo, estrada, cidade ou mosteiro
      const s = c * 0.7;
      ctx.fillStyle = "#4f7a35";
      ctx.beginPath();
      ctx.roundRect(-s, -s, s * 2, s * 2, s * 0.12);
      ctx.fill();
      if (variant === 0) {
        ctx.fillStyle = "#efe3c2";
        ctx.fillRect(-s, -s * 0.16, s * 2, s * 0.32);
      } else if (variant === 1) {
        ctx.fillStyle = "#c08a52";
        ctx.beginPath();
        ctx.moveTo(-s, -s);
        ctx.lineTo(s, -s);
        ctx.quadraticCurveTo(0, s * 0.2, -s, s);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#2f6db5";
        ctx.beginPath();
        ctx.arc(-s * 0.45, -s * 0.45, s * 0.16, 0, TAU);
        ctx.fill();
      } else {
        ctx.fillStyle = "#e9dcc4";
        ctx.fillRect(-s * 0.32, -s * 0.2, s * 0.64, s * 0.52);
        ctx.fillStyle = "#b4372b";
        ctx.beginPath();
        ctx.moveTo(-s * 0.42, -s * 0.2);
        ctx.lineTo(0, -s * 0.58);
        ctx.lineTo(s * 0.42, -s * 0.2);
        ctx.fill();
      }
      ctx.strokeStyle = rgba(color, 1);
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(-s, -s, s * 2, s * 2, s * 0.12);
      ctx.stroke();
      break;
    }
  }
  return canvas;
}

/**
 * Partículas do tema num canvas: cada uma tem uma distância (as de perto são
 * maiores, mais rápidas e desfocadas), o vento sopra em rajadas suaves e, no
 * computador, a cena acompanha de leve o mouse. A quantidade segue a versão
 * do tema (poucas, normal, muitas — ou nenhuma).
 */
export default function ParticleCanvas({ kind, density, max, colors, depth = "all" }: ParticleCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const factor = useParticleFactor();

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || factor <= 0) return;

    const look = LOOKS[kind];
    const front = depth === "front";
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const fills = colors.map(([r, g, b]) => `rgb(${r},${g},${b})`);
    const sprites = new Map<string, HTMLCanvasElement>();
    const spriteFor = (p: Particle) => {
      const blur = look.sprite === "soft" ? (front ? 2 : p.z > 0.86 ? 2 : p.z > 0.62 ? 1 : 0) : 0;
      const variant = look.sprite === "tile" ? p.variant : 0;
      const key = `${p.color}:${blur}:${variant}`;
      let sprite = sprites.get(key);
      if (!sprite) {
        sprite = makeSprite(look.sprite as Sprite, colors[p.color], blur, variant);
        sprites.set(key, sprite);
      }
      return sprite;
    };

    let width = 0;
    let height = 0;
    let particles: Particle[] = [];
    let raf = 0;
    let last = 0;
    let time = 0;
    // Mouse (de -1 a 1) e a posição suavizada que a cena segue
    let pointer = 0;
    let eased = 0;

    const spawn = (anywhere: boolean): Particle => {
      // Mais partículas longe que perto (como numa paisagem de verdade)
      const z = front ? rand(0.88, 1) : Math.pow(Math.random(), 1.5);
      const near = 0.45 + 1.1 * z;
      const p: Particle = {
        x: rand(0, width),
        y: 0,
        z,
        r: rand(look.size[0], look.size[1]) * near,
        vx: rand(look.drift[0], look.drift[1]),
        vy: look.dir * rand(look.speed[0], look.speed[1]) * (0.55 + 0.9 * z),
        phase: rand(0, TAU),
        freq: rand(0.4, 1.1),
        amp: rand(look.sway[0], look.sway[1]) * (0.6 + 0.6 * z),
        alpha: rand(look.alpha[0], look.alpha[1]) * (front ? 1 : 0.45 + 0.55 * z),
        rot: rand(0, TAU),
        spin: rand(-look.spin, look.spin),
        color: Math.floor(Math.random() * colors.length),
        variant: Math.floor(Math.random() * 3),
      };
      if (kind === "heart") p.rot = rand(-0.3, 0.3);
      if (anywhere) p.y = rand(0, height);
      else p.y = look.dir < 0 ? height + p.r * 4 + rand(0, 20) : -p.r * 4 - rand(0, 20);
      return p;
    };

    // Rajada de vento: soma de ondas lentas (vai e volta, sem ficar mecânico)
    const gust = () => 0.6 * Math.sin(time * 0.11) + 0.3 * Math.sin(time * 0.29 + 2) + 0.1 * Math.sin(time * 0.71 + 1);

    const update = (dt: number) => {
      const wind = gust() * 22 * look.wind;
      eased += (pointer - eased) * Math.min(1, dt * 1.5);
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.x += (p.vx + wind * (0.4 + p.z) + Math.sin(time * p.freq + p.phase) * p.amp) * dt;
        p.y += p.vy * dt;
        p.rot += p.spin * dt;
        if (p.x < -40) p.x += width + 80;
        else if (p.x > width + 40) p.x -= width + 80;
        const gone = p.vy > 0 ? p.y - p.r * 4 > height : p.y + p.r * 4 < 0;
        if (gone) particles[i] = spawn(false);
      }
    };

    const draw = () => {
      ctx.clearRect(0, 0, width, height);
      const parallax = front ? 26 : 14;
      for (const p of particles) {
        const x = p.x + eased * parallax * p.z;
        if (look.sprite === "confetti") {
          // Papel girando: a face clara e a do verso, mais escura
          const flip = Math.cos(time * p.freq * 4 + p.phase);
          const base = colors[p.color];
          ctx.save();
          ctx.translate(x, p.y);
          ctx.rotate(p.rot);
          ctx.scale(1, 0.2 + 0.8 * Math.abs(flip));
          ctx.globalAlpha = p.alpha;
          ctx.fillStyle = flip > 0 ? fills[p.color] : rgba(shade(base, -0.35), 1);
          if (p.variant === 2) {
            ctx.beginPath();
            ctx.arc(0, 0, p.r * 0.7, 0, TAU);
            ctx.fill();
          } else {
            ctx.fillRect(-p.r * 0.85, -p.r * 0.45, p.r * 1.7, p.r * 0.9);
          }
          ctx.restore();
          continue;
        }
        let alpha = p.alpha;
        let sx = 1;
        if (kind === "ember") alpha *= 0.55 + 0.45 * Math.sin(time * p.freq * 5 + p.phase);
        if (kind === "glitter") alpha *= 0.2 + 0.8 * Math.abs(Math.sin(time * p.freq * 2.6 + p.phase));
        if (kind === "dust") alpha *= 0.45 + 0.55 * Math.abs(Math.sin(time * p.freq * 2 + p.phase));
        if (kind === "petal") sx = 0.3 + 0.7 * Math.abs(Math.sin(time * p.freq * 1.6 + p.phase));
        const size = p.r * look.draw;
        ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
        if (p.rot === 0 || look.spin === 0) {
          ctx.drawImage(spriteFor(p), x - size, p.y - size, size * 2, size * 2);
        } else {
          ctx.save();
          ctx.translate(x, p.y);
          ctx.rotate(p.rot);
          ctx.scale(1, sx);
          ctx.drawImage(spriteFor(p), -size, -size, size * 2, size * 2);
          ctx.restore();
        }
      }
      ctx.globalAlpha = 1;
    };

    const resize = () => {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const target = Math.round(Math.min(max * factor, ((width * height) / 100_000) * density * factor));
      while (particles.length < target) particles.push(spawn(true));
      if (particles.length > target) particles = particles.slice(0, target);
      draw();
    };

    const frame = (now: number) => {
      const dt = last ? Math.min((now - last) / 1000, 0.05) : 0;
      last = now;
      time += dt;
      update(dt);
      draw();
      raf = requestAnimationFrame(frame);
    };
    const start = () => {
      if (raf) return;
      last = 0;
      raf = requestAnimationFrame(frame);
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };
    // Para de desenhar com a aba em segundo plano ou com um detalhe/gaveta
    // aberto por cima (data-layer-open, ver scrollLock)
    const root = document.documentElement;
    const sync = () => (document.hidden || root.hasAttribute("data-layer-open") ? stop() : start());
    const layerObserver = new MutationObserver(sync);
    const onPointer = (e: PointerEvent) => {
      if (e.pointerType === "mouse") pointer = (e.clientX / window.innerWidth) * 2 - 1;
    };

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    // Com "reduzir movimento" ligado, as partículas aparecem paradas
    if (!reduceMotion) {
      sync();
      document.addEventListener("visibilitychange", sync);
      window.addEventListener("pointermove", onPointer, { passive: true });
      layerObserver.observe(root, { attributes: true, attributeFilter: ["data-layer-open"] });
    }

    return () => {
      stop();
      observer.disconnect();
      layerObserver.disconnect();
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("pointermove", onPointer);
    };
  }, [kind, density, max, colors, depth, factor]);

  if (factor <= 0) return null;
  return <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />;
}
