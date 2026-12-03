import type { SiteThemeId, SiteThemeStyle } from "@/types";
import {
  SITE_THEMES,
  SITE_THEME_STYLE_LABELS,
  resolveThemeParts,
  type SiteThemeCustoms,
  type SiteThemeParts,
  type SiteThemeStyles,
} from "./siteThemes";

// Rascunho da aba Temas: tudo que se escolhe (tema, versão, partes) muda só
// a prévia. O site só muda ao aplicar — de uma vez, numa gravação só.

/** O que está no ar (vem do banco). */
export interface SavedThemeState {
  theme: SiteThemeId;
  styles: SiteThemeStyles;
  customs: SiteThemeCustoms;
}

/** O que foi mexido e ainda não foi aplicado. */
export interface ThemeDraft {
  /** Tema escolhido (o que vai ao ar ao aplicar). */
  theme: SiteThemeId;
  /** Versões trocadas, por tema. */
  styles: SiteThemeStyles;
  /** Partes da versão personalizada mexidas, por tema. */
  customs: SiteThemeCustoms;
}

export const emptyDraft = (theme: SiteThemeId): ThemeDraft => ({ theme, styles: {}, customs: {} });

const sameParts = (a: SiteThemeParts | undefined, b: SiteThemeParts | undefined) => JSON.stringify(a) === JSON.stringify(b);

/** Versão de um tema contando o rascunho. */
export function draftStyle(theme: SiteThemeId, saved: SavedThemeState, draft: ThemeDraft): SiteThemeStyle {
  return draft.styles[theme] ?? saved.styles[theme] ?? "full";
}

/** Partes da personalizada de um tema contando o rascunho (o que a prévia mostra). */
export function draftParts(theme: SiteThemeId, saved: SavedThemeState, draft: ThemeDraft): SiteThemeParts {
  return resolveThemeParts(theme, draftStyle(theme, saved, draft), { ...saved.customs, ...draft.customs });
}

/**
 * Troca a versão no rascunho. Voltar para a versão que está salva tira a
 * mudança. A personalizada, na primeira vez, começa igual ao que estava
 * aparecendo.
 */
export function withStyle(saved: SavedThemeState, draft: ThemeDraft, theme: SiteThemeId, style: SiteThemeStyle): ThemeDraft {
  const styles = { ...draft.styles };
  const customs = { ...draft.customs };
  if (style === "custom" && !customs[theme] && !saved.customs[theme]) {
    customs[theme] = draftParts(theme, saved, draft);
  }
  if (style === (saved.styles[theme] ?? "full")) delete styles[theme];
  else styles[theme] = style;
  return { ...draft, styles, customs };
}

/** Muda as partes da personalizada no rascunho (igual ao salvo = sem mudança). */
export function withParts(saved: SavedThemeState, draft: ThemeDraft, theme: SiteThemeId, parts: SiteThemeParts): ThemeDraft {
  const customs = { ...draft.customs };
  if (saved.customs[theme] && sameParts(saved.customs[theme], parts)) delete customs[theme];
  else customs[theme] = parts;
  return { ...draft, customs };
}

/** Versões mexidas que de fato mudam algo (diferentes do que está salvo). */
function changedStyles(saved: SavedThemeState, draft: ThemeDraft): Partial<Record<SiteThemeId, SiteThemeStyle>> {
  const result: Partial<Record<SiteThemeId, SiteThemeStyle>> = {};
  for (const [id, style] of Object.entries(draft.styles) as [SiteThemeId, SiteThemeStyle][]) {
    if (style !== (saved.styles[id] ?? "full")) result[id] = style;
  }
  return result;
}

/** Partes mexidas que de fato mudam algo (o tema está na personalizada). */
function changedCustoms(saved: SavedThemeState, draft: ThemeDraft): SiteThemeCustoms {
  const result: SiteThemeCustoms = {};
  for (const [id, parts] of Object.entries(draft.customs) as [SiteThemeId, SiteThemeParts][]) {
    const style = draftStyle(id, saved, draft);
    if (style === "custom" && !sameParts(parts, saved.customs[id])) result[id] = parts;
  }
  return result;
}

export interface DraftChange {
  /** Texto curto para a lista de mudanças. */
  label: string;
  /** Tema a que a mudança se refere (para abrir ao tocar). */
  theme: SiteThemeId;
}

/** O que muda ao aplicar, em frases curtas. */
export function draftChanges(saved: SavedThemeState, draft: ThemeDraft): DraftChange[] {
  const changes: DraftChange[] = [];
  if (draft.theme !== saved.theme) {
    changes.push({
      theme: draft.theme,
      label: draft.theme === "default" ? "Voltar ao visual padrão" : `Colocar o tema ${SITE_THEMES[draft.theme].name} no ar`,
    });
  }
  const styles = changedStyles(saved, draft);
  for (const [id, style] of Object.entries(styles) as [SiteThemeId, SiteThemeStyle][]) {
    changes.push({ theme: id, label: `${SITE_THEMES[id].name}: versão ${SITE_THEME_STYLE_LABELS[style].toLowerCase()}` });
  }
  for (const id of Object.keys(changedCustoms(saved, draft)) as SiteThemeId[]) {
    if (!styles[id]) changes.push({ theme: id, label: `${SITE_THEMES[id].name}: partes da versão personalizada` });
  }
  return changes;
}

export const isDraftDirty = (saved: SavedThemeState, draft: ThemeDraft) => draftChanges(saved, draft).length > 0;

/** O que gravar ao aplicar (só o que mudou). */
export interface ThemeApplyPayload {
  theme?: SiteThemeId;
  styles: SiteThemeStyles & Partial<Record<SiteThemeId, SiteThemeStyle>>;
  customs: SiteThemeCustoms;
}

export function draftPayload(saved: SavedThemeState, draft: ThemeDraft): ThemeApplyPayload {
  return {
    ...(draft.theme !== saved.theme ? { theme: draft.theme } : {}),
    styles: changedStyles(saved, draft),
    customs: changedCustoms(saved, draft),
  };
}
