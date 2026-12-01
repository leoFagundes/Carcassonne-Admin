/**
 * "Meus móveis": modelos 3D baixados da internet (arquivo .glb) e
 * importados na planta. O arquivo fica no Storage; aqui só os dados do
 * modelo (nome, medidas reais, qual lado é a frente e as imagens geradas na
 * importação: vista de cima para a planta 2D e miniatura para a lista).
 */

export type FurnitureCategory = "lugares" | "moveis" | "detalhes";

export const FURNITURE_CATEGORIES: { id: FurnitureCategory; label: string }[] = [
  { id: "moveis", label: "Móveis" },
  { id: "lugares", label: "Mesas e lugares" },
  { id: "detalhes", label: "Detalhes e decoração" },
];

export interface CustomFurniture {
  id: string;
  name: string;
  category: FurnitureCategory;
  /** Arquivo .glb no Storage (link de download e caminho, para apagar). */
  url: string;
  path: string;
  /** Vista de cima (planta 2D) e miniatura (lista), geradas ao importar. */
  top?: string;
  topPath?: string;
  thumb?: string;
  thumbPath?: string;
  /** Medidas reais em metros (largura, profundidade, altura). */
  w: number;
  d: number;
  h: number;
  /** Giro aplicado ao modelo para a frente dele ficar virada para a frente (graus). */
  rot: number;
  updatedAt?: number;
}

/** Pasta do Storage onde ficam os arquivos. */
export const FURNITURE_FOLDER = "furniture-models";
export const MAX_FURNITURE = 60;
export const MAX_MODEL_MB = 20;
export const MIN_SIZE = 0.05;
export const MAX_SIZE = 12;

const STORAGE_URL = /^https:\/\/firebasestorage\.googleapis\.com\//;
const STORAGE_PATH = new RegExp(`^${FURNITURE_FOLDER}/[\\w.-]{1,120}$`);

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const url = (v: unknown) => (typeof v === "string" && STORAGE_URL.test(v) && v.length <= 1000 ? v : undefined);
const path = (v: unknown) => (typeof v === "string" && STORAGE_PATH.test(v) ? v : undefined);

/** O id do modelo de um elemento da planta (null se não for um móvel importado). */
export function customModelId(el: { kind: string; variant?: string }): string | null {
  return el.kind === "custom" && el.variant ? el.variant : null;
}

export function sanitizeFurniture(raw: unknown): CustomFurniture | null {
  if (!isObj(raw)) return null;
  const id = str(raw.id, 40);
  const name = str(raw.name, 40);
  const file = url(raw.url);
  const filePath = path(raw.path);
  const w = num(raw.w);
  const d = num(raw.d);
  const h = num(raw.h);
  if (!/^[a-z0-9-]{1,40}$/i.test(id) || !name || !file || !filePath || w === null || d === null || h === null) return null;
  const category = FURNITURE_CATEGORIES.some((c) => c.id === raw.category) ? (raw.category as FurnitureCategory) : "moveis";
  const rot = num(raw.rot);
  const f: CustomFurniture = {
    id,
    name,
    category,
    url: file,
    path: filePath,
    w: clamp(w, MIN_SIZE, MAX_SIZE),
    d: clamp(d, MIN_SIZE, MAX_SIZE),
    h: clamp(h, MIN_SIZE, MAX_SIZE),
    rot: rot === null ? 0 : ((Math.round(rot / 90) * 90) % 360 + 360) % 360,
  };
  const top = url(raw.top);
  const topPath = path(raw.topPath);
  if (top && topPath) Object.assign(f, { top, topPath });
  const thumb = url(raw.thumb);
  const thumbPath = path(raw.thumbPath);
  if (thumb && thumbPath) Object.assign(f, { thumb, thumbPath });
  const updatedAt = num(raw.updatedAt);
  if (updatedAt !== null) f.updatedAt = updatedAt;
  return f;
}

/** A biblioteca salva em /floorPlan/customFurniture ({ list }). Ignora o que veio estragado. */
export function sanitizeLibrary(raw: unknown): CustomFurniture[] {
  const list = isObj(raw) && Array.isArray(raw.list) ? raw.list : [];
  const seen = new Set<string>();
  const out: CustomFurniture[] = [];
  for (const item of list) {
    const f = sanitizeFurniture(item);
    if (!f || seen.has(f.id)) continue;
    seen.add(f.id);
    out.push(f);
    if (out.length >= MAX_FURNITURE) break;
  }
  return out;
}

export function libraryForStorage(list: CustomFurniture[]): { list: CustomFurniture[] } {
  return { list: sanitizeLibrary({ list }) };
}

export function newId(prefix = "m"): string {
  return `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

/** "120 × 45 × 180 cm" (largura × profundidade × altura). */
export function sizeLabel(s: { w: number; d: number; h: number }): string {
  return `${Math.round(s.w * 100)} × ${Math.round(s.d * 100)} × ${Math.round(s.h * 100)} cm`;
}

/**
 * Medidas iniciais a partir do tamanho que veio no arquivo. Cada site usa uma
 * unidade (metro, centímetro, milímetro...): se ficar grande ou pequeno
 * demais para um móvel, troca de escala até caber (a pessoa ajusta depois).
 */
export function guessSize(raw: { w: number; d: number; h: number }): { w: number; d: number; h: number } {
  const big = Math.max(raw.w, raw.d, raw.h);
  if (!(big > 0)) return { w: 1, d: 1, h: 1 };
  let k = 1;
  for (const scale of [1, 0.01, 0.001, 0.0254, 100]) {
    if (big * scale >= 0.2 && big * scale <= 6) {
      k = scale;
      break;
    }
    k = 1.5 / big; // nada serviu: o lado maior vira 1,5 m
  }
  const r = (v: number) => clamp(Math.round(v * k * 100) / 100, MIN_SIZE, MAX_SIZE);
  return { w: r(raw.w), d: r(raw.d), h: r(raw.h) };
}
