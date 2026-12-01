"use client";

import { useCallback, useEffect, useState } from "react";
import FloorPlanRepository from "@/services/repositories/FloorPlanRepository";
import ShelfRepository from "@/services/repositories/ShelfRepository";
import BoardgameRepository from "@/services/repositories/BoardGameRepository";
import { useSiteConfig } from "@/contexts/siteConfigProvider";
import { SEED_PLAN } from "@/floorplan/seed";
import { clientLocations, publicPlan, publicShelves } from "@/floorplan/publicMap";
import type { CatalogGame, GameLocation, ShelfCategory, ShelfContent } from "@/floorplan/shelves";
import type { FloorPlan } from "@/floorplan/types";

/** Tudo o que o mapa do site precisa, já filtrado para os clientes. */
export interface PublicMapData {
  /** Planta para desenhar (sem o que está escondido). */
  plan: FloorPlan;
  /** Planta inteira (os nomes "Armário 2" são contados nela, iguais aos do admin). */
  fullPlan: FloorPlan;
  /** O gerente liberou mostrar onde ficam os jogos. */
  clientGames: boolean;
  /** Armários (vazio quando os jogos não estão liberados). */
  contents: Map<string, ShelfContent>;
  customs: ShelfCategory[];
  /** Jogos visíveis da Coleção. */
  catalog: CatalogGame[];
  located: Map<string, GameLocation[]>;
}

export type PublicMapState = { status: "loading" } | { status: "error" } | { status: "ready"; data: PublicMapData };

/** Carrega uma vez (o cliente não precisa ver mudanças ao vivo). */
export async function loadPublicMap(): Promise<PublicMapData> {
  const [stored, settings] = await Promise.all([FloorPlanRepository.getPlan(), FloorPlanRepository.getSettings()]);
  const fullPlan: FloorPlan = stored ?? SEED_PLAN;
  const plan = publicPlan(fullPlan);
  if (!settings.clientGames) {
    return { plan, fullPlan, clientGames: false, contents: new Map(), customs: [], catalog: [], located: new Map() };
  }
  const [rawContents, customs, games] = await Promise.all([ShelfRepository.getAll(), ShelfRepository.getCategories(), BoardgameRepository.getAll()]);
  const hidden = new Set(games.filter((g) => !g.isVisible).map((g) => g.id));
  const contents = publicShelves(rawContents, hidden);
  const catalog: CatalogGame[] = games
    .filter((g) => g.isVisible)
    .map((g) => ({
      id: g.id,
      name: g.name,
      image: g.image || undefined,
      types: Array.isArray(g.types) ? g.types : [],
    }));
  return { plan, fullPlan, clientGames: true, contents, customs, catalog, located: clientLocations(fullPlan, contents) };
}

/** O mapa do site: carregando, com erro (e um "tentar de novo") ou pronto. */
export function usePublicMap(): { state: PublicMapState; retry: () => void } {
  const [state, setState] = useState<PublicMapState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    setState({ status: "loading" });
    loadPublicMap()
      .then((data) => alive && setState({ status: "ready", data }))
      .catch((error) => {
        console.error("Erro ao carregar o mapa do salão:", error);
        if (alive) setState({ status: "error" });
      });
    return () => {
      alive = false;
    };
  }, [attempt]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { state, retry };
}

/**
 * Para a Ludoteca: onde fica cada jogo, ou null quando o "Ver no salão" não
 * deve aparecer (gerente não liberou, página do mapa desligada ou erro).
 * Só lê os armários depois de saber que está liberado.
 */
export function useClientGameSpots(enabled = true): Map<string, GameLocation[]> | null {
  const configs = useSiteConfig();
  const mapOff = !enabled || !!configs?.disabledAreas?.salao;
  const [spots, setSpots] = useState<Map<string, GameLocation[]> | null>(null);
  useEffect(() => {
    if (!configs || mapOff) return;
    let alive = true;
    (async () => {
      const settings = await FloorPlanRepository.getSettings();
      if (!settings.clientGames || !alive) return;
      const [stored, contents] = await Promise.all([FloorPlanRepository.getPlan(), ShelfRepository.getAll()]);
      if (alive) setSpots(clientLocations(stored ?? SEED_PLAN, contents));
    })().catch((error) => console.error("Erro ao ver onde ficam os jogos:", error));
    return () => {
      alive = false;
    };
  }, [configs, mapOff]);
  return mapOff ? null : spots;
}
