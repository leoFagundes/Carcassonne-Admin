"use client";

import "./siteTheme.css";
import dynamic from "next/dynamic";
import type { ComponentType } from "react";
import type { SiteThemeId } from "@/types";
import { FULL_PARTS, type SiteThemeParts } from "@/utils/siteThemes";
import { SceneLeavingContext, ScenePartsContext, SceneVariantContext, type SceneVariant } from "./sceneKit";

type SceneProps = { variant: SceneVariant };

// Cada cena é um pedaço separado do código: o site só baixa a do tema ativo
// (e quem está no tema padrão não baixa nenhuma).
const SCENES: Record<Exclude<SiteThemeId, "default">, ComponentType<SceneProps>> = {
  carnaval: dynamic(() => import("./scenes/CarnavalScene"), { ssr: false }),
  stpatricks: dynamic(() => import("./scenes/StPatricksScene"), { ssr: false }),
  pascoa: dynamic(() => import("./scenes/PascoaScene"), { ssr: false }),
  aniversario: dynamic(() => import("./scenes/AniversarioScene"), { ssr: false }),
  namorados: dynamic(() => import("./scenes/NamoradosScene"), { ssr: false }),
  junina: dynamic(() => import("./scenes/JuninaScene"), { ssr: false }),
  oktoberfest: dynamic(() => import("./scenes/OktoberfestScene"), { ssr: false }),
  halloween: dynamic(() => import("./scenes/HalloweenScene"), { ssr: false }),
  natal: dynamic(() => import("./scenes/NatalScene"), { ssr: false }),
  reveillon: dynamic(() => import("./scenes/ReveillonScene"), { ssr: false }),
  torneio: dynamic(() => import("./scenes/TorneioScene"), { ssr: false }),
};

export default function ThemeScene({
  theme,
  variant = "site",
  parts = FULL_PARTS,
  leaving = false,
}: {
  theme: SiteThemeId;
  variant?: SceneVariant;
  /** O que aparece (versão completa, minimalista ou personalizada). */
  parts?: SiteThemeParts;
  /** Tema que acabou de ser trocado: as camadas somem suavemente. */
  leaving?: boolean;
}) {
  if (theme === "default") return null;
  const Scene = SCENES[theme];
  return (
    <SceneVariantContext.Provider value={variant}>
      <ScenePartsContext.Provider value={parts}>
        <SceneLeavingContext.Provider value={leaving}>
          <Scene variant={variant} />
        </SceneLeavingContext.Provider>
      </ScenePartsContext.Provider>
    </SceneVariantContext.Provider>
  );
}
