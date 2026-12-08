import { collection, deleteField, doc, getDocs, onSnapshot, setDoc, updateDoc } from "firebase/firestore";
import { db } from "@/services/firebaseConfig";
import { sanitizeComboSale, sanitizeMenuSale, type ComboSale, type MenuSale } from "@/pedidos/catalog";
import { PEDIDOS_CONFIG_COLLECTION, PEDIDOS_CONFIG_DOC, sanitizePedidosConfig, type PedidosConfig } from "@/pedidos/config";
import { EXTRAS_DOC, sanitizeExtras, type InternalItem } from "@/pedidos/extras";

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
  sale: MenuSale | null;
};

export type SaleCombo = { id: string; name: string; value: string; description: string; sale: ComboSale | null };

export type CategoryOrder = { name: string; order: number; subtypes: { name: string; order: number }[] };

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
      sale: sanitizeMenuSale(r.sale),
    };
  });
  const combos = combosSnap.docs.map((d): SaleCombo => {
    const r = d.data();
    return { id: d.id, name: str(r.name).trim() || "Combo", value: str(r.value), description: str(r.description), sale: sanitizeComboSale(r.sale) };
  });
  const categories = orderSnap.docs
    .map((d) => d.data().type as { name?: unknown; order?: unknown; subtypes?: unknown } | undefined)
    .filter((t): t is { name: string; order: number; subtypes?: unknown } => !!t && typeof t.name === "string")
    .map((t) => ({
      name: t.name,
      order: typeof t.order === "number" ? t.order : 999,
      subtypes: (Array.isArray(t.subtypes) ? t.subtypes : [])
        .filter((s): s is { name: string; order?: number } => !!s && typeof s.name === "string")
        .map((s) => ({ name: s.name, order: typeof s.order === "number" ? s.order : 999 })),
    }));
  return { items, combos, categories };
}

/** Grava os dados de venda do item (null apaga: o item volta a "não configurado"). */
export async function saveItemSale(itemId: string, sale: MenuSale | null): Promise<void> {
  await updateDoc(doc(db, "menuItems", itemId), { sale: sale ?? deleteField() });
}

export async function saveComboSale(comboId: string, sale: ComboSale | null): Promise<void> {
  await updateDoc(doc(db, "combos", comboId), { sale: sale ?? deleteField() });
}

/** Setores e setor de cada categoria, ao vivo. */
export function subscribePedidosConfig(onData: (config: PedidosConfig) => void, onError: (e: Error) => void) {
  return onSnapshot(
    doc(db, PEDIDOS_CONFIG_COLLECTION, PEDIDOS_CONFIG_DOC),
    (snap) => onData(sanitizePedidosConfig(snap.exists() ? snap.data() : {})),
    onError,
  );
}

export async function savePedidosConfig(config: PedidosConfig): Promise<void> {
  await setDoc(doc(db, PEDIDOS_CONFIG_COLLECTION, PEDIDOS_CONFIG_DOC), sanitizePedidosConfig(config));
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
