"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Canvas, useThree } from "@react-three/fiber";
import { Html, OrbitControls } from "@react-three/drei";
import type * as THREE from "three";
import { LuExternalLink, LuFileBox, LuLink2, LuLink2Off, LuRotateCcw, LuRotateCw, LuTrash2, LuUpload, LuUser } from "react-icons/lu";
import { useBackToClose } from "@/components/useBackToClose";
import {
  FURNITURE_CATEGORIES,
  MAX_MODEL_MB,
  MAX_SIZE,
  MIN_SIZE,
  guessSize,
  newId,
  sizeLabel,
  type CustomFurniture,
  type FurnitureCategory,
} from "@/floorplan/furniture";
import { fitModel, loadGlb, rawSize, snapshot } from "@/components/floorplan/importedModel";
import { uploadFurnitureFile } from "@/services/repositories/FurnitureFiles";
import { useConfirm } from "@/contexts/confirmProvider";

type Size = { w: number; d: number; h: number };
const cm = (m: number) => Math.round(m * 100);
/** Distância da pessoa de comparação até o móvel. */
const PERSON_GAP = 0.35;
const clampSize = (m: number) => Math.min(MAX_SIZE, Math.max(MIN_SIZE, Math.round(m * 100) / 100));

/** Câmera: enquadra o modelo quando ele muda de tamanho ou de arquivo. */
function CameraFit({ size, person, fitKey }: { size: Size; person: boolean; fitKey: string }) {
  const { camera, controls } = useThree() as unknown as { camera: THREE.PerspectiveCamera; controls: { target: THREE.Vector3; update: () => void } | null };
  useEffect(() => {
    // Enquadra o móvel e, se estiver ligada, a pessoa ao lado (à esquerda)
    const extra = person ? PERSON_GAP + 0.2 : 0;
    const h = Math.max(size.h, person ? 1.75 : 0);
    const cx = -extra / 2;
    const r = Math.max(0.5, size.w + extra, size.d, h);
    camera.position.set(cx + r * 0.95, h * 0.55 + r * 0.75, r * 2.1);
    camera.lookAt(cx, h / 2, 0);
    if (controls) {
      controls.target.set(cx, h / 2, 0);
      controls.update();
    }
    // Só quando troca o arquivo ou o giro (não a cada centímetro mudado)
  }, [fitKey, person, controls]);
  return null;
}

function Preview({ scene, rot, size, person }: { scene: THREE.Object3D; rot: number; size: Size; person: boolean }) {
  const obj = useMemo(() => fitModel(scene, rot, size), [scene, rot, size]);
  const floor = Math.max(3, size.w * 2.5, size.d * 2.5);
  return (
    <Canvas shadows dpr={[1, 2]} camera={{ fov: 40, near: 0.02, far: 200, position: [2, 2, 3] }} style={{ touchAction: "none" }}>
      <color attach="background" args={["#17130f"]} />
      <hemisphereLight args={[0xfff3df, 0x2a1f16, 0.9]} />
      <ambientLight intensity={0.3} />
      <directionalLight position={[3, 6, 4]} intensity={1.6} castShadow shadow-mapSize={[1024, 1024]} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.002, 0]} receiveShadow>
        <planeGeometry args={[floor, floor]} />
        <meshStandardMaterial color={0x2a2119} roughness={1} />
      </mesh>
      <gridHelper args={[floor, Math.round(floor * 10), 0x5a4632, 0x3a2e22]} position={[0, 0.001, 0]} />
      <primitive object={obj} />
      {/* A frente do móvel: a seta dourada no chão aponta para onde ele fica virado na planta */}
      <group position={[0, 0.004, size.d / 2 + 0.12]} rotation={[-Math.PI / 2, 0, 0]}>
        <mesh position={[0, -0.09, 0]}>
          <planeGeometry args={[0.05, 0.14]} />
          <meshBasicMaterial color={0xe6c56b} />
        </mesh>
        <mesh position={[0, -0.2, 0]}>
          <circleGeometry args={[0.1, 3, -Math.PI / 2]} />
          <meshBasicMaterial color={0xe6c56b} />
        </mesh>
      </group>
      {/* Pessoa de 1,70 m ao lado, para conferir o tamanho */}
      {person && (
        <group position={[-(size.w / 2 + PERSON_GAP), 0, 0]}>
          <mesh position={[0, 0.72, 0]} castShadow>
            <capsuleGeometry args={[0.17, 1.0, 6, 16]} />
            <meshStandardMaterial color={0x8fb6d8} transparent opacity={0.55} />
          </mesh>
          <mesh position={[0, 1.58, 0]} castShadow>
            <sphereGeometry args={[0.12, 20, 14]} />
            <meshStandardMaterial color={0x8fb6d8} transparent opacity={0.55} />
          </mesh>
          <Html position={[0, 1.82, 0]} center style={{ pointerEvents: "none" }}>
            <span className="whitespace-nowrap rounded-full bg-sky-200 px-2 py-0.5 text-[10px] font-bold text-black">1,70 m</span>
          </Html>
        </group>
      )}
      <OrbitControls makeDefault enableDamping={false} maxPolarAngle={Math.PI / 2 - 0.01} minDistance={0.3} maxDistance={40} />
      <CameraFit size={size} person={person} fitKey={`${scene.uuid}-${rot}`} />
    </Canvas>
  );
}

function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="flex items-baseline justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-primary-gold/65">{label}</span>
        {hint && <span className="truncate text-[10px] text-primary-gold/40">{hint}</span>}
      </span>
      {children}
    </div>
  );
}

/** Centímetros: digita e confirma ao sair do campo (ou Enter). */
function CmInput({ label, value, onChange }: { label: string; value: number; onChange: (m: number) => void }) {
  const [text, setText] = useState(String(cm(value)));
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    if (!editing) setText(String(cm(value)));
  }, [value, editing]);
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-primary-gold/50">{label}</span>
      <span className="flex h-9 items-center rounded-lg border border-primary-gold/20 bg-primary-black/70 pr-2 focus-within:border-primary-gold/60">
        <input
          inputMode="numeric"
          value={text}
          onFocus={(e) => {
            setEditing(true);
            e.currentTarget.select();
          }}
          onChange={(e) => setText(e.target.value.replace(/\D/g, ""))}
          onBlur={() => {
            setEditing(false);
            const n = Number(text);
            if (text && n > 0) onChange(clampSize(n / 100));
            else setText(String(cm(value)));
          }}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          className="w-full min-w-0 bg-transparent px-2.5 text-sm text-primary-gold outline-none"
        />
        <span className="text-[10px] text-primary-gold/40">cm</span>
      </span>
    </label>
  );
}

const fileProblem = (f: File): string | null => {
  const name = f.name.toLowerCase();
  if (name.endsWith(".gltf")) return "Esse é o formato .gltf (vem em vários arquivos). Baixe a versão “glTF Binary” (.glb), que vem num arquivo só.";
  if (!name.endsWith(".glb")) return "Use um arquivo .glb. Nos sites de modelos 3D, escolha baixar em “glTF Binary” ou “GLB”.";
  if (f.size > MAX_MODEL_MB * 1024 * 1024) return `O arquivo tem ${(f.size / 1024 / 1024).toFixed(1)} MB; o limite é ${MAX_MODEL_MB} MB. Procure uma versão mais leve (low poly).`;
  return null;
};

/**
 * Importar um modelo 3D baixado da internet (.glb): mostra em 3D, acerta
 * qual lado é a frente e as medidas reais, e salva em Meus móveis.
 */
export default function FurnitureImport({
  initial,
  inUse,
  saving,
  onSave,
  onDelete,
  onClose,
}: {
  /** Modelo a editar; null = importar um novo. */
  initial: CustomFurniture | null;
  inUse: number;
  saving: boolean;
  onSave: (f: CustomFurniture) => void;
  onDelete?: () => void;
  onClose: () => void;
}) {
  const ask = useConfirm();
  const [file, setFile] = useState<File | null>(null);
  const [scene, setScene] = useState<THREE.Object3D | null>(null);
  const [loading, setLoading] = useState(!!initial);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState(initial?.name ?? "");
  const [category, setCategory] = useState<FurnitureCategory>(initial?.category ?? "moveis");
  const [rot, setRot] = useState(initial?.rot ?? 0);
  const [size, setSize] = useState<Size>(initial ? { w: initial.w, d: initial.d, h: initial.h } : { w: 1, d: 1, h: 1 });
  const [lock, setLock] = useState(true);
  const [person, setPerson] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  // Editando: abre o arquivo já salvo
  useEffect(() => {
    if (!initial) return;
    let alive = true;
    loadGlb(initial.url)
      .then((s) => alive && setScene(s))
      .catch((e) => {
        console.error(e);
        if (alive) setError("Não deu para abrir o arquivo deste modelo. Você pode trocar por outro arquivo.");
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [initial]);

  const pick = async (f: File | undefined) => {
    if (!f) return;
    const problem = fileProblem(f);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const s = await loadGlb(await f.arrayBuffer());
      setFile(f);
      setScene(s);
      setRot(0);
      setSize(guessSize(rawSize(s, 0)));
      if (!name.trim()) {
        const base = f.name.replace(/\.glb$/i, "").replace(/[_-]+/g, " ").trim();
        setName(base.charAt(0).toUpperCase() + base.slice(1, 40));
      }
    } catch (e) {
      console.error(e);
      setError("Não deu para abrir esse arquivo. Ele pode estar estragado ou usar algo que o navegador não lê; tente outro modelo.");
    } finally {
      setLoading(false);
    }
  };

  const turn = (delta: number) => {
    setRot((r) => (r + delta + 360) % 360);
    // Girar 90° troca largura e profundidade
    setSize((s) => ({ w: s.d, d: s.w, h: s.h }));
  };
  const changeSize = (key: keyof Size, m: number) =>
    setSize((s) => {
      if (!lock) return { ...s, [key]: m };
      const k = m / s[key];
      return { w: clampSize(s.w * k), d: clampSize(s.d * k), h: clampSize(s.h * k), [key]: m };
    });

  const problems = [...(!scene ? ["Escolha o arquivo do modelo."] : []), ...(!name.trim() ? ["Dê um nome ao móvel."] : [])];
  const dirty = !!file || (initial ? name !== initial.name || category !== initial.category || rot !== initial.rot || cm(size.w) !== cm(initial.w) || cm(size.d) !== cm(initial.d) || cm(size.h) !== cm(initial.h) : !!name);

  const save = async () => {
    setTried(true);
    if (problems.length || !scene || busy || saving) return;
    const id = initial?.id ?? newId("m");
    const stamp = Date.now().toString(36);
    try {
      let glb = initial ? { url: initial.url, path: initial.path } : null;
      if (file) {
        setBusy(`Enviando o modelo (${(file.size / 1024 / 1024).toFixed(1)} MB)…`);
        glb = await uploadFurnitureFile(`${id}-${stamp}.glb`, file, "model/gltf-binary");
      }
      if (!glb) return;
      let pics: Pick<CustomFurniture, "top" | "topPath" | "thumb" | "thumbPath"> = initial ? { top: initial.top, topPath: initial.topPath, thumb: initial.thumb, thumbPath: initial.thumbPath } : {};
      // As imagens mudam se mudou o arquivo, o giro ou a proporção
      const shapeChanged = !initial || !!file || rot !== initial.rot || cm(size.w) !== cm(initial.w) || cm(size.d) !== cm(initial.d) || cm(size.h) !== cm(initial.h) || !initial.top;
      if (shapeChanged) {
        setBusy("Gerando a vista de cima e a miniatura…");
        const fitted = fitModel(scene, rot, size);
        const [topBlob, thumbBlob] = [await snapshot(fitted, size, "top"), await snapshot(fitted, size, "thumb")];
        const [top, thumb] = await Promise.all([
          uploadFurnitureFile(`${id}-${stamp}-top.png`, topBlob, "image/png"),
          uploadFurnitureFile(`${id}-${stamp}-thumb.png`, thumbBlob, "image/png"),
        ]);
        pics = { top: top.url, topPath: top.path, thumb: thumb.url, thumbPath: thumb.path };
      }
      setBusy(null);
      onSave({ id, name: name.trim(), category, url: glb.url, path: glb.path, ...pics, w: size.w, d: size.d, h: size.h, rot });
    } catch (e) {
      console.error(e);
      setBusy(null);
      setError("Não deu para enviar o modelo. Confira a internet e tente de novo.");
    }
  };
  const close = async () => {
    if (busy) return;
    if (dirty && !(await ask({ title: "Sair sem salvar?", message: "O que mudou neste modelo vai se perder.", confirmLabel: "Sair sem salvar", danger: true }))) return;
    onClose();
  };

  // Enviando ou com mudanças não salvas: continua aberta (o "voltar" pergunta antes)
  useBackToClose(
    true,
    () => {
      void close();
      return !busy && !dirty;
    },
    { esc: false },
  );

  const waiting = busy ?? (saving ? "Salvando…" : null);

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={initial ? `Editar ${initial.name}` : "Importar modelo 3D"} className="fixed inset-0 z-[70] flex flex-col bg-[#100d0b]/[0.98] text-primary-gold">
      <header className="flex flex-wrap items-center gap-2 border-b border-primary-gold/15 px-3 py-2.5 sm:px-5">
        <span className="flex items-center gap-2 text-sm font-bold">
          <LuFileBox size={17} /> {initial ? "Editar modelo 3D" : "Importar modelo 3D"}
        </span>
        {scene && <span className="hidden text-[11px] text-primary-gold/45 sm:inline">{sizeLabel(size)}</span>}
        <span className="ml-auto flex items-center gap-1.5">
          <button type="button" onClick={close} disabled={!!waiting} className="h-9 rounded-lg border border-primary-gold/25 px-3 text-xs text-primary-gold/75 hover:border-primary-gold/60 hover:text-primary-gold disabled:opacity-40">
            Cancelar
          </button>
          <button type="button" onClick={save} disabled={!!waiting} className="h-9 rounded-lg bg-primary-gold px-4 text-xs font-bold text-primary-black hover:bg-primary-gold/90 disabled:opacity-60">
            {waiting ?? (initial ? "Salvar" : "Importar")}
          </button>
        </span>
      </header>
      {tried && problems.length > 0 && <p className="border-b border-invalid-color/30 bg-invalid-color/10 px-5 py-1.5 text-xs text-invalid-color">{problems.join(" ")}</p>}

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Prévia / área para soltar o arquivo */}
        <div className="flex shrink-0 flex-col p-3 lg:min-h-0 lg:flex-1 lg:shrink">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDrag(true);
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDrag(false);
              void pick(e.dataTransfer.files[0]);
            }}
            className={`relative h-[42vh] min-h-[240px] overflow-hidden rounded-2xl border lg:h-auto lg:flex-1 ${drag ? "border-2 border-dashed border-primary-gold" : "border-primary-gold/15"}`}
          >
            {scene ? (
              <>
                <Preview scene={scene} rot={rot} size={size} person={person} />
                <span className="pointer-events-none absolute inset-x-3 bottom-2 text-center text-[11px] text-primary-gold/50">Arraste para girar a vista · rodinha aproxima · solte outro arquivo aqui para trocar</span>
              </>
            ) : (
              <button type="button" onClick={() => input.current?.click()} disabled={loading} className="flex h-full w-full flex-col items-center justify-center gap-2 p-6 text-center hover:bg-primary-gold/[0.03]">
                <LuUpload size={30} className="text-primary-gold/60" />
                <span className="text-sm font-semibold text-primary-gold/80">{loading ? "Abrindo o modelo…" : "Escolha ou solte aqui o arquivo .glb"}</span>
                <span className="max-w-sm text-xs text-primary-gold/45">Até {MAX_MODEL_MB} MB. Modelos “low poly” ficam mais leves e rápidos na planta.</span>
              </button>
            )}
          </div>
        </div>

        {/* Painel */}
        <aside className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto border-t border-primary-gold/15 p-3 sm:p-4 lg:w-[380px] lg:flex-none lg:shrink-0 lg:border-l lg:border-t-0">
          <input ref={input} type="file" accept=".glb,model/gltf-binary" className="hidden" onChange={(e) => void pick(e.target.files?.[0] ?? undefined)} />
          {error && <p className="rounded-xl border border-invalid-color/40 bg-invalid-color/10 p-2.5 text-xs text-invalid-color">{error}</p>}

          <Field label="Arquivo">
            <button
              type="button"
              onClick={() => input.current?.click()}
              disabled={loading || !!waiting}
              className="flex items-center gap-2 rounded-xl border border-dashed border-primary-gold/35 px-3 py-2.5 text-left text-xs text-primary-gold/80 hover:border-primary-gold/70 hover:text-primary-gold disabled:opacity-50"
            >
              <LuUpload size={15} className="shrink-0" />
              <span className="min-w-0 flex-1 truncate">{file ? file.name : initial ? "Trocar o arquivo .glb" : "Escolher arquivo .glb"}</span>
              {file && <span className="shrink-0 text-[10px] text-primary-gold/45">{(file.size / 1024 / 1024).toFixed(1)} MB</span>}
            </button>
            {!initial && (
              <p className="text-[11px] leading-snug text-primary-gold/50">
                Onde achar: no{" "}
                <a href="https://sketchfab.com/search?features=downloadable&type=models" target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-primary-gold/80 underline underline-offset-2">
                  Sketchfab <LuExternalLink size={10} />
                </a>{" "}
                (baixe em “glTF Binary .glb”) ou no{" "}
                <a href="https://poly.pizza" target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-primary-gold/80 underline underline-offset-2">
                  Poly Pizza <LuExternalLink size={10} />
                </a>
                . Confira a licença do modelo.
              </p>
            )}
          </Field>

          <Field label="Nome">
            <input
              value={name}
              maxLength={40}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Sofá de couro"
              className={`h-9 rounded-lg border bg-primary-black/70 px-3 text-sm outline-none placeholder:text-primary-gold/30 focus:border-primary-gold/60 ${tried && !name.trim() ? "border-invalid-color/60" : "border-primary-gold/20"}`}
            />
          </Field>

          <Field label="Onde aparece na lista">
            <select value={category} onChange={(e) => setCategory(e.target.value as FurnitureCategory)} className="h-9 rounded-lg border border-primary-gold/20 bg-primary-black/70 px-2 text-sm outline-none focus:border-primary-gold/60">
              {FURNITURE_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id} className="bg-primary-black">
                  {c.label}
                </option>
              ))}
            </select>
          </Field>

          {scene && (
            <>
              <Field label="Qual lado é a frente?" hint={`girado ${rot}°`}>
                <p className="text-[11px] leading-snug text-primary-gold/50">Gire até a frente do móvel ficar virada para a seta dourada no chão.</p>
                <div className="grid grid-cols-2 gap-1.5">
                  <button type="button" onClick={() => turn(-90)} className="flex h-9 items-center justify-center gap-1.5 rounded-lg border border-primary-gold/25 text-xs font-semibold text-primary-gold/80 hover:border-primary-gold/60 hover:text-primary-gold">
                    <LuRotateCcw size={14} /> Girar 90°
                  </button>
                  <button type="button" onClick={() => turn(90)} className="flex h-9 items-center justify-center gap-1.5 rounded-lg border border-primary-gold/25 text-xs font-semibold text-primary-gold/80 hover:border-primary-gold/60 hover:text-primary-gold">
                    Girar 90° <LuRotateCw size={14} />
                  </button>
                </div>
              </Field>

              <Field
                label="Medidas reais"
                hint={
                  <button type="button" onClick={() => setLock((v) => !v)} className="flex items-center gap-1 text-primary-gold/60 hover:text-primary-gold" title="Mudar uma medida muda as outras na mesma proporção">
                    {lock ? <LuLink2 size={12} /> : <LuLink2Off size={12} />} {lock ? "proporção travada" : "proporção livre"}
                  </button>
                }
              >
                <div className="grid grid-cols-3 gap-2">
                  <CmInput label="Largura" value={size.w} onChange={(m) => changeSize("w", m)} />
                  <CmInput label="Profund." value={size.d} onChange={(m) => changeSize("d", m)} />
                  <CmInput label="Altura" value={size.h} onChange={(m) => changeSize("h", m)} />
                </div>
                <label className="flex cursor-pointer items-center gap-2 text-[11px] text-primary-gold/60">
                  <input type="checkbox" checked={person} onChange={(e) => setPerson(e.target.checked)} className="accent-[#e6c56b]" />
                  <LuUser size={12} /> Mostrar uma pessoa de 1,70 m para comparar
                </label>
              </Field>
            </>
          )}

          <div className="mt-auto flex flex-col gap-2 pt-2">
            {inUse > 0 && (
              <p className="text-center text-[11px] text-primary-gold/45">
                {inUse} {inUse === 1 ? "móvel deste modelo está" : "móveis deste modelo estão"} na planta e mudam junto ao salvar.
              </p>
            )}
            {initial && onDelete && (
              <button
                type="button"
                onClick={onDelete}
                disabled={!!waiting}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-invalid-color/30 py-2 text-xs font-semibold text-invalid-color/80 hover:border-invalid-color/60 hover:text-invalid-color disabled:opacity-50"
              >
                <LuTrash2 size={13} /> Apagar este modelo
              </button>
            )}
          </div>
        </aside>
      </div>
    </div>,
    document.body,
  );
}
