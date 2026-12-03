"use client";

import { FULL_PARTS, PARTICLE_FACTOR, type SiteThemeParts, type ThemePartKey } from "@/utils/siteThemes";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
  type RefObject,
} from "react";

/**
 * "site": camadas presas à tela inteira, nas páginas do cliente.
 * "preview": camadas presas a uma caixa (a pré-visualização do admin).
 */
export type SceneVariant = "site" | "preview";

export type LayerRef = RefObject<HTMLDivElement | null>;

// A camada de trás fica sobre o fundo e atrás do conteúdo — por isso as
// decorações maiores (lua, abóboras, coelho) nunca cobrem textos nem botões.
// A da frente só tem coisas pequenas e de passagem (morcegos, borboletas),
// abaixo dos botões flutuantes (z-40) e dos modais (z-50).
const LAYER_CLASS: Record<SceneVariant, Record<"back" | "front", string>> = {
  site: { back: "fixed inset-0 z-[-1]", front: "fixed inset-0 z-30" },
  preview: { back: "absolute inset-0 z-0", front: "absolute inset-0 z-20" },
};

/** true enquanto o tema está saindo (trocado em tempo real) — as camadas somem. */
export const SceneLeavingContext = createContext(false);

/** As partes do tema que aparecem (completa, minimalista ou personalizada). */
export const ScenePartsContext = createContext<SiteThemeParts>(FULL_PARTS);

export const useSceneParts = () => useContext(ScenePartsContext);

/** Quanto multiplicar a quantidade de partículas (0 = nenhuma). */
export const useParticleFactor = () => PARTICLE_FACTOR[useSceneParts().particles];

/** Só aparece com a parte ligada. */
export function ScenePart({ part, children }: { part: ThemePartKey; children: ReactNode }) {
  return useSceneParts()[part] ? <>{children}</> : null;
}

export function SceneLayer({
  variant,
  depth,
  layerRef,
  children,
}: {
  variant: SceneVariant;
  depth: "back" | "front";
  layerRef?: LayerRef;
  children: ReactNode;
}) {
  const leaving = useContext(SceneLeavingContext);
  const parts = useSceneParts();
  // A camada da frente tem só o que passa pela tela e algumas partículas
  if (depth === "front" && !parts.actors && parts.particles === "off") return null;
  return (
    <div
      ref={layerRef}
      aria-hidden="true"
      className={`site-theme-layer ${LAYER_CLASS[variant][depth]} ${
        leaving ? "site-theme-layer-leaving" : ""
      }`}
    >
      {children}
    </div>
  );
}

export function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export const random = (min: number, max: number) =>
  min + Math.random() * (max - min);

/**
 * Largura da camada. Só a largura: no celular a altura muda o tempo todo com
 * a barra do navegador, e nada aqui precisa ser redesenhado por isso.
 */
export function useLayerWidth(ref: LayerRef) {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.round(entry.contentRect.width)),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}

