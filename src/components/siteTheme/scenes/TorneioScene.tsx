"use client";

import { useMemo, useRef } from "react";
import {
  GiCheckedShield,
  GiCrossedSwords,
  GiDiceSixFacesSix,
  GiKnightBanner,
  GiTrophyCup,
} from "react-icons/gi";
import ParticleCanvas from "../ParticleCanvas";
import { GOLD_GLITTER_COLORS } from "../palettes";
import { ScenePart, SceneLayer, useLayerWidth, type SceneVariant } from "../sceneKit";
import { CiteLandscape } from "../landscape";
import { CITE_LOOKS } from "../citeLooks";
import { Atmosphere, Starfield } from "../atmosphere";
import { HangingRow, swagGeometry } from "../rows";
import { Roller } from "../actors";
import { Ink } from "../ink";

export default function TorneioScene({ variant }: { variant: SceneVariant }) {
  const backRef = useRef<HTMLDivElement>(null);
  const width = useLayerWidth(backRef);
  const rope = useMemo(
    () => (width > 0 ? swagGeometry(width, { spacing: 160, depthRatio: 0.12, minDepth: 10, maxDepth: 22 }) : null),
    [width],
  );

  return (
    <SceneLayer variant={variant} depth="back" layerRef={backRef}>
      <div className="st-sky-torneio absolute inset-0" />
      <Starfield width={width} count={40} />
      <ScenePart part="sky">
        {/* Holofotes da arena saindo de trás da Cité */}
        <div className="st-beam" style={{ left: "16%" }} />
        <div className="st-beam" style={{ left: "84%", animationDelay: "-6.5s" }} />
      </ScenePart>
      <ParticleCanvas kind="glitter" density={2} max={20} colors={GOLD_GLITTER_COLORS} />

      <ScenePart part="landscape">
        {/* Troféu diante da Cité, com espadas e os escudos dos dois times */}
        <CiteLandscape width={width} look={CITE_LOOKS.torneio} />
        <div className="absolute st-trophy" style={{ left: "18%", bottom: "0.5%", width: "clamp(50px, 12cqmin, 110px)", translate: "-50% 0" }}>
          <Ink icon={GiTrophyCup} />
        </div>
        <div className="absolute" style={{ left: "3%", bottom: "0.5%", width: "clamp(44px, 10.5cqmin, 96px)" }}>
          <Ink icon={GiCrossedSwords} tone="frost" />
        </div>
        <div className="absolute" style={{ right: "3%", bottom: "0.5%", width: "clamp(34px, 8cqmin, 72px)", rotate: "8deg" }}>
          <Ink icon={GiCheckedShield} tone="royal" />
        </div>
        <div className="absolute" style={{ right: "calc(3% + clamp(28px, 6.5cqmin, 60px))", bottom: "0.5%", width: "clamp(34px, 8cqmin, 72px)", rotate: "-8deg" }}>
          <Ink icon={GiCheckedShield} tone="crimson" />
        </div>
      </ScenePart>

      <Atmosphere />
      <ScenePart part="top">
        {/* Estandartes dos dois times */}
        {rope && (
          <>
            <svg viewBox={`0 0 ${width} ${rope.top + rope.depth + 6}`} className="absolute top-0 left-0 w-full h-auto">
              <path d={rope.string} fill="none" stroke="#e6c56b" strokeOpacity="0.7" strokeWidth="1.3" />
              <path d={rope.string} fill="none" stroke="#5b4630" strokeOpacity="0.6" strokeWidth="0.6" strokeDasharray="3 3" />
            </svg>
            <HangingRow
              points={rope.junctions.slice(1, -1)}
              itemWidth="clamp(24px, 5.6cqmin, 50px)"
              chain={() => 3}
              render={(i) => <Ink icon={GiKnightBanner} tone={i % 2 ? "royal" : "crimson"} />}
            />
          </>
        )}
      </ScenePart>
      <ScenePart part="actors">
        <Roller layerRef={backRef} tumble className="bottom-[1%] w-[clamp(22px,5cqmin,40px)]">
          <Ink icon={GiDiceSixFacesSix} tone="cream" />
        </Roller>
      </ScenePart>
    </SceneLayer>
  );
}
