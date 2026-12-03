"use client";

import { useRef } from "react";
import { GiCrownCoin, GiHarp } from "react-icons/gi";
import ParticleCanvas from "../ParticleCanvas";
import { CLOVER_COLORS, GOLD_GLITTER_COLORS } from "../palettes";
import { ScenePart, SceneLayer, useLayerWidth, type SceneVariant } from "../sceneKit";
import { CiteLandscape } from "../landscape";
import { CITE_LOOKS } from "../citeLooks";
import { Atmosphere, Starfield } from "../atmosphere";
import { PotOfGold, RainbowArt } from "../art";
import { GarlandRow } from "../rows";
import { Roller } from "../actors";
import { Ink } from "../ink";

// O pé direito do arco-íris (a 87% da largura dele) cai no meio do pote
const POT_WIDTH = "clamp(54px, 13cqmin, 118px)";

export default function StPatricksScene({ variant }: { variant: SceneVariant }) {
  const backRef = useRef<HTMLDivElement>(null);
  const width = useLayerWidth(backRef);

  return (
    <>
      <SceneLayer variant={variant} depth="back" layerRef={backRef}>
        <div className="st-sky-stpatricks absolute inset-0" />
        <Starfield width={width} count={34} color="#e9fff0" />
        <ScenePart part="sky">
          {/* Arco-íris por trás da Cité, terminando no pote de ouro */}
          <div className="st-rainbow-wrap">
            <RainbowArt />
          </div>
        </ScenePart>
        <ParticleCanvas kind="clover" density={3} max={30} colors={CLOVER_COLORS} />

        <ScenePart part="landscape">
          <CiteLandscape width={width} look={CITE_LOOKS.stpatricks} />
          <div className="absolute st-glow-gold" style={{ right: "3%", bottom: "0.5%", width: POT_WIDTH }}>
            <PotOfGold />
          </div>
          <div className="absolute" style={{ left: "3%", bottom: "0.5%", width: "clamp(40px, 9.5cqmin, 86px)" }}>
            <Ink icon={GiHarp} />
          </div>
        </ScenePart>

        <Atmosphere />
        <ScenePart part="top">
          <div className="st-garland">
            <GarlandRow width={width} kind="clover" />
          </div>
        </ScenePart>
        <ScenePart part="actors">
          <Roller layerRef={backRef} className="bottom-[1%] w-[clamp(20px,4.6cqmin,38px)] st-glow-gold">
            <Ink icon={GiCrownCoin} />
          </Roller>
        </ScenePart>
      </SceneLayer>

      <SceneLayer variant={variant} depth="front">
        <ParticleCanvas kind="glitter" density={1} max={10} colors={GOLD_GLITTER_COLORS} depth="front" />
      </SceneLayer>
    </>
  );
}
