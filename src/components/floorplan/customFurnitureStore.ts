"use client";

import { useSyncExternalStore } from "react";
import FloorPlanRepository from "@/services/repositories/FloorPlanRepository";
import type { CustomFurniture } from "@/floorplan/furniture";

/**
 * Biblioteca de "Meus móveis", compartilhada por tudo que desenha a planta
 * (2D, 3D, miniaturas, impressão, mapa do site). Fica fora do React de
 * propósito: o 3D roda noutro "React" (react-three-fiber) e assim os dois
 * leem a mesma lista. A assinatura no banco abre no primeiro uso e fecha
 * quando ninguém mais usa.
 */

let library = new Map<string, CustomFurniture>();
let list: CustomFurniture[] = [];
const listeners = new Set<() => void>();
let unsubscribe: (() => void) | null = null;
let closeTimer: ReturnType<typeof setTimeout> | null = null;

function emit() {
  for (const l of listeners) l();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (closeTimer) {
    clearTimeout(closeTimer);
    closeTimer = null;
  }
  if (!unsubscribe) {
    unsubscribe = FloorPlanRepository.subscribeCustomFurniture((next) => {
      list = next;
      library = new Map(next.map((f) => [f.id, f]));
      emit();
    });
  }
  return () => {
    listeners.delete(listener);
    // Espera um pouco antes de fechar (troca de tela não reabre a assinatura)
    if (!listeners.size && unsubscribe) {
      closeTimer = setTimeout(() => {
        if (listeners.size) return;
        unsubscribe?.();
        unsubscribe = null;
      }, 5000);
    }
  };
}

/** Os modelos por id (atualiza sozinho quando alguém salva). */
export function useCustomFurniture(): Map<string, CustomFurniture> {
  return useSyncExternalStore(
    subscribe,
    () => library,
    () => library,
  );
}

/** A lista na ordem salva (para a paleta). */
export function useCustomFurnitureList(): CustomFurniture[] {
  return useSyncExternalStore(
    subscribe,
    () => list,
    () => list,
  );
}

/** Mostra na hora o que acabou de ser salvo (antes de o banco confirmar). */
export function setCustomFurnitureLocally(next: CustomFurniture[]) {
  list = next;
  library = new Map(next.map((f) => [f.id, f]));
  emit();
}
