"use client";

import { useEffect, useMemo, useRef } from "react";
import gsap from "gsap";
import { GiLanternFlame } from "react-icons/gi";
import ParticleCanvas from "../ParticleCanvas";
import { BOKEH_COLORS, SNOW_COLORS } from "../palettes";
import {
  ScenePart,
  SceneLayer,
  prefersReducedMotion,
  random,
  useLayerWidth,
  type LayerRef,
  type SceneVariant,
} from "../sceneKit";
import { EvergreenGarland, garlandGeometry } from "../rows";
import { Ink } from "../ink";
import { CiteLandscape } from "../landscape";
import { CITE_LOOKS } from "../citeLooks";
import { Atmosphere, RadiantStar, Starfield } from "../atmosphere";

export default function NatalScene({ variant }: { variant: SceneVariant }) {
  const backRef = useRef<HTMLDivElement>(null);
  const width = useLayerWidth(backRef);
  // Lanternas penduradas no ponto mais baixo de um gomo sim, outro não
  const lanterns = useMemo(
    () => (width > 0 ? garlandGeometry(width).swags.filter((_, i) => i % 2 === 0) : []),
    [width],
  );

  return (
    <>
      <SceneLayer variant={variant} depth="back" layerRef={backRef}>
        {/* Noite de inverno: azul profundo no alto, calor da cidade no horizonte */}
        <div className="st-natal-sky absolute inset-0" />
        <Starfield width={width} count={70} />

        <ScenePart part="sky">
          <RadiantStar color="#ffe7a3" style={{ left: "84%", top: "17%" }} />
          <ShootingStar layerRef={backRef} />
        </ScenePart>

        <ParticleCanvas kind="snow" density={26} max={190} colors={SNOW_COLORS} />

        <ScenePart part="landscape">
          <CiteLandscape width={width} look={CITE_LOOKS.natal} />
        </ScenePart>

        <Atmosphere />

        <ScenePart part="top">
          <div className="st-garland">
            <EvergreenGarland width={width} />
          </div>
          {lanterns.map((swag, i) => (
            <div
              key={i}
              className="st-lantern"
              style={{
                left: swag.low.x,
                top: swag.low.y,
                animationDuration: `${3.2 + (i % 3) * 0.5}s`,
                animationDelay: `${-i * 0.7}s`,
              }}
            >
              <div className="st-lantern-chain" style={{ height: 10 + (i % 3) * 8 }} />
              <div className="st-lantern-body">
                <div className="st-lantern-light" style={{ animationDelay: `${-i * 0.4}s` }} />
                <Ink icon={GiLanternFlame} />
              </div>
            </div>
          ))}
        </ScenePart>
      </SceneLayer>

      {/* Flocos grandes e desfocados bem na frente dão profundidade à neve */}
      <SceneLayer variant={variant} depth="front">
        <ParticleCanvas kind="bokeh" density={1.2} max={10} colors={BOKEH_COLORS} depth="front" />
      </SceneLayer>
    </>
  );
}

/** Estrela cadente cruzando a parte de cima da tela de vez em quando. */
function ShootingStar({ layerRef }: { layerRef: LayerRef }) {
  const starRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (prefersReducedMotion()) return;
    let alive = true;
    let timeline: gsap.core.Timeline | undefined;

    const shoot = (delay: number) => {
      const star = starRef.current;
      const layer = layerRef.current;
      if (!alive || !star || !layer) return;

      const w = layer.clientWidth;
      const h = layer.clientHeight;
      const x = random(w * 0.05, w * 0.55);
      const y = random(h * 0.06, h * 0.26);
      const distance = random(Math.min(w, h) * 0.3, Math.min(w, h) * 0.55);
      const angle = random(18, 34);
      const radians = (angle * Math.PI) / 180;

      timeline = gsap
        .timeline({ delay, onComplete: () => shoot(random(7, 15)) })
        .set(star, { x, y, rotation: angle, autoAlpha: 0 })
        .to(star, { autoAlpha: 1, duration: 0.18, ease: "power1.out" })
        .to(star, { x: x + Math.cos(radians) * distance, y: y + Math.sin(radians) * distance, duration: 1, ease: "power1.in" }, 0)
        .to(star, { autoAlpha: 0, duration: 0.35, ease: "power1.in" }, 0.65);
    };

    shoot(random(2, 5));
    return () => {
      alive = false;
      timeline?.kill();
    };
  }, [layerRef]);

  return <div ref={starRef} className="st-shooting-star" />;
}
