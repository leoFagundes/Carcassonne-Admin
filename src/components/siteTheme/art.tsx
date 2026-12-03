import { useId, type CSSProperties } from "react";
import {
  GiCauldron,
  GiCrown,
  GiStairsCake,
  GiTopHat,
} from "react-icons/gi";
import { FILLS, Ink, type InkTone } from "./ink";
import { HollySprig, RoseGlyph, ShamrockGlyph, StarGlyph } from "./glyphs";
import { seededRandom } from "./ornaments";

// Artes próprias dos temas (abóbora, taça, arco-íris, flâmulas...), com luz e
// sombra como os ícones sólidos. Sem animação de JS — as cenas só posicionam
// e movem.

/** IDs únicos por instância (o useId traz caracteres que não servem em url(#...)). */
function useSvgId() {
  return "st" + useId().replace(/[^a-zA-Z0-9]/g, "");
}

const svgClass = "block w-full h-auto";

// ── Céu ──────────────────────────────────────────────────────────────────────

// levemente tremida) para parecer traçada à mão.
const WEB_ANGLES = [0, 15, 30, 45, 60, 75, 90].map((deg) => (deg * Math.PI) / 180);
const WEB_RINGS = [26, 54, 86, 120, 156, 192];

function webPath(jitter: number, seed: number) {
  const rand = seededRandom(seed);
  const j = () => (rand() - 0.5) * jitter;
  const pt = (r: number, a: number) =>
    `${(r * Math.cos(a) + j()).toFixed(1)} ${(r * Math.sin(a) + j()).toFixed(1)}`;
  return [
    ...WEB_ANGLES.map((a) => `M${j().toFixed(1)} ${j().toFixed(1)} L${pt(198, a)}`),
    ...WEB_RINGS.flatMap((r) =>
      WEB_ANGLES.slice(0, -1).map((a, i) => {
        const b = WEB_ANGLES[i + 1];
        return `M${pt(r, a)} Q${pt(r * 0.86, (a + b) / 2)} ${pt(r, b)}`;
      }),
    ),
  ].join(" ");
}

const WEB_MAIN = webPath(0, 1);
const WEB_SKETCH = webPath(3.4, 7);

export function SpiderWebArt() {
  return (
    <svg viewBox="0 0 200 200" fill="none" className={svgClass}>
      <path d={WEB_MAIN} stroke="#e6c56b" strokeOpacity="0.34" strokeWidth="0.9" strokeLinecap="round" />
      <path d={WEB_SKETCH} stroke="#e6c56b" strokeOpacity="0.16" strokeWidth="0.6" strokeLinecap="round" />
      <g fill="#ffe7a8">
        <circle className="st-dew" cx="74.5" cy="43" r="1.4" />
        <circle className="st-dew st-dew-2" cx="60" cy="103.9" r="1.2" />
        <circle className="st-dew st-dew-3" cx="150.7" cy="40.4" r="1.3" />
        <circle className="st-dew st-dew-2" cx="14" cy="52.2" r="1" />
      </g>
    </svg>
  );
}

/** Explosão de fogos parada (miniaturas e faixas) — os fogos de verdade são canvas. */
export function FireworkBurstArt({ color = "#f7e7b4" }: { color?: string }) {
  const rays = Array.from({ length: 18 }, (_, i) => {
    const a = (i / 18) * Math.PI * 2;
    const inner = 9;
    const outer = i % 2 ? 34 : 44;
    return {
      d: `M${(Math.cos(a) * inner).toFixed(1)} ${(Math.sin(a) * inner).toFixed(1)} L${(Math.cos(a) * outer).toFixed(1)} ${(Math.sin(a) * outer).toFixed(1)}`,
      x: Math.cos(a) * (outer + 3),
      y: Math.sin(a) * (outer + 3),
    };
  });
  return (
    <svg viewBox="-50 -50 100 100" className={svgClass}>
      <g stroke={color} strokeWidth="1.2" strokeLinecap="round" strokeOpacity="0.85">
        {rays.map((ray, i) => (
          <path key={i} d={ray.d} />
        ))}
      </g>
      <g fill={color}>
        {rays.map((ray, i) => (
          <circle key={i} cx={ray.x} cy={ray.y} r={i % 3 ? 1.1 : 1.8} />
        ))}
      </g>
      <circle r="4" fill={color} fillOpacity="0.6" />
    </svg>
  );
}

// ── A Cité: muralha e torres ─────────────────────────────────────────────────

/** Muralha com ameias: pedra escura com luz no topo, na largura exata da tela. */
export function WallArt({ width, tone }: { width: number; tone: InkTone }) {
  const id = useSvgId();
  if (width <= 0) return null;
  const top = 3;
  const crenel = 11;
  let outline = `M0 ${crenel}`;
  let rim = `M0 ${crenel}`;
  for (let x = 0; x < width; x += 22) {
    const end = Math.min(x + 13, width);
    const seg = ` L${x} ${top} L${end} ${top} L${end} ${crenel}` + (end < width ? ` L${Math.min(x + 22, width)} ${crenel}` : "");
    outline += seg;
    rim += seg;
  }
  outline += ` L${width} 40 L0 40 Z`;

  let joints = "";
  [21, 31].forEach((y, row) => {
    for (let x = row % 2 ? 11 : 0; x < width; x += 22) joints += `M${x} ${y} L${x} ${y + 9} `;
  });
  const [light, , dark] = FILLS[tone];

  return (
    <svg viewBox={`0 0 ${width} 40`} preserveAspectRatio="none" className="block w-full h-full">
      <defs>
        <linearGradient id={`${id}-stone`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={dark} stopOpacity="0.95" />
          <stop offset="1" stopColor="#0b0908" />
        </linearGradient>
      </defs>
      <path d={outline} fill={`url(#${id}-stone)`} />
      <path d={joints} fill="none" stroke="#000" strokeOpacity="0.35" strokeWidth="0.8" vectorEffect="non-scaling-stroke" />
      <path d={rim} fill="none" stroke={light} strokeOpacity="0.55" strokeWidth="1" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

// ── Peças com luz própria ────────────────────────────────────────────────────

/**
 * Abóbora-lanterna gravada, com a luz da vela aparecendo pelos recortes.
 * `coarse` para tamanhos pequenos (hachura mais aberta).
 */
export function PumpkinLantern({ coarse = false }: { coarse?: boolean }) {
  // `coarse` ficou da gravura antiga (o desenho novo serve em qualquer tamanho)
  void coarse;
  const id = useSvgId();
  return (
    <svg viewBox="0 0 120 104" className={svgClass} aria-hidden="true">
      <defs>
        <radialGradient id={`${id}-skin`} cx="0.38" cy="0.32" r="0.8">
          <stop offset="0" stopColor="#ffb25c" />
          <stop offset="0.5" stopColor="#f07a1c" />
          <stop offset="1" stopColor="#7a2c06" />
        </radialGradient>
        <radialGradient id={`${id}-fire`} cx="0.5" cy="0.55" r="0.6">
          <stop offset="0" stopColor="#fff6c8" />
          <stop offset="0.45" stopColor="#ffd25e" />
          <stop offset="1" stopColor="#ff8a1e" />
        </radialGradient>
      </defs>
      {/* Gomos: o do meio na frente, os de fora mais escuros */}
      <ellipse cx="30" cy="62" rx="26" ry="36" fill={`url(#${id}-skin)`} />
      <ellipse cx="90" cy="62" rx="26" ry="36" fill={`url(#${id}-skin)`} />
      <ellipse cx="30" cy="62" rx="26" ry="36" fill="#3a1203" opacity="0.28" />
      <ellipse cx="90" cy="62" rx="26" ry="36" fill="#3a1203" opacity="0.28" />
      <ellipse cx="45" cy="62" rx="25" ry="38" fill={`url(#${id}-skin)`} />
      <ellipse cx="75" cy="62" rx="25" ry="38" fill={`url(#${id}-skin)`} />
      <ellipse cx="60" cy="62" rx="22" ry="40" fill={`url(#${id}-skin)`} />
      {/* Sulcos entre os gomos */}
      <path d="M50 26 C44 46 44 80 50 99 M70 26 C76 46 76 80 70 99 M33 30 C25 48 25 78 33 95 M87 30 C95 48 95 78 87 95" fill="none" stroke="#6a2405" strokeOpacity="0.55" strokeWidth="1.6" strokeLinecap="round" />
      {/* Brilho no alto */}
      <ellipse cx="48" cy="38" rx="12" ry="6" fill="#ffd9a0" opacity="0.35" />
      {/* Cabo */}
      <path d="M57 26 C56 16 60 9 68 6 L71 10 C66 13 64 19 65 26 Z" fill="#5a6b2a" />
      <path d="M58 25 C58 18 61 12 67 9" fill="none" stroke="#a3b85a" strokeOpacity="0.6" strokeWidth="1.2" />
      {/* Rosto entalhado, aceso pela vela */}
      <g className="st-pumpkin-face" fill={`url(#${id}-fire)`}>
        <path d="M34 52 L45 38 L52 54 Z" />
        <path d="M86 52 L75 38 L68 54 Z" />
        <path d="M56 62 L60 55 L64 62 Z" />
        <path d="M28 70 C40 90 80 90 92 70 L84 73 L80 68 L74 75 L68 70 L62 77 L56 70 L50 76 L44 69 L38 74 L34 69 Z" />
      </g>
    </svg>
  );
}

/** Bolo de andares com o brilho das velas no topo. */
export function CakeWithCandles({ coarse = false }: { coarse?: boolean }) {
  return (
    <div className="relative">
      <div className="st-candle-light" />
      <Ink icon={GiStairsCake} coarse={coarse} />
    </div>
  );
}

/** Pote de ouro: caldeirão gravado com um monte de moedas brilhando. */
export function PotOfGold() {
  const coins = [
    [18, 30], [31, 24], [44, 20], [57, 20], [70, 24], [83, 30],
    [37, 31], [50, 27], [63, 31], [44, 12], [57, 13], [50, 5],
  ];
  return (
    <div className="relative">
      <div className="st-gold-light" />
      <svg viewBox="0 0 100 40" className="absolute left-[8%] top-[4%] w-[84%] h-auto">
        {coins.map(([cx, cy]) => (
          <g key={`${cx}-${cy}`}>
            <circle cx={cx} cy={cy} r="7" fill="url(#st-grad-gold)" stroke="#8a6a14" strokeWidth="0.8" />
            <circle cx={cx} cy={cy} r="4.4" fill="none" stroke="#fff1b8" strokeOpacity="0.6" strokeWidth="0.6" />
          </g>
        ))}
      </svg>
      <Ink icon={GiCauldron} />
    </div>
  );
}

// ── Natal ────────────────────────────────────────────────────────────────────

export function SnowGroundArt() {
  return (
    <svg viewBox="0 0 400 60" preserveAspectRatio="none" className="block w-full h-full">
      <path
        d="M0 34 C40 22 80 30 120 26 C170 21 200 34 250 30 C300 26 340 18 400 26 L400 60 L0 60 Z"
        fill="#f8f4ec"
        opacity="0.07"
      />
      <path
        d="M0 44 C50 36 90 46 140 40 C190 34 230 46 280 42 C330 38 360 34 400 40 L400 60 L0 60 Z"
        fill="#f8f4ec"
        opacity="0.11"
      />
      <path
        d="M0 44 C50 36 90 46 140 40 C190 34 230 46 280 42 C330 38 360 34 400 40"
        fill="none"
        stroke="#f8f4ec"
        strokeOpacity="0.35"
        strokeWidth="1"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

// ── Festa Junina ─────────────────────────────────────────────────────────────

const BALLOON_BODY =
  "M20 2 C33 2 38 13 37 23 C36 33 29 41 25 47 L15 47 C11 41 4 33 3 23 C2 13 7 2 20 2 Z";

/** Balão de papel de festa junina: gomos riscados, faixas coloridas e bucha acesa. */
export function PaperBalloonArt({
  colors = ["#e63946", "#ffd23f", "#2f6db5"],
}: {
  colors?: string[];
}) {
  const id = useSvgId();
  return (
    <svg viewBox="0 0 40 62" className={svgClass}>
      <defs>
        <clipPath id={`${id}c`}>
          <path d={BALLOON_BODY} />
        </clipPath>
      </defs>
      <path d={BALLOON_BODY} fill="url(#st-hatch-straw-f)" />
      <g clipPath={`url(#${id}c)`}>
        <rect x="0" y="13" width="40" height="7" fill={colors[0]} fillOpacity="0.75" />
        <rect x="0" y="25" width="40" height="5" fill={colors[1]} fillOpacity="0.75" />
        <rect x="0" y="35" width="40" height="5" fill={colors[2]} fillOpacity="0.75" />
        <path
          d="M20 2 C14 12 13 32 16 47 M20 2 C26 12 27 32 24 47 M20 2 C8 10 6 30 10 42 M20 2 C32 10 34 30 30 42"
          fill="none"
          stroke="#f0c75e"
          strokeOpacity="0.55"
          strokeWidth="0.7"
        />
      </g>
      <path d={BALLOON_BODY} fill="none" stroke="#f0c75e" strokeWidth="1" />
      <rect x="15" y="47" width="10" height="3" rx="1" fill="#22180a" stroke="#f0c75e" strokeWidth="0.8" />
      <path className="st-balloon-flame" d="M20 51 C23 54 22 58 20 60 C18 58 17 54 20 51 Z" fill="#ffb347" />
    </svg>
  );
}

// ── Oktoberfest ──────────────────────────────────────────────────────────────

/** Chapéu tirolês de feltro, com cordão vermelho, edelvais e pena. */
export function AlpineHatArt() {
  const barbs = Array.from({ length: 9 }, (_, i) => {
    const t = (i + 1) / 10;
    const x = 66 + 28 * t;
    const y = 52 - 46 * t;
    return `M${x.toFixed(1)} ${y.toFixed(1)} l-5 -1.5 M${x.toFixed(1)} ${y.toFixed(1)} l2.5 4.5`;
  }).join(" ");
  return (
    <svg viewBox="0 0 100 74" className={svgClass}>
      <ellipse cx="48" cy="60" rx="44" ry="10" fill="url(#st-hatch-pine-f)" stroke="#e6c56b" strokeWidth="1.1" />
      <path
        d="M66 52 C74 38 82 24 95 7"
        fill="none"
        stroke="#f5ead6"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <path d={barbs} fill="none" stroke="#f5ead6" strokeOpacity="0.7" strokeWidth="0.7" />
      <path
        d="M22 58 C22 40 27 24 48 21 C69 24 74 40 74 58 Z"
        fill="url(#st-hatch-pine-f)"
        stroke="#e6c56b"
        strokeWidth="1.1"
      />
      <path d="M34 27 C42 31 54 31 62 27" fill="none" stroke="#e6c56b" strokeOpacity="0.6" strokeWidth="0.9" />
      <path
        d="M23 50 C38 55 58 55 73 50 L74 57 C58 62 38 62 22 57 Z"
        fill="#b8322f"
        fillOpacity="0.85"
        stroke="#e6c56b"
        strokeWidth="0.8"
      />
      <g transform="translate(31 54)">
        {[0, 60, 120, 180, 240, 300].map((angle) => (
          <ellipse
            key={angle}
            cx="0"
            cy="-2.6"
            rx="1.3"
            ry="2.6"
            fill="#f8f4ec"
            transform={`rotate(${angle})`}
          />
        ))}
        <circle r="1.3" fill="#e6c56b" />
      </g>
    </svg>
  );
}

// ── St. Patrick's Day ────────────────────────────────────────────────────────

const RAINBOW_BANDS = ["#e86a6a", "#f0a35a", "#f2d36b", "#6fd49b", "#6aa8e8", "#a78bfa"];

/** Arco-íris gravado: faixas suaves separadas por fios dourados. */
export function RainbowArt() {
  const arc = (r: number) => `M${100 - r} 104 A${r} ${r} 0 0 1 ${100 + r} 104`;
  return (
    <svg viewBox="0 0 200 106" className={svgClass}>
      {RAINBOW_BANDS.map((color, i) => (
        <path
          key={color}
          d={arc(92 - i * 8)}
          fill="none"
          stroke={color}
          strokeOpacity="0.45"
          strokeWidth="8"
        />
      ))}
      {Array.from({ length: 7 }, (_, i) => (
        <path
          key={i}
          d={arc(96 - i * 8)}
          fill="none"
          stroke="#e6c56b"
          strokeOpacity={i === 0 || i === 6 ? 0.75 : 0.4}
          strokeWidth="0.7"
        />
      ))}
    </svg>
  );
}

/** Cartola verde de duende, com um trevo na fita. */
export function LeprechaunHat() {
  return (
    <span className="relative block">
      <Ink icon={GiTopHat} tone="clover" />
      <svg viewBox="-8 -8 16 16" className="absolute w-[24%] left-[24%] top-[54%]">
        <ShamrockGlyph r={4.4} />
      </svg>
    </span>
  );
}

// ── Réveillon ────────────────────────────────────────────────────────────────

/** Estrela dourada para pendurar (Réveillon). */
export function HangingStarArt({ points = 5 }: { points?: number }) {
  return (
    <svg viewBox="-13 -13 26 26" className={svgClass}>
      <StarGlyph r={12} points={points} />
      <circle cx="-3" cy="-4" r="1.4" fill="#fff8e1" opacity="0.8" />
    </svg>
  );
}

// ── Carnaval ─────────────────────────────────────────────────────────────────

/** Serpentina enrolada, pendurada (fita colorida com borda dourada). */
export function SerpentineCurlArt({ color, loops = 5 }: { color: string; loops?: number }) {
  let d = "M10 0";
  for (let i = 0; i < loops; i++) {
    const y = i * 12;
    d += ` C19 ${y + 3} 19 ${y + 9} 10 ${y + 12}`;
    d += ` C1 ${y + 15} 1 ${y + 9} 10 ${y + 12}`;
  }
  return (
    <svg viewBox={`0 0 20 ${loops * 12 + 4}`} className={svgClass}>
      <path d={d} fill="none" stroke={color} strokeOpacity="0.85" strokeWidth="2.2" strokeLinecap="round" />
      <path d={d} fill="none" stroke="#e6c56b" strokeOpacity="0.5" strokeWidth="0.5" />
    </svg>
  );
}

// ── Acessórios do logo ───────────────────────────────────────────────────────

/** Coroa dourada (os Reis Magos) com um ramo de azevinho. */
export function CrownWithHolly() {
  return (
    <span className="relative block">
      <Ink
        icon={GiCrown}
        style={{ fill: "url(#st-grad-gold)", stroke: "#8a6a14" } as CSSProperties}
      />
      <svg viewBox="-20 -12 40 26" className="absolute w-[46%] left-[-10%] bottom-[-6%]">
        <HollySprig />
      </svg>
    </span>
  );
}

/** Coroa de rosas: três rosas e folhas num arco. */
export function RoseWreathArt() {
  const leaf = "M0 0 Q4 -4 9 0 Q4 4 0 0 Z";
  return (
    <svg viewBox="0 0 100 46" className={svgClass}>
      <path d="M8 40 Q50 4 92 40" fill="none" stroke="#6b8a4e" strokeWidth="1.6" />
      {[
        [14, 34, -40],
        [30, 22, -150],
        [44, 18, -30],
        [58, 18, 200],
        [72, 24, -20],
        [86, 34, 210],
      ].map(([x, y, angle]) => (
        <path
          key={`${x}-${y}`}
          d={leaf}
          transform={`translate(${x} ${y}) rotate(${angle}) scale(1.3)`}
          fill="url(#st-hatch-pine-f)"
          stroke="#9cc7a4"
          strokeWidth="0.6"
        />
      ))}
      <g transform="translate(22 30)">
        <RoseGlyph r={8} />
      </g>
      <g transform="translate(50 16)">
        <RoseGlyph r={10} />
      </g>
      <g transform="translate(78 30)">
        <RoseGlyph r={8} />
      </g>
    </svg>
  );
}

/** Orelhas de coelho gravadas (contorno dourado, hachura e miolo rosado). */
export function BunnyEarsArt() {
  return (
    <svg viewBox="0 0 100 90" className={svgClass}>
      <g className="st-ear-still">
        <path
          d="M33 82 C20 62 17 26 26 8 C30 1 38 2 40 10 C45 30 44 60 41 82 Z"
          fill="url(#st-hatch-cream-f)"
          stroke="#e6c56b"
          strokeWidth="1.2"
        />
        <path
          d="M34 74 C26 56 25 30 30 16 C34 23 36 46 36 74 Z"
          fill="#ffc1d9"
          fillOpacity="0.55"
          stroke="#e6c56b"
          strokeOpacity="0.6"
          strokeWidth="0.8"
        />
      </g>
      <g className="st-ear-twitch">
        <path
          d="M60 82 C58 60 60 28 68 10 C72 2 80 4 80 12 C80 34 74 60 67 82 Z"
          fill="url(#st-hatch-cream-f)"
          stroke="#e6c56b"
          strokeWidth="1.2"
        />
        <path
          d="M64 74 C63 56 65 34 71 18 C74 26 72 50 67 74 Z"
          fill="#ffc1d9"
          fillOpacity="0.55"
          stroke="#e6c56b"
          strokeOpacity="0.6"
          strokeWidth="0.8"
        />
      </g>
    </svg>
  );
}

/** Taça de champanhe com a bebida dourada e bolinhas subindo. */
export function ChampagneFlute() {
  const id = useSvgId();
  return (
    <svg viewBox="0 0 40 100" className={svgClass} aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-wine`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#fff3c4" />
          <stop offset="0.5" stopColor="#f2cf6b" />
          <stop offset="1" stopColor="#c99a2e" />
        </linearGradient>
        <linearGradient id={`${id}-glass`} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.5" />
          <stop offset="0.35" stopColor="#ffffff" stopOpacity="0.08" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0.3" />
        </linearGradient>
      </defs>
      {/* Bebida */}
      <path d="M10 22 L30 22 C30 42 27 56 20 60 C13 56 10 42 10 22 Z" fill={`url(#${id}-wine)`} />
      <circle cx="17" cy="44" r="1.1" fill="#fffbe6" opacity="0.9" />
      <circle cx="22" cy="36" r="0.9" fill="#fffbe6" opacity="0.8" />
      <circle cx="19" cy="29" r="0.8" fill="#fffbe6" opacity="0.7" />
      {/* Vidro, haste e base */}
      <path d="M8 4 L32 4 C32 34 30 56 20 62 C10 56 8 34 8 4 Z" fill={`url(#${id}-glass)`} stroke="#fff6dc" strokeOpacity="0.75" strokeWidth="1.2" />
      <path d="M19 62 L21 62 L21 90 L19 90 Z" fill="#fff6dc" opacity="0.7" />
      <path d="M8 94 C12 89 28 89 32 94 Z" fill="#fff6dc" opacity="0.75" />
      <path d="M11 8 C11 30 12 44 15 52" fill="none" stroke="#ffffff" strokeOpacity="0.7" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}
