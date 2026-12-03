"use client";

import { useMemo, useRef } from "react";
import {
  GiDiceSixFacesFive,
  GiKnightBanner,
  GiMeeple,
  GiMeepleKing,
  GiVerticalBanner,
} from "react-icons/gi";
import ParticleCanvas from "../ParticleCanvas";
import { GOLD_GLITTER_COLORS, TILE_COLORS } from "../palettes";
import { ScenePart, SceneLayer, useLayerWidth, type SceneVariant } from "../sceneKit";
import { CiteLandscape } from "../landscape";
import { CITE_LOOKS } from "../citeLooks";
import { Atmosphere, Starfield } from "../atmosphere";
import { CakeWithCandles, } from "../art";
import { HangingRow, swagGeometry } from "../rows";
import { JumpingCrowd, Roller } from "../actors";
import { Ink } from "../ink";

// Cores dos meeples (vermelho, azul, amarelo, verde, roxo) nos tons dos desenhos
const MEEPLE_TONES = ["crimson", "royal", "gold", "clover", "night"] as const;

// O aniversariante (o rei) no meio da fileira
const CROWD = [
  <Ink key="0" icon={GiMeeple} tone="crimson" />,
  <Ink key="1" icon={GiMeeple} tone="royal" />,
  <Ink key="2" icon={GiMeepleKing} tone="gold" />,
  <Ink key="3" icon={GiMeeple} tone="clover" />,
  <Ink key="4" icon={GiMeeple} tone="night" />,
];

export default function AniversarioScene({ variant }: { variant: SceneVariant }) {
  const backRef = useRef<HTMLDivElement>(null);
  const width = useLayerWidth(backRef);
  const rope = useMemo(
    () => (width > 0 ? swagGeometry(width, { spacing: 170, depthRatio: 0.12, minDepth: 10, maxDepth: 22 }) : null),
    [width],
  );

  return (
    <>
      <SceneLayer variant={variant} depth="back" layerRef={backRef}>
        <div className="st-sky-aniversario absolute inset-0" />
        <Starfield width={width} count={36} color="#fff3d0" />
        <ScenePart part="sky">
          {/* Luz dourada de festa saindo de trás da Cité */}
          <div className="st-beam" style={{ left: "20%", ["--st-beam" as string]: "#ffd36b" }} />
          <div className="st-beam" style={{ left: "80%", ["--st-beam" as string]: "#ffd36b", animationDelay: "-7s" }} />
        </ScenePart>
        <ParticleCanvas kind="tile" density={3} max={28} colors={TILE_COLORS} />

        <ScenePart part="landscape">
          {/* A festa diante da Cité: meeples pulando e o bolo */}
          <CiteLandscape width={width} look={CITE_LOOKS.aniversario} />
          <div className="absolute st-glow-gold" style={{ right: "4%", bottom: "0.5%", width: "clamp(56px, 13cqmin, 122px)" }}>
            <CakeWithCandles />
          </div>
        </ScenePart>

        <Atmosphere />
        <ScenePart part="top">
          {/* Estandartes nas cores dos meeples, pendurados numa corda dourada */}
          {rope && (
            <>
              <svg viewBox={`0 0 ${width} ${rope.top + rope.depth + 6}`} className="absolute top-0 left-0 w-full h-auto">
                <path d={rope.string} fill="none" stroke="#e6c56b" strokeOpacity="0.7" strokeWidth="1.3" />
                <path d={rope.string} fill="none" stroke="#5b4630" strokeOpacity="0.6" strokeWidth="0.6" strokeDasharray="3 3" />
              </svg>
              <HangingRow
                points={rope.junctions.slice(1, -1)}
                itemWidth="clamp(22px, 5.4cqmin, 48px)"
                chain={() => 3}
                render={(i) => <Ink icon={i % 2 ? GiVerticalBanner : GiKnightBanner} tone={MEEPLE_TONES[i % MEEPLE_TONES.length]} />}
              />
            </>
          )}
        </ScenePart>
        <ScenePart part="actors">
          <JumpingCrowd className="left-[3%] bottom-[0.5%] gap-[2px]" itemClassName="w-[clamp(20px,4.6cqmin,40px)]" items={CROWD} />
          <Roller layerRef={backRef} tumble className="bottom-[1%] w-[clamp(22px,5cqmin,40px)]">
            <Ink icon={GiDiceSixFacesFive} tone="cream" />
          </Roller>
        </ScenePart>
      </SceneLayer>

      <SceneLayer variant={variant} depth="front">
        <ParticleCanvas kind="glitter" density={1.2} max={12} colors={GOLD_GLITTER_COLORS} depth="front" />
      </SceneLayer>
    </>
  );
}
