/**
 * Acompanhamentos (molhos, sabores, guarnições): cadastro central em
 * `sideDishes/{id}` = { name, available, order }. Os itens continuam
 * guardando os nomes em `sideDish` (cardápio do cliente e PDF funcionam sem
 * mudança); o cadastro dá a grafia única e o "em falta".
 */

export const SIDE_DISHES_COLLECTION = "sideDishes";
export const MAX_SIDE_NAME = 40;

export type SideDish = { id: string; name: string; available: boolean; order: number };

type WithSides = { sideDish?: string[] };

export const cleanSideName = (raw: string) => raw.trim().replace(/\s+/g, " ").slice(0, MAX_SIDE_NAME);
const key = (name: string) => cleanSideName(name).toLowerCase();

export function sanitizeSideDish(id: string, raw: unknown): SideDish {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    id,
    name: typeof r.name === "string" ? cleanSideName(r.name) : "",
    available: r.available !== false,
    order: typeof r.order === "number" && Number.isFinite(r.order) ? r.order : 0,
  };
}

export const sortSides = (list: SideDish[]) => [...list].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, "pt-BR"));

const find = (catalog: SideDish[], name: string) => catalog.find((s) => key(s.name) === key(name));

export function sideNameProblem(name: string, catalog: SideDish[], selfId?: string): string | null {
  const clean = cleanSideName(name);
  if (!clean) return "Escreva o nome.";
  const same = find(catalog, clean);
  if (same && same.id !== selfId) return `Já existe: ${same.name}.`;
  return null;
}

/** Nomes usados nos itens que não estão no cadastro (para "Cadastrar todos"), mais usados primeiro. */
export function unregisteredSides(items: WithSides[], catalog: SideDish[]): { name: string; count: number }[] {
  const found = new Map<string, { name: string; count: number }>();
  for (const item of items) {
    const seen = new Set<string>();
    for (const raw of item.sideDish ?? []) {
      const name = cleanSideName(raw);
      const k = name.toLowerCase();
      if (!name || seen.has(k) || find(catalog, name)) continue;
      seen.add(k);
      const cur = found.get(k);
      if (cur) cur.count++;
      else found.set(k, { name, count: 1 });
    }
  }
  return [...found.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "pt-BR"));
}

export const itemsUsingSide = (items: WithSides[], name: string) => items.filter((i) => (i.sideDish ?? []).some((s) => key(s) === key(name))).length;

/** Lista do item com o nome trocado (null: o item não usa esse acompanhamento). */
export function renameSideInList(list: string[], from: string, to: string): string[] | null {
  if (!list.some((s) => key(s) === key(from))) return null;
  const out: string[] = [];
  for (const s of list) {
    const name = key(s) === key(from) ? cleanSideName(to) : s;
    if (!out.some((x) => key(x) === key(name))) out.push(name);
  }
  return out;
}

/** Lista do item sem o acompanhamento (null: o item não usa). */
export function removeSideFromList(list: string[], name: string): string[] | null {
  if (!list.some((s) => key(s) === key(name))) return null;
  return list.filter((s) => key(s) !== key(name));
}

/** Ao salvar um item: grafia do cadastro, sem repetidos; `fresh` = nomes novos para cadastrar. */
export function normalizeItemSides(list: string[], catalog: SideDish[]): { names: string[]; fresh: string[] } {
  const names: string[] = [];
  const fresh: string[] = [];
  for (const raw of list) {
    const clean = cleanSideName(raw);
    if (!clean || names.some((n) => key(n) === key(clean))) continue;
    const known = find(catalog, clean);
    names.push(known ? known.name : clean);
    if (!known) fresh.push(clean);
  }
  return { names, fresh };
}

/** Acompanhamentos do item que dá para servir agora (sem cadastro conta como disponível). */
export const availableSides = (list: string[], catalog: SideDish[]) => list.filter((s) => find(catalog, s)?.available !== false);

/** O item só tem acompanhamentos em falta (e tem pelo menos um): o item todo está em falta. */
export function itemSoldOutBySides(list: string[] | undefined, catalog: SideDish[]): boolean {
  const names = (list ?? []).map(cleanSideName).filter(Boolean);
  return names.length > 0 && availableSides(names, catalog).length === 0;
}
