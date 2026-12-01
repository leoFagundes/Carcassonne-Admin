"use client";

import { Component, Suspense, useMemo, type ReactNode } from "react";
import { useGLTF } from "@react-three/drei";
import { customModelId, type CustomFurniture } from "@/floorplan/furniture";
import type { PlanElement } from "@/floorplan/types";
import { B } from "./mesh3d";
import { useCustomFurniture } from "./customFurnitureStore";
import { fitModel } from "./importedModel";

/** Se o arquivo não abrir (apagado, sem internet...), mostra a caixa no lugar em vez de quebrar a cena. */
class LoadGuard extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.error("Erro ao abrir o modelo 3D:", error);
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function LoadedModel({ model, w, d }: { model: CustomFurniture; w: number; d: number }) {
  const { scene } = useGLTF(model.url);
  const obj = useMemo(() => fitModel(scene, model.rot, { w, d, h: model.h }), [scene, model.rot, model.h, w, d]);
  return <primitive object={obj} />;
}

/** Modelo 3D importado na cena, esticado para o tamanho do elemento na planta. */
export function CustomModel3D({ el, selected }: { el: PlanElement; selected?: boolean }) {
  const lib = useCustomFurniture();
  const id = customModelId(el);
  const model = id ? lib.get(id) : undefined;
  const h = model?.h ?? 0.6;
  // Enquanto carrega (ou se o modelo sumiu): uma caixa translúcida do tamanho dele
  const box = <B s={[el.w, h, el.d]} p={[0, h / 2, 0]} c={0x8a6a4a} o={{ opacity: 0.35 }} />;
  return (
    <group>
      {model ? (
        <LoadGuard key={model.url} fallback={box}>
          <Suspense fallback={box}>
            <LoadedModel model={model} w={el.w} d={el.d} />
          </Suspense>
        </LoadGuard>
      ) : (
        box
      )}
      {selected && <B s={[el.w + 0.16, 0.02, el.d + 0.16]} p={[0, 0.012, 0]} c={0xe6c56b} o={{ emissive: 0xe6c56b, emissiveIntensity: 0.8 }} shadow={false} />}
    </group>
  );
}
