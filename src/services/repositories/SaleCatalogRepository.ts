import { collection, deleteField, doc, FieldPath, getDoc, getDocs, onSnapshot, setDoc, updateDoc } from "firebase/firestore";
import { notifyPublicChange } from "@/services/publicData";
import { db } from "@/services/firebaseConfig";
import { sanitizeComboSale, sanitizeMenuSale, type ComboSale, type MenuSale, type SaleAddon } from "@/pedidos/catalog";
import { PEDIDOS_CONFIG_COLLECTION, PEDIDOS_CONFIG_DOC, sanitizeAddonLists, sanitizePedidosConfig, type AddonList, type CodeRange, type PedidosConfig } from "@/pedidos/config";
import { EXTRAS_DOC, sanitizeExtras, type InternalItem } from "@/pedidos/extras";
import { SOLD_OUT_DOC, sanitizeSoldOut, type SoldOutDoc } from "@/pedidos/soldOutItems";

// Cardápio de vendas (Pedidos): lê os itens e combos do cardápio e grava SÓ o
// campo "sale" de cada um. As regras (firestore.rules) não deixam esta
// gravação mexer em mais nada do item.

export type SaleItem = {
  id: string;
  name: string;
  /** Categoria e subcategoria do cardápio. */
  type: string;
  subtype: string;
  /** Preço como aparece no cardápio (texto). */
  value: string;
  observation: string[];
  /** Escolhas do item (acompanhamentos, sabores). */
  sideDish: string[];
  isVisible: boolean;
  /** Para o card de detalhes do Lançar (segurar o item). */
  description?: string;
  image?: string;
  isVegan?: boolean;
  sale: MenuSale | null;
};

export type SaleCombo = { id: string; name: string; value: string; description: string; sale: ComboSale | null };

export type CategoryOrder = { name: string; order: number; illustration?: string; subtypes: { name: string; order: number; illustration?: string }[] };

const str = (v: unknown) => (typeof v === "string" ? v : "");
const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x.trim()) : []);

export async function loadSaleCatalog(): Promise<{ items: SaleItem[]; combos: SaleCombo[]; categories: CategoryOrder[] }> {
  const [itemsSnap, combosSnap, orderSnap] = await Promise.all([
    getDocs(collection(db, "menuItems")),
    getDocs(collection(db, "combos")),
    getDocs(collection(db, "typesOrder")),
  ]);
  const items = itemsSnap.docs.map((d): SaleItem => {
    const r = d.data();
    return {
      id: d.id,
      name: str(r.name).trim() || "Sem nome",
      type: str(r.type).trim() || "Sem categoria",
      subtype: str(r.subtype).trim(),
      value: str(r.value),
      observation: list(r.observation),
      sideDish: list(r.sideDish),
      isVisible: r.isVisible !== false,
      description: str(r.description),
      image: str(r.image),
      isVegan: r.isVegan === true,
      sale: sanitizeMenuSale(r.sale),
    };
  });
  const combos = combosSnap.docs.map((d): SaleCombo => {
    const r = d.data();
    return { id: d.id, name: str(r.name).trim() || "Combo", value: str(r.value), description: str(r.description), sale: sanitizeComboSale(r.sale) };
  });
  const categories = orderSnap.docs
    .map((d) => d.data().type as { name?: unknown; order?: unknown; illustration?: unknown; subtypes?: unknown } | undefined)
    .filter((t): t is { name: string; order: number; illustration?: unknown; subtypes?: unknown } => !!t && typeof t.name === "string")
    .map((t) => ({
      name: t.name,
      order: typeof t.order === "number" ? t.order : 999,
      ...(typeof t.illustration === "string" ? { illustration: t.illustration } : {}),
      subtypes: (Array.isArray(t.subtypes) ? t.subtypes : [])
        .filter((s): s is { name: string; order?: number; illustration?: unknown } => !!s && typeof s.name === "string")
        .map((s) => ({ name: s.name, order: typeof s.order === "number" ? s.order : 999, ...(typeof s.illustration === "string" ? { illustration: s.illustration } : {}) })),
    }));
  return { items, combos, categories };
}

/** Grava os dados de venda do item (null apaga: o item volta a "não configurado"). */
export async function saveItemSale(itemId: string, sale: MenuSale | null): Promise<void> {
  await updateDoc(doc(db, "menuItems", itemId), { sale: sale ?? deleteField() });
  notifyPublicChange("menu");
}

/** Só os extras do item (formulário do cardápio): o resto dos dados de venda fica como está. */
export async function saveItemAddons(itemId: string, addons: SaleAddon[]): Promise<void> {
  await updateDoc(doc(db, "menuItems", itemId), { "sale.addons": addons });
  notifyPublicChange("menu");
}

export async function saveComboSale(comboId: string, sale: ComboSale | null): Promise<void> {
  await updateDoc(doc(db, "combos", comboId), { sale: sale ?? deleteField() });
  notifyPublicChange("menu");
}

/** Setores e setor de cada categoria, ao vivo. */
export function subscribePedidosConfig(onData: (config: PedidosConfig) => void, onError: (e: Error) => void) {
  return onSnapshot(
    doc(db, PEDIDOS_CONFIG_COLLECTION, PEDIDOS_CONFIG_DOC),
    (snap) => onData(sanitizePedidosConfig(snap.exists() ? snap.data() : {})),
    onError,
  );
}

/** Grava só os setores (as faixas de código são de outra tela e ficam como estão). */
export async function savePedidosConfig(config: PedidosConfig): Promise<void> {
  const { sectors, categorySectors } = sanitizePedidosConfig(config);
  await setDoc(doc(db, PEDIDOS_CONFIG_COLLECTION, PEDIDOS_CONFIG_DOC), { sectors, categorySectors }, { mergeFields: ["sectors", "categorySectors"] });
}

/** Grava as listas de opções dos extras (ex.: Molhos). Só esse campo muda. */
export async function saveAddonLists(lists: AddonList[]): Promise<void> {
  await setDoc(doc(db, PEDIDOS_CONFIG_COLLECTION, PEDIDOS_CONFIG_DOC), { addonLists: sanitizeAddonLists(lists) }, { mergeFields: ["addonLists"] });
}

/** Lê a configuração uma vez (formulário do Cardápio: faixa de códigos da categoria). */
export async function loadPedidosConfig(): Promise<PedidosConfig> {
  const snap = await getDoc(doc(db, PEDIDOS_CONFIG_COLLECTION, PEDIDOS_CONFIG_DOC));
  return sanitizePedidosConfig(snap.exists() ? snap.data() : {});
}

/** Reserva (ou tira, com null) a faixa de códigos de uma categoria. Só esse campo muda. */
export async function saveCodeRange(category: string, range: CodeRange | null): Promise<void> {
  const ref = doc(db, PEDIDOS_CONFIG_COLLECTION, PEDIDOS_CONFIG_DOC);
  const path = new FieldPath("codeRanges", category);
  try {
    await updateDoc(ref, path, range ?? deleteField());
  } catch (e) {
    // Documento ainda não existe: cria só com a faixa
    if ((e as { code?: string })?.code !== "not-found" || !range) throw e;
    await setDoc(ref, { codeRanges: { [category]: range } }, { merge: true });
  }
}

/** Grava a ordem dos itens de uma categoria (setas do Cardápio de vendas). Só esse campo muda. */
export async function saveItemOrder(category: string, ids: string[]): Promise<void> {
  const ref = doc(db, PEDIDOS_CONFIG_COLLECTION, PEDIDOS_CONFIG_DOC);
  const path = new FieldPath("itemOrder", category);
  try {
    await updateDoc(ref, path, ids);
  } catch (e) {
    if ((e as { code?: string })?.code !== "not-found") throw e;
    await setDoc(ref, { itemOrder: { [category]: ids } }, { merge: true });
  }
}

/** Itens internos (fora do cardápio: embalagem, dose extra…), ao vivo. */
export function subscribeExtras(onData: (items: InternalItem[]) => void, onError: (e: Error) => void) {
  return onSnapshot(
    doc(db, PEDIDOS_CONFIG_COLLECTION, EXTRAS_DOC),
    (snap) => onData(sanitizeExtras(snap.exists() ? snap.data() : {})),
    onError,
  );
}

export async function saveExtras(items: InternalItem[]): Promise<void> {
  await setDoc(doc(db, PEDIDOS_CONFIG_COLLECTION, EXTRAS_DOC), { items: sanitizeExtras({ items }) });
}

/** "Acabou hoje" (Ao vivo → Em falta): ao vivo, para o Lançar e o painel. */
export function subscribeSoldOutItems(onData: (doc: SoldOutDoc) => void, onError: (e: Error) => void) {
  return onSnapshot(
    doc(db, PEDIDOS_CONFIG_COLLECTION, SOLD_OUT_DOC),
    (snap) => onData(sanitizeSoldOut(snap.exists() ? snap.data() : {})),
    onError,
  );
}

export async function saveSoldOutItems(value: SoldOutDoc): Promise<void> {
  await setDoc(doc(db, PEDIDOS_CONFIG_COLLECTION, SOLD_OUT_DOC), sanitizeSoldOut(value));
}
