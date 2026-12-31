/**
 * Cor das janelas do admin (Configurações → Temas): o fundo, a borda, os campos
 * e o texto das gavetas e dos avisos que abrem por cima da tela. O dourado
 * continua nos títulos, no botão principal e no que está escolhido. Só o admin
 * muda; o site do cliente não. As cores entram por variáveis (globals.css, .modal-skin).
 */
export type ModalColor = { id: string; name: string; about: string; bg: string; edge: string; input: string; ink: string };

/** "hoje" = como sempre foi (nada muda no CSS). */
export const MODAL_COLORS = [
  { id: "hoje", name: "Original", about: "Preto quente com texto e bordas dourados.", bg: "#17130f", edge: "#e6c56b40", input: "#120f0c", ink: "#e6c56b" },
  { id: "limpo", name: "Original limpo", about: "O mesmo fundo, com texto claro e bordas discretas.", bg: "#17130f", edge: "#ffffff1f", input: "#0f0c0a", ink: "#f0e7d2" },
  { id: "grafite", name: "Grafite quente", about: "Cinza quente, um pouco mais claro que a tela.", bg: "#211e1b", edge: "#ffffff1f", input: "#171513", ink: "#f3ecdc" },
  { id: "cafe", name: "Café", about: "Marrom escuro, com bordas douradas.", bg: "#261d15", edge: "#e6c56b33", input: "#1a130d", ink: "#f5e9d0" },
  { id: "carvao", name: "Carvão", about: "Cinza neutro, sem tom quente.", bg: "#1f1f21", edge: "#ffffff21", input: "#161617", ink: "#eeeeec" },
  { id: "bronze", name: "Bronze", about: "Dourado bem escuro, como metal envelhecido.", bg: "#2a1e0e", edge: "#e6c56b3d", input: "#1c1408", ink: "#f3e7c4" },
  { id: "carvalho", name: "Carvalho", about: "Madeira clara de barril, o mais claro de todos.", bg: "#30251a", edge: "#e6c56b38", input: "#211910", ink: "#f8eed8" },
  { id: "mogno", name: "Mogno", about: "Madeira avermelhada, com bordas douradas.", bg: "#28170f", edge: "#e6c56b33", input: "#1b0f09", ink: "#f7e6d3" },
  { id: "ebano", name: "Ébano", about: "Preto quente com campos mais claros: o maior contraste.", bg: "#0c0a08", edge: "#e6c56b4d", input: "#1c1814", ink: "#f6efdf" },
] as const satisfies readonly ModalColor[];

/** Cores que saíram da lista: quem usava fica com a mais parecida das novas. */
const REPLACED: Record<string, string> = { feltro: "bronze", vinho: "mogno", noite: "ebano", preto: "ebano" };

export type ModalColorId = (typeof MODAL_COLORS)[number]["id"];
export const DEFAULT_MODAL_COLOR: ModalColorId = "hoje";

/** O que veio do banco (ou da memória do aparelho); desconhecida = original. */
export const modalColorOf = (id: unknown): ModalColor & { id: ModalColorId } => MODAL_COLORS.find((c) => c.id === (typeof id === "string" ? (REPLACED[id] ?? id) : id)) ?? MODAL_COLORS[0];

/** Variáveis usadas pelo .modal-skin. */
export const modalColorVars = (c: ModalColor): Record<string, string> => ({ "--modal-bg": c.bg, "--modal-edge": c.edge, "--modal-input": c.input, "--modal-ink": c.ink });

/** Pinta as janelas da tela com a cor; a original tira a pintura. */
export function paintModals(c: ModalColor & { id: ModalColorId }): void {
  const root = document.documentElement;
  const original = c.id === DEFAULT_MODAL_COLOR;
  if (original) delete root.dataset.modalColor;
  else root.dataset.modalColor = c.id;
  Object.entries(modalColorVars(c)).forEach(([k, v]) => (original ? root.style.removeProperty(k) : root.style.setProperty(k, v)));
}
