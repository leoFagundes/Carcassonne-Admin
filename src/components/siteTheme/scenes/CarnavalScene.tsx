"use client";

import { useMemo, useRef } from "react";
import { GiCarnivalMask, GiDramaMasks, GiTambourine, GiTwoFeathers } from "react-icons/gi";
import ParticleCanvas from "../ParticleCanvas";
import { CARNIVAL_COLORS, CONFETTI_COLORS } from "../palettes";
import { ScenePart, SceneLayer, useLayerWidth, type SceneVariant } from "../sceneKit";
import { CiteLandscape } from "../landscape";
import { CITE_LOOKS } from "../citeLooks";
import { Atmosphere, Starfield } from "../atmosphere";
import { SerpentineCurlArt } from "../art";
import { BuntingRow, HangingRow, swagGeometry } from "../rows";
import { StreamerThrow } from "../actors";
import { Ink } from "../ink";

const SPACING = 170;

export default function CarnavalScene({ variant }: { variant: SceneVariant }) {
  const backRef = useRef<HTMLDivElement>(null);
  const width = useLayerWidth(backRef);
  // Serpentinas enroladas penduradas no ponto mais baixo de cada gomo
  const lows = useMemo(
    () => (width > 0 ? swagGeometry(width, { spacing: SPACING }).swags.map((s) => s.low) : []),
    [width],
  );

  return (
    <>
      <SceneLayer variant={variant} depth="back" layerRef={backRef}>
        <div className="st-sky-carnaval absolute inset-0" />
        <Starfield width={width} count={30} color="#ffd6f0" />
        <ScenePart part="sky">
          {/* Luzes de baile saindo de trás da Cité */}
          <div className="st-beam" style={{ left: "14%", ["--st-beam" as string]: "#ff3ea5" }} />
          <div className="st-beam" style={{ left: "86%", ["--st-beam" as string]: "#19c3b2", animationDelay: "-6s" }} />
          <div className="st-beam" style={{ left: "50%", ["--st-beam" as string]: "#8b5cf6", animationDelay: "-3s", animationDuration: "17s" }} />
        </ScenePart>
        <ParticleCanvas kind="confetti" density={6} max={64} colors={CONFETTI_COLORS} />

        <ScenePart part="landscape">
          {/* Baile de máscaras diante da Cité */}
          <CiteLandscape width={width} look={CITE_LOOKS.carnaval} />
          <div className="absolute" style={{ left: "3%", bottom: "1%", width: "clamp(56px, 13cqmin, 120px)" }}>
            <div className="absolute w-[58%] left-[-16%] bottom-[34%] rotate-[-22deg]">
              <Ink icon={GiTwoFeathers} tone="night" />
            </div>
            <div className="relative st-glow-magenta">
              <Ink icon={GiCarnivalMask} tone="rose" />
            </div>
          </div>
          <div className="absolute st-glow-teal" style={{ right: "3%", bottom: "0.5%", width: "clamp(48px, 11.5cqmin, 104px)" }}>
            <Ink icon={GiDramaMasks} tone="clover" />
          </div>
          <div
            className="absolute"
            style={{ right: "calc(3% + clamp(42px, 10cqmin, 92px))", bottom: "0.5%", width: "clamp(28px, 6.5cqmin, 58px)", rotate: "-14deg" }}
          >
            <Ink icon={GiTambourine} />
          </div>
        </ScenePart>

        <Atmosphere />
        <ScenePart part="top">
          {/* Flâmulas em losango e serpentinas penduradas */}
          <BuntingRow
            width={width}
            colors={CARNIVAL_COLORS}
            shapes={["diamond"]}
            pattern={(i) => (i % 3 === 0 ? "stripes" : "plain")}
            spacing={SPACING}
            every={22}
          />
          <HangingRow
            points={lows}
            itemWidth="clamp(9px, 2.2cqmin, 18px)"
            chain={() => 2}
            render={(i) => <SerpentineCurlArt color={CARNIVAL_COLORS[(i + 1) % CARNIVAL_COLORS.length]} loops={4 + (i % 3)} />}
          />
        </ScenePart>
        <ScenePart part="actors">
          {/* Serpentinas sendo lançadas de vez em quando */}
          <StreamerThrow layerRef={backRef} colors={CARNIVAL_COLORS} />
        </ScenePart>
      </SceneLayer>

      <SceneLayer variant={variant} depth="front">
        <ParticleCanvas kind="confetti" density={1} max={10} colors={CONFETTI_COLORS} depth="front" />
      </SceneLayer>
    </>
  );
}
