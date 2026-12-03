"use client";

import { useId, useMemo, type CSSProperties, type ReactNode } from "react";
import { seededRandom } from "./ornaments";

// A Cité de Carcassonne no rodapé de todos os temas: silhueta em camadas
// (morros ao longe, muralha interna com a basílica, muralha externa com o
// portão e o chão na frente), com névoa entre as camadas, janelas acesas e
// bandeiras. Tudo é gerado pela largura da tela, com semente fixa (mesmo
// desenho a cada render), e as torres altas ficam nas laterais — no meio,
// atrás do conteúdo, a muralha é baixa.

/** Cores do cenário de cada tema. */
export interface CiteLook {
  /** Céu logo acima da Cité (a névoa e o brilho do horizonte). */
  horizon: string;
  /** Morros e torres ao longe. */
  far: string;
  /** Pedra da Cité: sombra e lado iluminado. */
  stone: string;
  stoneLit: string;
  /** Telhados cônicos (ardósia). */
  roof: string;
  /** Chão e árvores na frente. */
  near: string;
  /** Luz batendo nas bordas (lua, fogueira, fogos...). */
  rim: string;
  /** Janelas acesas. */
  window: string;
  /** Névoa entre as camadas. */
  fog: string;
  /** Neve nos telhados e no chão. */
  snow?: boolean;
  /** Cores das bandeiras nas torres. */
  flags?: string[];
  /** Quantas janelas acesas (0 a 1). */
  lit?: number;
  /** Árvores na frente: ciprestes (padrão) ou pinheiros. */
  trees?: "cypress" | "pine" | "none";
}

const f = (n: number) => n.toFixed(1);

/** Altura do cenário para a largura da tela (px). */
export const landscapeHeight = (width: number) => Math.round(Math.min(220, Math.max(104, width * 0.15)));

interface Tower {
  x: number;
  w: number;
  top: number;
  base: number;
  roof: "cone" | "crenel";
  roofH: number;
  flag: boolean;
}

interface Win {
  x: number;
  y: number;
  w: number;
  h: number;
  lit: boolean;
  flicker: boolean;
}

interface Tree {
  x: number;
  base: number;
  h: number;
  w: number;
  kind: "cypress" | "pine";
}

interface CiteGeometry {
  far: string;
  farTowers: string;
  inner: Tower[];
  innerWall: string;
  innerTop: string;
  church: { nave: string; roof: string; bell: string; bellRoof: string; rose: { x: number; y: number; r: number } };
  outer: Tower[];
  outerWall: string;
  outerTop: string;
  gate: { towers: Tower[]; arch: string };
  windows: Win[];
  ground: string;
  groundEdge: string;
  trees: Tree[];
}

/** Ameias no topo de um trecho de muralha (de x0 a x1, topo em y). */
function crenels(x0: number, x1: number, y: number, merlon: number, gap: number, depth: number) {
  let d = `L${f(x0)} ${f(y)}`;
  for (let x = x0; x < x1; x += merlon + gap) {
    const end = Math.min(x + merlon, x1);
    d += ` L${f(x)} ${f(y - depth)} L${f(end)} ${f(y - depth)} L${f(end)} ${f(y)}`;
    if (end < x1) d += ` L${f(Math.min(end + gap, x1))} ${f(y)}`;
  }
  return d;
}

function buildCite(W: number, H: number, seed: number): CiteGeometry {
  const rnd = seededRandom(seed);
  const r = (a: number, b: number) => a + rnd() * (b - a);
  const k = H / 200; // escala dos detalhes
  const cx = W / 2;
  // Faixa do conteúdo (só em telas largas): ali as torres ficam baixas
  const centerHalf = W >= 900 ? Math.min(W * 0.21, 300) : 0;
  const inCenter = (x: number) => Math.abs(x - cx) < centerHalf;

  const yInner = H * 0.5; // topo da muralha interna
  const yOuter = H * 0.7; // topo da muralha externa
  const yGround = H * 0.86;

  // ── Morros ao longe, com torrinhas no alto ──
  const ph1 = r(0, 6);
  const ph2 = r(0, 6);
  const hill = (x: number) =>
    H * 0.4 + Math.sin(x / (W * 0.18) + ph1) * H * 0.06 + Math.sin(x / (W * 0.07) + ph2) * H * 0.025;
  let far = `M0 ${f(H)}`;
  for (let x = 0; x <= W; x += 12) far += ` L${f(x)} ${f(hill(x))}`;
  far += ` L${f(W)} ${f(H)} Z`;
  let farTowers = "";
  const farCount = Math.max(2, Math.round(W / 260));
  for (let i = 0; i < farCount; i++) {
    const x = ((i + 0.5) / farCount) * W + r(-40, 40);
    if (inCenter(x)) continue;
    const y = hill(x);
    const tw = r(5, 8) * k;
    const th = r(14, 26) * k;
    farTowers += `M${f(x - tw / 2)} ${f(y + 2)} L${f(x - tw / 2)} ${f(y - th)} L${f(x)} ${f(y - th - tw * 1.5)} L${f(x + tw / 2)} ${f(y - th)} L${f(x + tw / 2)} ${f(y + 2)} Z `;
  }

  // ── Muralha interna e suas torres (mais altas, atrás) ──
  const inner: Tower[] = [];
  // Mais juntas nas laterais (a Cité é um amontoado de torres), poucas no meio
  for (let x = r(6, 20); x < W; ) {
    const center = inCenter(x);
    const w = r(15, 24) * k;
    // Mais altas perto das pontas, descendo em direção ao meio
    const edge = centerHalf ? Math.min(1, Math.abs(x - cx) / (cx * 0.85)) : 1;
    const tall = center ? r(0.03, 0.07) : r(0.1, 0.16) + edge * r(0.04, 0.14);
    inner.push({
      x,
      w,
      top: yInner - H * tall,
      base: yOuter + 4,
      roof: rnd() < 0.75 ? "cone" : "crenel",
      roofH: w * r(1.3, 1.85),
      flag: !center && rnd() < 0.45,
    });
    x += center ? r(110, 170) * k : r(44, 78) * k;
  }
  const innerCrenels = crenels(0, W, yInner, 5 * k, 4 * k, 4 * k).replace(/^L[^L]+/, "");
  const innerWall = `M0 ${f(H)} L0 ${f(yInner)}${innerCrenels} L${f(W)} ${f(H)} Z`;
  const innerTop = `M0 ${f(yInner)}${innerCrenels}`;

  // ── Basílica (Saint-Nazaire), fora do meio ──
  const churchX = W >= 900 ? W * 0.17 : W * 0.24;
  const nw = 70 * k;
  const nh = 26 * k;
  const nTop = yInner - nh;
  const nave = `M${f(churchX - nw / 2)} ${f(yOuter + 4)} L${f(churchX - nw / 2)} ${f(nTop)} L${f(churchX + nw / 2)} ${f(nTop)} L${f(churchX + nw / 2)} ${f(yOuter + 4)} Z`;
  const naveRoof = `M${f(churchX - nw / 2 - 3 * k)} ${f(nTop)} L${f(churchX - nw / 2 + 12 * k)} ${f(nTop - 16 * k)} L${f(churchX + nw / 2 - 12 * k)} ${f(nTop - 16 * k)} L${f(churchX + nw / 2 + 3 * k)} ${f(nTop)} Z`;
  const bx = churchX + nw / 2 - 10 * k;
  const bw = 14 * k;
  const bTop = nTop - 40 * k;
  const bell = `M${f(bx - bw / 2)} ${f(nTop)} L${f(bx - bw / 2)} ${f(bTop)} L${f(bx + bw / 2)} ${f(bTop)} L${f(bx + bw / 2)} ${f(nTop)} Z`;
  const bellRoof = `M${f(bx - bw / 2 - 2 * k)} ${f(bTop)} L${f(bx)} ${f(bTop - 18 * k)} L${f(bx + bw / 2 + 2 * k)} ${f(bTop)} Z`;
  const rose = { x: churchX - nw / 2 + 14 * k, y: nTop + 9 * k, r: 4.2 * k };

  // ── Muralha externa, com torres menores e o portão ──
  const outer: Tower[] = [];
  const outerCount = Math.max(3, Math.round(W / 140)) + 1;
  for (let i = 0; i < outerCount; i++) {
    const x = (i / (outerCount - 1)) * W + r(-14, 14);
    const center = inCenter(x);
    const w = r(16, 22) * k;
    outer.push({
      x,
      w,
      top: yOuter - H * (center ? r(0.04, 0.07) : r(0.08, 0.15)),
      base: yGround + 6,
      roof: rnd() < 0.6 ? "cone" : "crenel",
      roofH: w * r(1.1, 1.5),
      flag: false,
    });
  }
  const outerCrenels = crenels(0, W, yOuter, 6 * k, 4 * k, 5 * k).replace(/^L[^L]+/, "");
  const outerWall = `M0 ${f(H)} L0 ${f(yOuter)}${outerCrenels} L${f(W)} ${f(H)} Z`;
  const outerTop = `M0 ${f(yOuter)}${outerCrenels}`;

  // Porta Narbonnaise: duas torres e o arco (num terço da tela, fora do meio)
  const gx = W >= 900 ? W * 0.79 : W * 0.7;
  const gw = 22 * k;
  const gateTowers: Tower[] = [-1, 1].map((side) => ({
    x: gx + side * 17 * k,
    w: gw,
    top: yOuter - H * 0.2,
    base: yGround + 6,
    roof: "cone",
    roofH: gw * 1.55,
    flag: side === 1,
  }));
  const archW = 12 * k;
  const archTop = yOuter + 2 * k;
  const arch = `M${f(gx - archW / 2)} ${f(yGround + 6)} L${f(gx - archW / 2)} ${f(archTop + archW / 2)} A${f(archW / 2)} ${f(archW / 2)} 0 0 1 ${f(gx + archW / 2)} ${f(archTop + archW / 2)} L${f(gx + archW / 2)} ${f(yGround + 6)} Z`;

  // ── Janelas (estreitas, em arco) ──
  const windows: Win[] = [];
  const addWindows = (t: Tower, count: number) => {
    for (let j = 0; j < count; j++) {
      const ww = Math.max(1.6, t.w * 0.16);
      const wh = ww * 2.4;
      const y = t.top + (t.base - t.top) * (0.18 + j * 0.24) + r(-2, 2);
      if (y + wh > t.base - 4) break;
      windows.push({ x: t.x + r(-t.w * 0.18, t.w * 0.18), y, w: ww, h: wh, lit: rnd() < 0.62, flicker: rnd() < 0.3 });
    }
  };
  inner.forEach((t) => addWindows(t, t.base - t.top > 60 * k ? 2 : 1));
  outer.forEach((t) => addWindows(t, 1));
  gateTowers.forEach((t) => addWindows(t, 2));
  // Janelinhas na nave
  for (let j = 0; j < 3; j++) {
    windows.push({ x: churchX - nw * 0.1 + j * 11 * k, y: nTop + 7 * k, w: 2.4 * k, h: 7 * k, lit: true, flicker: false });
  }

  // ── Chão na frente, com árvores nas pontas ──
  const gp = r(0, 6);
  const groundY = (x: number) => {
    const edge = Math.pow(Math.abs(x - cx) / cx, 2.2); // sobe nas pontas
    return yGround + 4 - edge * H * 0.07 + Math.sin(x / (W * 0.09) + gp) * H * 0.012;
  };
  let ground = `M0 ${f(H + 2)}`;
  let groundEdge = "";
  for (let x = 0; x <= W; x += 10) {
    ground += ` L${f(x)} ${f(groundY(x))}`;
    groundEdge += `${x === 0 ? "M" : "L"}${f(x)} ${f(groundY(x))} `;
  }
  ground += ` L${f(W)} ${f(H + 2)} Z`;
  const trees: Tree[] = [];
  const treeSpots = W >= 900 ? [0.02, 0.055, 0.09, 0.91, 0.945, 0.975] : [0.03, 0.93];
  treeSpots.forEach((p) => {
    const x = p * W + r(-8, 8);
    trees.push({ x, base: groundY(x) + 3, h: r(28, 52) * k, w: r(7, 11) * k, kind: rnd() < 0.5 ? "cypress" : "pine" });
  });

  return {
    far,
    farTowers,
    inner,
    innerWall,
    innerTop,
    church: { nave, roof: naveRoof, bell, bellRoof, rose },
    outer,
    outerWall,
    outerTop,
    gate: { towers: gateTowers, arch },
    windows,
    ground,
    groundEdge,
    trees,
  };
}

/** Mistura duas cores "#rrggbb" (t = 0 → a, 1 → b). */
export function mixHex(a: string, b: string, t: number) {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (shift: number) => Math.round(((pa >> shift) & 255) * (1 - t) + ((pb >> shift) & 255) * t);
  return `#${((1 << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).slice(1)}`;
}

/** Corpo + telhado de uma torre redonda. */
function TowerShape({ t, stoneFill, roofFill, rim, snow, flagColor, flagIndex }: {
  t: Tower;
  stoneFill: string;
  roofFill: string;
  rim: string;
  snow?: boolean;
  flagColor?: string;
  flagIndex: number;
}) {
  const l = t.x - t.w / 2;
  const rgt = t.x + t.w / 2;
  if (t.roof === "crenel") {
    const m = t.w / 5;
    const d = `M${f(l)} ${f(t.base)} L${f(l)} ${f(t.top)} L${f(l + m)} ${f(t.top)} L${f(l + m)} ${f(t.top - m)} L${f(l + 2 * m)} ${f(t.top - m)} L${f(l + 2 * m)} ${f(t.top)} L${f(l + 3 * m)} ${f(t.top)} L${f(l + 3 * m)} ${f(t.top - m)} L${f(l + 4 * m)} ${f(t.top - m)} L${f(l + 4 * m)} ${f(t.top)} L${f(rgt)} ${f(t.top)} L${f(rgt)} ${f(t.base)} Z`;
    return (
      <g>
        <path d={d} fill={stoneFill} />
        <path d={`M${f(l)} ${f(t.top)} L${f(rgt)} ${f(t.top)}`} stroke={rim} strokeOpacity={0.35} strokeWidth={1} />
        {snow && <path d={`M${f(l - 0.5)} ${f(t.top + 0.4)} L${f(rgt + 0.5)} ${f(t.top + 0.4)}`} stroke="#f4f7fb" strokeOpacity={0.75} strokeWidth={1.6} strokeLinecap="round" />}
      </g>
    );
  }
  const over = t.w * 0.12;
  const apex = t.top - t.roofH;
  const roof = `M${f(l - over)} ${f(t.top)} Q${f(t.x - t.w * 0.16)} ${f(t.top - t.roofH * 0.42)} ${f(t.x)} ${f(apex)} Q${f(t.x + t.w * 0.16)} ${f(t.top - t.roofH * 0.42)} ${f(rgt + over)} ${f(t.top)} Z`;
  const body = `M${f(l)} ${f(t.base)} L${f(l)} ${f(t.top)} L${f(rgt)} ${f(t.top)} L${f(rgt)} ${f(t.base)} Z`;
  // Neve: a ponta do cone branca, com a borda irregular
  const capY = t.top - t.roofH * 0.5;
  const capHalf = t.w * 0.31;
  const snowCap = `M${f(t.x - capHalf)} ${f(capY)} Q${f(t.x - t.w * 0.1)} ${f(t.top - t.roofH * 0.75)} ${f(t.x)} ${f(apex)} Q${f(t.x + t.w * 0.1)} ${f(t.top - t.roofH * 0.75)} ${f(t.x + capHalf)} ${f(capY)} Q${f(t.x + capHalf * 0.4)} ${f(capY + 2.2)} ${f(t.x)} ${f(capY - 0.6)} Q${f(t.x - capHalf * 0.4)} ${f(capY + 2.4)} ${f(t.x - capHalf)} ${f(capY)} Z`;
  // Galeria de madeira logo abaixo do telhado (o "hourd" das torres de Carcassonne)
  const hourdH = t.w * 0.3;
  const hourd = `M${f(l - over * 0.5)} ${f(t.top)} L${f(rgt + over * 0.5)} ${f(t.top)} L${f(rgt + over * 0.2)} ${f(t.top + hourdH)} L${f(l - over * 0.2)} ${f(t.top + hourdH)} Z`;
  return (
    <g>
      <path d={body} fill={stoneFill} />
      <path d={hourd} fill={roofFill} />
      <path d={`M${f(l - over * 0.2)} ${f(t.top + hourdH)} L${f(rgt + over * 0.2)} ${f(t.top + hourdH)}`} stroke={rim} strokeOpacity={0.18} strokeWidth={0.8} />
      <path d={roof} fill={roofFill} />
      {/* Luz na borda do telhado (do lado da luz) */}
      <path d={`M${f(t.x)} ${f(apex)} Q${f(t.x + t.w * 0.16)} ${f(t.top - t.roofH * 0.42)} ${f(rgt + over)} ${f(t.top)}`} fill="none" stroke={rim} strokeOpacity={0.45} strokeWidth={1} />
      {snow && <path d={snowCap} fill="#f4f7fb" fillOpacity={0.88} />}
      {/* Mastro e bandeira */}
      {t.flag && flagColor && (
        <g>
          <path d={`M${f(t.x)} ${f(apex)} L${f(t.x)} ${f(apex - t.w * 0.9)}`} stroke={rim} strokeOpacity={0.6} strokeWidth={0.9} />
          <path
            className="st-cite-flag"
            style={{ animationDelay: `${-flagIndex * 0.37}s` } as CSSProperties}
            d={`M${f(t.x + 0.4)} ${f(apex - t.w * 0.9)} L${f(t.x + t.w * 0.85)} ${f(apex - t.w * 0.72)} L${f(t.x + 0.4)} ${f(apex - t.w * 0.52)} Z`}
            fill={flagColor}
          />
        </g>
      )}
    </g>
  );
}

function TreeShape({ t, fill }: { t: Tree; fill: string }) {
  if (t.kind === "cypress") {
    const d = `M${f(t.x)} ${f(t.base - t.h)} C${f(t.x + t.w * 0.75)} ${f(t.base - t.h * 0.72)} ${f(t.x + t.w * 0.62)} ${f(t.base - t.h * 0.12)} ${f(t.x + t.w * 0.14)} ${f(t.base)} L${f(t.x - t.w * 0.14)} ${f(t.base)} C${f(t.x - t.w * 0.62)} ${f(t.base - t.h * 0.12)} ${f(t.x - t.w * 0.75)} ${f(t.base - t.h * 0.72)} ${f(t.x)} ${f(t.base - t.h)} Z`;
    return <path d={d} fill={fill} />;
  }
  // Pinheiro: três andares
  let d = "";
  for (let i = 0; i < 3; i++) {
    const top = t.base - t.h + i * t.h * 0.24;
    const bottom = top + t.h * 0.46;
    const half = t.w * (0.55 + i * 0.32);
    d += `M${f(t.x)} ${f(top)} L${f(t.x + half)} ${f(bottom)} L${f(t.x - half)} ${f(bottom)} Z `;
  }
  d += `M${f(t.x - 1)} ${f(t.base - t.h * 0.2)} L${f(t.x + 1)} ${f(t.base - t.h * 0.2)} L${f(t.x + 1)} ${f(t.base)} L${f(t.x - 1)} ${f(t.base)} Z`;
  return <path d={d} fill={fill} />;
}

/**
 * A Cité no rodapé. `children`: enfeites do tema sobre o chão (posicione com
 * `<LandscapeProp>`). Fica atrás do conteúdo da página.
 */
export function CiteLandscape({ width, look, children }: { width: number; look: CiteLook; children?: ReactNode }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const H = landscapeHeight(width);
  const geo = useMemo(() => (width > 0 ? buildCite(width, H, 7 + Math.round(width / 40)) : null), [width, H]);
  if (!geo) return null;
  const flags = look.flags ?? ["#e6c56b"];
  const lit = look.lit ?? 1;
  const id = (name: string) => `st-cite-${name}-${uid}`;
  let flagIndex = 0;
  const flagColor = () => flags[flagIndex++ % flags.length];

  return (
    <div className="st-cite" style={{ height: H }}>
      {/* Brilho do horizonte atrás da Cité */}
      <div className="st-cite-horizon" style={{ background: `radial-gradient(ellipse 70% 100% at 50% 100%, ${look.horizon}, transparent 72%)` }} />
      <svg viewBox={`0 0 ${width} ${H}`} width={width} height={H} className="st-cite-svg" aria-hidden="true">
        <defs>
          {/* Torres redondas: sombra nas laterais, luz no meio */}
          <linearGradient id={id("tower")} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor={look.stone} />
            <stop offset="0.58" stopColor={look.stoneLit} />
            <stop offset="1" stopColor={look.stone} />
          </linearGradient>
          <linearGradient id={id("wall")} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor={look.stoneLit} />
            <stop offset="0.35" stopColor={look.stone} />
          </linearGradient>
          {/* Camada de trás: mais perto da cor dos morros (mais longe) */}
          <linearGradient id={id("towerFar")} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor={mixHex(look.stone, look.far, 0.45)} />
            <stop offset="0.58" stopColor={mixHex(look.stoneLit, look.far, 0.35)} />
            <stop offset="1" stopColor={mixHex(look.stone, look.far, 0.45)} />
          </linearGradient>
          <linearGradient id={id("wallFar")} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor={mixHex(look.stoneLit, look.far, 0.35)} />
            <stop offset="0.35" stopColor={mixHex(look.stone, look.far, 0.45)} />
          </linearGradient>
          <linearGradient id={id("fog")} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor={look.fog} stopOpacity={0} />
            <stop offset="0.55" stopColor={look.fog} />
            <stop offset="1" stopColor={look.fog} stopOpacity={0} />
          </linearGradient>
          <linearGradient id={id("ground")} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor={look.near} stopOpacity={0.92} />
            <stop offset="1" stopColor={look.near} />
          </linearGradient>
          <filter id={id("glow")} x="-200%" y="-200%" width="500%" height="500%">
            <feGaussianBlur stdDeviation={Math.max(1.6, H / 90)} />
          </filter>
        </defs>

        {/* Ao longe */}
        <path d={geo.far} fill={look.far} />
        <path d={geo.farTowers} fill={look.far} />
        <rect x={0} y={H * 0.36} width={width} height={H * 0.22} fill={`url(#${id("fog")})`} />

        {/* Muralha interna, torres e basílica */}
        <g opacity={0.94}>
          <path d={geo.church.nave} fill={`url(#${id("wall")})`} />
          <path d={geo.church.roof} fill={look.roof} />
          <path d={geo.church.bell} fill={`url(#${id("tower")})`} />
          <path d={geo.church.bellRoof} fill={look.roof} />
          <circle cx={geo.church.rose.x} cy={geo.church.rose.y} r={geo.church.rose.r} fill={look.window} fillOpacity={0.75 * lit} />
          <path d={geo.innerWall} fill={`url(#${id("wallFar")})`} />
          <path d={geo.innerTop} fill="none" stroke={look.snow ? "#f4f7fb" : look.rim} strokeOpacity={look.snow ? 0.3 : 0.18} strokeWidth={look.snow ? 1.2 : 0.8} />
          {geo.inner.map((t, i) => (
            <TowerShape key={i} t={t} stoneFill={`url(#${id("towerFar")})`} roofFill={mixHex(look.roof, look.far, 0.3)} rim={look.rim} snow={look.snow} flagColor={t.flag ? flagColor() : undefined} flagIndex={i} />
          ))}
        </g>
        <rect x={0} y={H * 0.56} width={width} height={H * 0.2} fill={`url(#${id("fog")})`} opacity={0.75} />

        {/* Muralha externa e portão */}
        <path d={geo.outerWall} fill={`url(#${id("wall")})`} />
        <path d={geo.outerTop} fill="none" stroke={look.snow ? "#f4f7fb" : look.rim} strokeOpacity={look.snow ? 0.45 : 0.26} strokeWidth={look.snow ? 1.5 : 1} />
        {geo.outer.map((t, i) => (
          <TowerShape key={i} t={t} stoneFill={`url(#${id("tower")})`} roofFill={look.roof} rim={look.rim} snow={look.snow} flagIndex={i + 20} />
        ))}
        {geo.gate.towers.map((t, i) => (
          <TowerShape key={i} t={t} stoneFill={`url(#${id("tower")})`} roofFill={look.roof} rim={look.rim} snow={look.snow} flagColor={t.flag ? flagColor() : undefined} flagIndex={i + 40} />
        ))}
        <path d={geo.gate.arch} fill={look.window} fillOpacity={0.22 * lit} />

        {/* Janelas acesas, com brilho */}
        {lit > 0 && (
          <>
            <g filter={`url(#${id("glow")})`} opacity={0.9 * lit}>
              {geo.windows
                .filter((w) => w.lit)
                .map((w, i) => (
                  <rect key={i} x={w.x - w.w} y={w.y - w.w * 0.5} width={w.w * 2} height={w.h + w.w} fill={look.window} />
                ))}
            </g>
            <g>
              {geo.windows.map((w, i) => (
                <path
                  key={i}
                  className={w.lit && w.flicker ? "st-cite-flicker" : undefined}
                  style={w.flicker ? ({ animationDelay: `${-i * 0.53}s` } as CSSProperties) : undefined}
                  d={`M${f(w.x - w.w / 2)} ${f(w.y + w.h)} L${f(w.x - w.w / 2)} ${f(w.y + w.w / 2)} A${f(w.w / 2)} ${f(w.w / 2)} 0 0 1 ${f(w.x + w.w / 2)} ${f(w.y + w.w / 2)} L${f(w.x + w.w / 2)} ${f(w.y + w.h)} Z`}
                  fill={w.lit ? look.window : look.near}
                  fillOpacity={w.lit ? lit : 0.8}
                />
              ))}
            </g>
          </>
        )}

        {/* Chão e árvores */}
        <path d={geo.ground} fill={`url(#${id("ground")})`} />
        <path d={geo.groundEdge} fill="none" stroke={look.snow ? "#f4f7fb" : look.rim} strokeOpacity={look.snow ? 0.55 : 0.16} strokeWidth={look.snow ? 2 : 1} />
        {look.trees !== "none" &&
          geo.trees.map((t, i) => <TreeShape key={i} t={look.trees === "pine" ? { ...t, kind: "pine" } : t} fill={look.near} />)}
      </svg>
      {children && <div className="st-cite-props">{children}</div>}
    </div>
  );
}

/**
 * Um enfeite apoiado no chão do cenário: `left` em % da largura, `size` em
 * px (largura), `bottom` (px) para subir um pouco.
 */
export function LandscapeProp({
  left,
  size,
  bottom = 0,
  className = "",
  style,
  children,
}: {
  left: string;
  size: string;
  bottom?: string | number;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  return (
    <div className={`st-cite-prop ${className}`} style={{ left, width: size, bottom, ...style }}>
      {children}
    </div>
  );
}
