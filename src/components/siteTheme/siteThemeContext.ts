"use client";

import { createContext, useContext } from "react";
import type { SiteThemeId, SiteThemeStyle } from "@/types";
import {
  FULL_PARTS,
  type PendingThemeReminder,
  type SiteThemeCustoms,
  type SiteThemeParts,
  type SiteThemeReminders,
  type SiteThemeStyles,
} from "@/utils/siteThemes";

export const SiteThemeContext = createContext<SiteThemeId>("default");

/** Tema ativo no site (fora do provider, sempre "default"). */
export const useSiteTheme = () => useContext(SiteThemeContext);

export interface SiteThemeStyleValue {
  /** Versão do tema que está no ar. */
  style: SiteThemeStyle;
  /** Versão escolhida para cada tema (para a aba Temas do admin). */
  styles: SiteThemeStyles;
  /** O que o tema no ar mostra (partes ligadas). */
  parts: SiteThemeParts;
  /** Partes escolhidas na versão personalizada de cada tema. */
  customs: SiteThemeCustoms;
}

export const SiteThemeStyleContext = createContext<SiteThemeStyleValue>({
  style: "full",
  styles: {},
  parts: FULL_PARTS,
  customs: {},
});

/** Versão (completa, minimalista ou personalizada) do tema no ar e de cada tema. */
export const useSiteThemeStyle = () => useContext(SiteThemeStyleContext);

export interface SiteThemeRemindersValue {
  /** Avisos configurados, por tema. */
  reminders: SiteThemeReminders;
  /** Avisos que estão valendo agora: ligados, no período e com o tema fora do ar. */
  pending: PendingThemeReminder[];
  /** Data usada para os avisos ("YYYY-MM-DD"), atualizada a cada minuto. */
  today: string;
}

export const SiteThemeRemindersContext = createContext<SiteThemeRemindersValue>({
  reminders: {},
  pending: [],
  today: "",
});

/** Avisos de tema em tempo real (para o menu do admin e a aba Temas). */
export const useSiteThemeReminders = () => useContext(SiteThemeRemindersContext);
