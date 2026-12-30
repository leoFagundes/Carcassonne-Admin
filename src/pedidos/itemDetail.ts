import { illustrationSrc, isMenuIllustration, MENU_PLACEHOLDER } from "@/utils/menuIllustrations";
import { unavailableWord, type LaunchCombo, type LaunchEntry, type LaunchGroup } from "./orders";

/**
 * O card de detalhes do Lançar (segurar um item): foto, descrição e o resto do
 * que o cardápio sabe do item. Tudo vem do catálogo que o Lançar já carrega.
 */

export type ItemInfo = { description: string; image: string; notes: string[]; vegan: boolean; category: string; subtype: string; placeholder: string };
export type InfoIndex = Map<string, ItemInfo>;

type InfoSource = {
  items: { id: string; type: string; subtype?: string; description?: string; image?: string; observation?: string[]; isVegan?: boolean }[];
  combos: { id: string; description?: string }[];
  categories: { name: string; illustration?: string; subtypes: { name: string; illustration?: string }[] }[];
};

const clean = (s: string | undefined) => (s ?? "").trim();

/** Ilustração da subcategoria, senão a da categoria, senão a padrão do cardápio. */
function placeholderOf(type: string, subtype: string, categories: InfoSource["categories"]): string {
  const cat = categories.find((c) => c.name === type);
  const sub = subtype ? cat?.subtypes.find((s) => s.name === subtype) : undefined;
  const chosen = [sub?.illustration, cat?.illustration].find(isMenuIllustration);
  return chosen ? illustrationSrc(chosen) : MENU_PLACEHOLDER;
}

/** Chaves: "i:<id do item>" e "c:<id do combo>". */
export function buildInfoIndex(catalog: InfoSource): InfoIndex {
  const index: InfoIndex = new Map();
  for (const it of catalog.items) {
    const subtype = clean(it.subtype);
    index.set(`i:${it.id}`, {
      description: clean(it.description),
      image: clean(it.image),
      notes: (it.observation ?? []).map((s) => s.trim()).filter(Boolean),
      vegan: it.isVegan === true,
      category: clean(it.type),
      subtype,
      placeholder: placeholderOf(it.type, subtype, catalog.categories),
    });
  }
  for (const c of catalog.combos) index.set(`c:${c.id}`, { description: clean(c.description), image: "", notes: [], vegan: false, category: "", subtype: "", placeholder: MENU_PLACEHOLDER });
  return index;
}

export type DetailTarget = { kind: "group"; group: LaunchGroup } | { kind: "combo"; combo: LaunchCombo };

export type ItemDetail = {
  title: string;
  /** Foto do cardápio (null: mostra a ilustração). */
  photo: string | null;
  placeholder: string;
  description: string;
  notes: string[];
  tags: string[];
  /** Tamanhos (ou o item/combo único), cada um lançável. */
  options: { entry: LaunchEntry; label: string; code: number; priceCents: number; unavailable: string | null }[];
  sides: { label: string; out: boolean }[];
  addons: { label: string; priceCents: number; choices?: string[] }[];
  /** Combo: o que vem em cada parte. */
  parts: { label: string; choices: string[] }[];
};

export function itemDetail(target: DetailTarget, index: InfoIndex): ItemDetail {
  if (target.kind === "combo") {
    const c = target.combo;
    const info = index.get(`c:${c.refId}`);
    return {
      title: c.name,
      photo: null,
      placeholder: MENU_PLACEHOLDER,
      description: info?.description ?? "",
      notes: [],
      tags: [],
      options: [{ entry: c, label: c.name, code: c.code, priceCents: c.priceCents, unavailable: c.soldOut ? unavailableWord(c) : null }],
      sides: [],
      addons: [],
      parts: c.slots.map((s) => ({ label: s.qty > 1 ? `${s.qty}x ${s.label}` : s.label, choices: s.choices.map((x) => x.name) })),
    };
  }

  const g = target.group;
  const first = g.options[0];
  // Pelo item (refId): a aba Favoritos usa "<item>:<tamanho>" no id do grupo
  const info = first ? index.get(`i:${first.refId}`) : undefined;
  const short = (name: string) => (g.options.length > 1 && name.startsWith(`${g.name} (`) && name.endsWith(")") ? name.slice(g.name.length + 2, -1) : name);
  const sides = first?.sides ?? [];
  return {
    title: g.name,
    photo: info?.image || null,
    placeholder: info?.placeholder ?? MENU_PLACEHOLDER,
    description: info?.description ?? "",
    notes: info?.notes ?? [],
    tags: info ? [info.category, info.subtype, ...(info.vegan ? ["Vegano"] : [])].filter(Boolean) : [],
    options: g.options.map((o) => ({ entry: o, label: short(o.name), code: o.code, priceCents: o.priceCents, unavailable: o.soldOut ? unavailableWord(o) : null })),
    sides: sides.map((label) => ({ label, out: (first?.sidesOut ?? []).includes(label) })),
    addons: (first?.addons ?? []).map((a) => ({ label: a.label, priceCents: a.priceCents, ...(a.choices ? { choices: a.choices.filter((c) => !a.choicesOut?.includes(c)) } : {}) })),
    parts: [],
  };
}
