import type { IconType } from "react-icons";
import {
  GiBeerStein,
  GiCampfire,
  GiCarnivalMask,
  GiCastle,
  GiFireworkRocket,
  GiHeartWings,
  GiMeepleKing,
  GiPolarStar,
  GiPumpkinLantern,
  GiRabbit,
  GiShamrock,
  GiTrophyCup,
} from "react-icons/gi";
import type { SiteThemeId, SiteThemeReminder } from "@/types";
import { formatReminderDate, isYearlyReminder } from "@/utils/siteThemes";

/** Símbolo de cada tema, ao lado do nome. */
export const THEME_ICONS: Record<SiteThemeId, IconType> = {
  default: GiCastle,
  carnaval: GiCarnivalMask,
  stpatricks: GiShamrock,
  pascoa: GiRabbit,
  aniversario: GiMeepleKing,
  namorados: GiHeartWings,
  junina: GiCampfire,
  oktoberfest: GiBeerStein,
  halloween: GiPumpkinLantern,
  natal: GiPolarStar,
  reveillon: GiFireworkRocket,
  torneio: GiTrophyCup,
};

export const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** "01/06 – 30/06" (todo ano) ou com o ano, quando o período é de um ano só. */
export function shortPeriod(reminder: SiteThemeReminder) {
  if (isYearlyReminder(reminder)) {
    return `${formatReminderDate(reminder.start)} – ${formatReminderDate(reminder.end)}`;
  }
  const [sy, sm, sd] = reminder.start.split("-");
  const [ey, em, ed] = reminder.end.split("-");
  return sy === ey ? `${sd}/${sm} – ${ed}/${em}/${ey.slice(2)}` : `${sd}/${sm}/${sy.slice(2)} – ${ed}/${em}/${ey.slice(2)}`;
}

/** Título de cada bloco da aba (com o número do passo, quando houver). */
export const SECTION_TITLE = "text-[14px] font-semibold text-primary-gold";
/** Os títulos (h1–h6) usam a fonte medieval no site; aqui, a mesma do texto. */
export const TITLE_FONT = { fontFamily: "var(--font-saira)" } as const;
export const SECTION_HINT = "text-[11px] text-primary-gold/45 leading-relaxed";
export const CARD = "rounded-2xl border border-primary-gold/15 bg-secondary-black/40";
