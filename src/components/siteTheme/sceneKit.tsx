"use client";

import { FULL_PARTS, PARTICLE_FACTOR, type SiteThemeParts, type ThemePartKey } from "@/utils/siteThemes";
import { setTopSpace } from "./topSpace";
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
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
// No site, as camadas começam abaixo do aviso do site (--notice-h), se houver.
const LAYER_CLASS: Record<SceneVariant, Record<"back" | "front", string>> = {
  site: {
    back: "fixed inset-x-0 bottom-0 top-[var(--notice-h,0px)] z-[-1] transition-[top] duration-500",
    front: "fixed inset-x-0 bottom-0 top-[var(--notice-h,0px)] z-30 transition-[top] duration-500",
  },
  preview: { back: "absolute inset-0 z-0", front: "absolute inset-0 z-20" },
};

/** true enquanto o tema está saindo (trocado em tempo real) — as camadas somem. */
export const SceneLeavingContext = createContext(false);

/** As partes do tema que aparecem (completa, minimalista ou personalizada). */
export const ScenePartsContext = createContext<SiteThemeParts>(FULL_PARTS);

export const useSceneParts = () => useContext(ScenePartsContext);

/** Quanto multiplicar a quantidade de partículas (0 = nenhuma). */
export const useParticleFactor = () => PARTICLE_FACTOR[useSceneParts().particles];

/** "site" ou "preview" (a caixa do admin) — a cena toda sabe onde está. */
export const SceneVariantContext = createContext<SceneVariant>("site");

/** Só aparece com a parte ligada. */
export function ScenePart({ part, children }: { part: ThemePartKey; children: ReactNode }) {
  if (!useSceneParts()[part]) return null;
  if (part === "top") return <MeasuredPart>{children}</MeasuredPart>;
  // Lua e estrela: no celular ficam no canto de cima e também reservam espaço
  if (part === "sky") return <MeasuredPart heroesOnNarrow>{children}</MeasuredPart>;
  return <>{children}</>;
}

/** Até essa largura o conteúdo das páginas ocupa a tela toda (celular). */
const NARROW = 640;

/**
 * Uma parte da cena, medida: avisa onde ela termina (--st-top-space) para as
 * páginas começarem logo abaixo dela, sem texto por baixo das lanternas e
 * bandeirinhas. Peças marcadas com data-st-free (a aranha que desce) não
 * contam; com data-st-corner (a teia no canto), só contam no celular. `heroesOnNarrow`: só conta a lua/estrela
 * (data-st-hero), e só no celular. Só no site — a prévia do admin não mexe
 * nas páginas.
 */
function MeasuredPart({ heroesOnNarrow = false, children }: { heroesOnNarrow?: boolean; children: ReactNode }) {
  const variant = useContext(SceneVariantContext);
  const leaving = useContext(SceneLeavingContext);
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    const element = ref.current;
    if (variant !== "site" || leaving || !element) return;
    let frame = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const measure = () => {
      const box = element.getBoundingClientRect();
      if (!box.width || !box.height) return;
      let bottom = 0;
      if (heroesOnNarrow && box.width > NARROW) {
        setTopSpace(id, null);
        return;
      }
      element.querySelectorAll(heroesOnNarrow ? "[data-st-hero]" : "*").forEach((node) => {
        // Só o desenho inteiro conta (não cada traço dentro dele)
        const svg = node.closest("svg");
        if (svg && svg !== node) return;
        if (node.closest("[data-st-free]")) return;
        // Enfeite de canto: só atrapalha no celular (no computador o canto fica livre)
        if (node.closest("[data-st-corner]") && box.width > NARROW) return;
        const rect = node.getBoundingClientRect();
        if (!rect.width || !rect.height || rect.top - box.top > box.height * 0.4) return;
        bottom = Math.max(bottom, rect.bottom - box.top);
      });
      setTopSpace(id, bottom > 0 ? bottom + 12 : null);
    };
    // Mede já e de novo quando os desenhos terminam de aparecer
    const schedule = () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      frame = requestAnimationFrame(measure);
      timer = setTimeout(measure, 900);
    };
    schedule();
    const observer = new ResizeObserver(schedule);
    observer.observe(element);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      observer.disconnect();
      setTopSpace(id, null);
    };
  }, [variant, leaving, id, heroesOnNarrow]);

  return (
    <div ref={ref} className="absolute inset-0">
      {children}
    </div>
  );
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

