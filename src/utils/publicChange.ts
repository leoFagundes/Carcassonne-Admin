/** Áreas públicas com pacote pronto no servidor (ver /api/public/*). */
export type PublicArea = "menu" | "acervo";

export const PUBLIC_AREAS: readonly PublicArea[] = ["menu", "acervo"];

export const publicTag = (area: PublicArea) => `public-${area}`;

/**
 * Junta os salvamentos de um curto intervalo (ex.: reordenar categorias grava
 * vários documentos) e manda um aviso só, com as áreas que mudaram.
 */
export function createChangeNotifier(send: (areas: PublicArea[]) => void, delayMs = 800) {
  const pending = new Set<PublicArea>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  return (area: PublicArea) => {
    pending.add(area);
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      const areas = [...pending];
      pending.clear();
      send(areas);
    }, delayMs);
  };
}
