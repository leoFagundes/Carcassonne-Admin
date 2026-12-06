import { guideById } from "./index";

/** Vídeo da Galeria ligado a guias da Ajuda (o que a página de Ajuda recebe). */
export type HelpVideo = {
  id: string;
  title: string;
  durationSec?: number;
  cover?: string;
  /** Ids dos guias em que o vídeo aparece. */
  guides: string[];
};

export const MAX_HELP_GUIDES = 20;

/** Lista de guias de um vídeo: só ids de guias que existem, sem repetir. */
export function cleanHelpGuides(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  const ids = raw.filter((id): id is string => typeof id === "string" && !!guideById(id));
  return [...new Set(ids)].slice(0, MAX_HELP_GUIDES);
}
