"use client";

import { customModelId } from "@/floorplan/furniture";
import type { PlanElement } from "@/floorplan/types";
import { useCustomFurniture } from "./customFurnitureStore";

const U = 100; // desenho em cm (igual ao shapes2d)

/** Modelo 3D importado na planta 2D: a foto de cima tirada na importação. */
export function CustomShape2D({ el, opacity = 1 }: { el: PlanElement; opacity?: number }) {
  const lib = useCustomFurniture();
  const id = customModelId(el);
  const model = id ? lib.get(id) : undefined;
  const w = el.w * U;
  const d = el.d * U;
  if (model?.top) {
    return (
      <g opacity={opacity}>
        <image href={model.top} x={-w / 2} y={-d / 2} width={w} height={d} preserveAspectRatio="none" />
      </g>
    );
  }
  // Sem a foto (ou modelo apagado): um contorno com o nome ou "?"
  return (
    <g opacity={opacity}>
      <rect x={-w / 2} y={-d / 2} width={w} height={d} rx={4} fill="#3a2a1e" fillOpacity={0.55} stroke="#e6c56b" strokeOpacity={0.5} strokeDasharray={model ? undefined : "6 4"} strokeWidth={2} />
      {!model && (
        <text textAnchor="middle" dominantBaseline="central" fontSize={Math.min(w, d) * 0.5} fill="#e6c56b" fillOpacity={0.6}>
          ?
        </text>
      )}
    </g>
  );
}
