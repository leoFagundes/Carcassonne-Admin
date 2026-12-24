// Espaço que o tema ocupa no alto da tela, para o conteúdo das páginas não
// ficar embaixo das decorações:
//  - --st-top-space: altura da decoração do topo da cena (guirlanda,
//    bandeirinhas, lanternas...) — as páginas que começam no alto descem isso;
//  - --st-band-space: altura da faixa pendurada sob o cabeçalho fixo
//    (cardápio, ludoteca, catálogo do aluguel) — o conteúdo ganha esse respiro.
// Várias cenas podem estar montadas ao mesmo tempo (troca de tema com
// transição): vale o maior valor registrado.

const tops = new Map<string, number>();
const bands = new Map<string, number>();

function flush() {
  const root = document.documentElement;
  const top = tops.size ? Math.max(...tops.values()) : 0;
  const band = bands.size ? Math.max(...bands.values()) : 0;
  if (top > 0) root.style.setProperty("--st-top-space", `${top}px`);
  else root.style.removeProperty("--st-top-space");
  if (band > 0) root.style.setProperty("--st-band-space", `${band}px`);
  else root.style.removeProperty("--st-band-space");
  // Página com cabeçalho fixo: o conteúdo desce só o espaço da faixa
  root.toggleAttribute("data-st-fixed-header", bands.size > 0);
}

/** Registra (ou tira, com null) a altura da decoração do topo de uma cena. */
export function setTopSpace(id: string, px: number | null) {
  if (px === null) tops.delete(id);
  else tops.set(id, Math.round(px));
  flush();
}

/** Registra (ou tira, com null) a altura da faixa sob um cabeçalho fixo. */
export function setBandSpace(id: string, px: number | null) {
  if (px === null) bands.delete(id);
  else bands.set(id, Math.round(px));
  flush();
}

/**
 * O que cobre o alto da tela além do cabeçalho fixo: a faixa do tema pendurada
 * sob ele e o aviso do site (para descontar ao rolar até uma seção).
 */
export function readBandSpace(): number {
  if (typeof window === "undefined") return 0;
  const style = getComputedStyle(document.documentElement);
  const read = (name: string) => parseFloat(style.getPropertyValue(name)) || 0;
  return read("--st-band-space") + read("--notice-h");
}
