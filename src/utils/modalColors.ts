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
  { id: "feltro", name: "Verde feltro", about: "Verde escuro, de mesa de jogo.", bg: "#1a211c", edge: "#ffffff1f", input: "#121814", ink: "#edeedd" },
  { id: "vinho", name: "Vinho", about: "Vermelho fechado, de rolha e barril.", bg: "#26171a", edge: "#ffffff1f", input: "#1a0f11", ink: "#f5e6e0" },
  { id: "noite", name: "Azul-noite", about: "Azul bem escuro, o mais frio de todos.", bg: "#171d28", edge: "#ffffff21", input: "#0f141c", ink: "#e8ecf3" },
  { id: "preto", name: "Preto", about: "Fundo preto e campos mais claros: o maior contraste.", bg: "#0b0b0b", edge: "#ffffff2e", input: "#1a1a1a", ink: "#f4f1ea" },
] as const satisfies readonly ModalColor[];

export type ModalColorId = (typeof MODAL_COLORS)[number]["id"];
export const DEFAULT_MODAL_COLOR: ModalColorId = "hoje";

/** O que veio do banco (ou da memória do aparelho); desconhecida = original. */
export const modalColorOf = (id: unknown): ModalColor & { id: ModalColorId } => MODAL_COLORS.find((c) => c.id === id) ?? MODAL_COLORS[0];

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
