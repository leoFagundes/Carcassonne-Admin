/**
 * Nome de cada página pública na aba do navegador e na prévia do link
 * (WhatsApp, Instagram). O nome da casa entra depois: "Cardápio · Carcassonne Pub".
 */
export const BRAND_NAME = "Carcassonne Pub";

export type PageKey =
  | "menu"
  | "collection"
  | "forSale"
  | "rental"
  | "reserve"
  | "myReserves"
  | "cancelReserve"
  | "music"
  | "salao"
  | "rules";

export interface PageMeta {
  title: string;
  description: string;
}

export const PAGE_META: Record<PageKey, PageMeta> = {
  menu: { title: "Cardápio", description: "Cardápio completo do Carcassonne Pub: bebidas, comidas e combos." },
  collection: { title: "Coleção de jogos", description: "Os jogos de tabuleiro da casa, para jogar no pub." },
  forSale: { title: "Jogos à venda", description: "Jogos de tabuleiro à venda no Carcassonne Pub." },
  rental: { title: "Aluguel de jogos", description: "Jogos de tabuleiro para alugar e levar para casa." },
  reserve: { title: "Reservar mesa", description: "Reserva de mesa no Carcassonne Pub, direto pelo site." },
  myReserves: { title: "Consultar reserva", description: "Consulta e alteração das reservas feitas pelo site." },
  cancelReserve: { title: "Cancelar reserva", description: "Cancelamento de uma reserva feita pelo site." },
  music: { title: "Sugerir música", description: "Sugestão de música ou playlist para tocar no pub." },
  salao: { title: "Nosso salão", description: "O mapa do salão e onde fica cada jogo nos armários." },
  rules: { title: "Contato e regulamentos", description: "Contato, formas de pagamento e regras da casa." },
};

export function pageShareTitle(pageTitle: string, brand: string = BRAND_NAME): string {
  const page = pageTitle.trim();
  return page ? `${page} · ${brand}` : brand;
}

const EVENT_DEFAULT: Record<string, string> = {
  quiz: "Quiz no Carcassonne Pub: perguntas, ranking e prêmio.",
  bolao: "Bolão no Carcassonne Pub: palpites e classificação ao vivo.",
  votacao: "Votação no Carcassonne Pub: escolha do público, ao vivo.",
};
const EVENT_FALLBACK = "Eventos e torneios do Carcassonne Pub.";
const MAX_DESCRIPTION = 160;

/** Corta no fim de uma palavra, com reticências, sem passar do limite. */
function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

/** Título e descrição da prévia do link de um evento (Quiz, Bolão, Votação). */
export function eventMeta(
  event: { name?: string; description?: string; subtype?: string } | null,
): PageMeta {
  if (!event) return { title: "Evento", description: EVENT_FALLBACK };
  const description = (event.description ?? "").replace(/\s+/g, " ").trim();
  return {
    title: event.name?.trim() || "Evento",
    description: description ? clip(description, MAX_DESCRIPTION) : EVENT_DEFAULT[event.subtype ?? ""] ?? EVENT_FALLBACK,
  };
}
