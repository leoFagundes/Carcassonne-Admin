/** Uma linha da ajuda dos controles do 3D. */
export interface ControlsHelpRow {
  what: string;
  how: string;
}

const ROWS: { what: string; mouse: string; touch: string; keys?: string }[] = [
  { what: "Girar a vista", mouse: "arrastar com o botão esquerdo", touch: "arrastar com um dedo", keys: "Q e E" },
  { what: "Andar pelo mapa", mouse: "arrastar com o botão direito", touch: "arrastar com dois dedos", keys: "W A S D ou setas (Shift: mais rápido)" },
  { what: "Aproximar e afastar", mouse: "rodinha do mouse (vai na direção do ponteiro)", touch: "pinça com dois dedos" },
  { what: "Ir até um ponto", mouse: "dois cliques no chão", touch: "dois toques no chão" },
  { what: "Voltar ao começo", mouse: "botão enquadrar", touch: "botão enquadrar" },
];

/** Ajuda do 3D: no toque, só os gestos; com mouse, mouse e teclado. */
export function controlsHelp(touch: boolean): ControlsHelpRow[] {
  return ROWS.map((r) => ({
    what: r.what,
    how: touch ? r.touch : `Mouse: ${r.mouse}${r.keys ? ` · Teclado: ${r.keys}` : ""}`,
  }));
}
