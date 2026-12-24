/**
 * Botões flutuantes do site (cardápio, acervo de jogos): cada um separado na
 * lateral, como sempre foi, ou agrupados num botão de opções que abre os
 * outros — com a escolha de quais ficam fora dele, sempre à mão.
 * Configurações → Geral → Botões flutuantes.
 */
export type FabMode = "separados" | "agrupados";

export const FAB_MODES: { value: FabMode; label: string }[] = [
  { value: "separados", label: "Separados" },
  { value: "agrupados", label: "Agrupados num botão" },
];

/** Valor salvo → modo (qualquer outra coisa fica como hoje: separados). */
export const normalizeFabMode = (raw: unknown): FabMode => (raw === "agrupados" ? "agrupados" : "separados");

/** Cada botão (eventos: todos os eventos ativos juntos). */
export type FabKey = "top" | "search" | "music" | "events" | "review" | "info";

export const FAB_BUTTONS: { key: FabKey; label: string; hint?: string }[] = [
  { key: "top", label: "Voltar ao topo", hint: "aparece ao rolar a página" },
  { key: "search", label: "Procurar no cardápio", hint: "só no Cardápio" },
  { key: "music", label: "Recomende uma música", hint: "quando ligada em Áreas do site" },
  { key: "events", label: "Eventos ativos", hint: "um botão por evento" },
  { key: "review", label: "Avalie-nos no Google" },
  { key: "info", label: "Contato e regulamentos" },
];

/** Padrão: voltar ao topo e a busca ficam fora do botão de opções. */
export const DEFAULT_FAB_OUTSIDE: FabKey[] = ["top", "search"];

const KEYS = new Set<string>(FAB_BUTTONS.map((b) => b.key));

/** Valor salvo → botões que ficam fora (sem escolha: o padrão). */
export function normalizeFabOutside(raw: unknown): FabKey[] {
  if (!Array.isArray(raw)) return [...DEFAULT_FAB_OUTSIDE];
  return [...new Set(raw.filter((k): k is FabKey => typeof k === "string" && KEYS.has(k)))];
}

// De cima para baixo na coluna (a ordem de sempre); a busca fica embaixo de tudo
const COLUMN: FabKey[] = ["top", "music", "events", "review", "info"];
// Dentro: do mais perto do botão de opções para o mais longe (a busca, a mais usada, primeiro)
const INSIDE: FabKey[] = ["search", "info", "review", "events", "music", "top"];

/**
 * Onde cada botão disponível na página fica: acima do botão de opções, dentro
 * dele ou abaixo (só a busca). Se só um ficaria dentro, não há botão de
 * opções e ele vai para fora.
 */
export function fabLayout(available: FabKey[], outside: FabKey[]): { above: FabKey[]; inside: FabKey[]; below: FabKey[] } {
  const has = new Set(available);
  const out = new Set(outside);
  let inside = INSIDE.filter((k) => has.has(k) && !out.has(k));
  if (inside.length < 2) {
    inside.forEach((k) => out.add(k));
    inside = [];
  }
  return {
    above: COLUMN.filter((k) => has.has(k) && out.has(k)),
    inside,
    below: has.has("search") && out.has("search") ? ["search"] : [],
  };
}

/**
 * Leque aberto: mostra todos os botões da página, os de dentro e os de fora
 * (que somem do lugar enquanto ele está aberto), do mais perto do botão de
 * opções para o mais longe.
 */
export const fabOpenOrder = (available: FabKey[]): FabKey[] => INSIDE.filter((k) => available.includes(k));
