import * as THREE from "three";
import { DRACOLoader, GLTFLoader, MeshoptDecoder } from "three-stdlib";

/** O mesmo decodificador que o drei usa (modelos comprimidos com Draco). */
const DRACO_PATH = "https://www.gstatic.com/draco/versioned/decoders/1.5.5/";

let loader: GLTFLoader | null = null;
function gltfLoader(): GLTFLoader {
  if (!loader) {
    loader = new GLTFLoader();
    const draco = new DRACOLoader();
    draco.setDecoderPath(DRACO_PATH);
    loader.setDRACOLoader(draco);
    loader.setMeshoptDecoder(MeshoptDecoder());
  }
  return loader;
}

/** Abre um .glb (bytes do arquivo escolhido ou link já salvo). */
export async function loadGlb(source: ArrayBuffer | string): Promise<THREE.Object3D> {
  const l = gltfLoader();
  const gltf = typeof source === "string" ? await l.loadAsync(source) : await new Promise<{ scene: THREE.Object3D }>((res, rej) => l.parse(source, "", res, rej));
  if (!gltf.scene) throw new Error("O arquivo não tem nenhum objeto 3D.");
  return gltf.scene;
}

/** Medidas do modelo como veio no arquivo, já girado (largura x, profundidade z, altura y). */
export function rawSize(scene: THREE.Object3D, rot: number): { w: number; d: number; h: number } {
  const turn = new THREE.Group();
  turn.rotation.y = (-rot * Math.PI) / 180;
  turn.add(scene.clone(true));
  turn.updateMatrixWorld(true);
  const s = new THREE.Box3().setFromObject(turn).getSize(new THREE.Vector3());
  return { w: s.x, d: s.z, h: s.y };
}

/**
 * O modelo pronto para a cena: girado (frente para +z), apoiado no chão,
 * centrado e esticado para as medidas pedidas (em metros).
 */
export function fitModel(scene: THREE.Object3D, rot: number, size: { w: number; d: number; h: number }): THREE.Group {
  const inner = scene.clone(true);
  inner.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
  });
  const turn = new THREE.Group();
  turn.rotation.y = (-rot * Math.PI) / 180;
  turn.add(inner);
  turn.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(turn);
  const c = box.getCenter(new THREE.Vector3());
  const s = box.getSize(new THREE.Vector3());
  const mid = new THREE.Group();
  mid.position.set(-c.x, -box.min.y, -c.z);
  mid.add(turn);
  const out = new THREE.Group();
  const k = (want: number, have: number) => (have > 1e-6 ? want / have : 1);
  out.scale.set(k(size.w, s.x), k(size.h, s.y), k(size.d, s.z));
  out.add(mid);
  return out;
}

/**
 * Foto do modelo com fundo transparente: "top" = visto de cima (a frente
 * embaixo, igual à planta 2D) e "thumb" = miniatura em 3/4 para a lista.
 */
export async function snapshot(model: THREE.Object3D, size: { w: number; d: number; h: number }, kind: "top" | "thumb"): Promise<Blob> {
  const long = Math.max(size.w, size.d);
  const W = kind === "top" ? Math.round((512 * size.w) / long) : 256;
  const H = kind === "top" ? Math.round((512 * size.d) / long) : 256;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  try {
    renderer.setPixelRatio(1);
    renderer.setSize(Math.max(8, W), Math.max(8, H), false);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x3a3028, 1.4));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(2, 6, 4);
    scene.add(sun);
    scene.add(model.clone(true));
    let camera: THREE.Camera;
    if (kind === "top") {
      const cam = new THREE.OrthographicCamera(-size.w / 2, size.w / 2, size.d / 2, -size.d / 2, 0.01, size.h + 20);
      cam.position.set(0, size.h + 10, 0);
      cam.up.set(0, 0, -1); // o fundo do móvel em cima da imagem, a frente embaixo
      cam.lookAt(0, 0, 0);
      camera = cam;
    } else {
      const cam = new THREE.PerspectiveCamera(32, 1, 0.01, 200);
      const radius = 0.5 * Math.hypot(size.w, size.d, size.h);
      const dist = radius / Math.sin(((32 / 2) * Math.PI) / 180);
      const dir = new THREE.Vector3(0.9, 0.7, 1.3).normalize();
      cam.position.copy(dir.multiplyScalar(dist)).add(new THREE.Vector3(0, size.h / 2, 0));
      cam.lookAt(0, size.h / 2, 0);
      camera = cam;
    }
    renderer.render(scene, camera);
    const blob = await new Promise<Blob | null>((res) => renderer.domElement.toBlob(res, "image/png"));
    if (!blob) throw new Error("Não deu para gerar a imagem do modelo.");
    return blob;
  } finally {
    renderer.dispose();
    renderer.forceContextLoss();
  }
}
