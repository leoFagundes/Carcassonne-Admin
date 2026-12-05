"use client";

import type { RentalGameType, RentalSettingsType } from "@/types";
import { formatBRL } from "@/rental/money";
import { extensionFor, extraPeriodPrice, maxPeriodsFor, periodLabel, periodPricing } from "@/rental/extension";
import { gamePricing } from "@/rental/discounts";

type GamePick = Pick<RentalGameType, "price" | "discount" | "rentalDays" | "allowExtension" | "testOnly" | "testRules">;
type Settings = Pick<RentalSettingsType, "extension" | "promotion"> | null | undefined;

/**
 * "Quanto tempo fica com você?": um botão por período (1 semana, 2 semanas…),
 * cada um com o preço total. Período em que a cópia não está livre fica
 * marcado como ocupado. Sem "mais tempo" para este jogo, não aparece.
 */
export default function PeriodPicker({
  game,
  settings,
  today,
  value,
  onChange,
  isFree,
  label = "Quanto tempo fica com você?",
}: {
  game: GamePick;
  settings: Settings;
  today: string;
  value: number;
  onChange: (periods: number) => void;
  /** A cópia está livre por esse tanto de períodos na data escolhida? (ausente = sim) */
  isFree?: (periods: number) => boolean;
  label?: string;
}) {
  const max = maxPeriodsFor(game, settings);
  if (max <= 1) return null;
  const options = Array.from({ length: max }, (_, i) => i + 1);
  const ext = extensionFor(game, settings);
  const each = extraPeriodPrice(gamePricing(game, settings, today).price, ext);

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[11px] font-medium text-primary-gold/65">{label}</span>
      <div role="radiogroup" aria-label={label} className={`grid gap-1.5 ${max === 4 ? "grid-cols-2 min-[440px]:grid-cols-4" : max === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
        {options.map((n) => {
          const pricing = periodPricing(game, settings, today, n);
          const free = isFree ? isFree(n) : true;
          const selected = value === n;
          return (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={!free && !selected}
              onClick={() => onChange(n)}
              className={`flex min-w-0 flex-col items-center justify-center rounded-lg border px-1.5 py-1.5 leading-tight transition-colors cursor-pointer disabled:cursor-not-allowed ${
                selected
                  ? free
                    ? "border-primary-gold bg-primary-gold text-primary-black"
                    : "border-orange-400/70 bg-orange-500/15 text-orange-100"
                  : free
                    ? "border-primary-gold/20 bg-primary-black/40 text-primary-gold/85 hover:border-primary-gold/50"
                    : "border-dashed border-primary-gold/15 text-primary-gold/30"
              }`}
            >
              <span className="text-[12.5px] font-semibold whitespace-nowrap">{periodLabel(pricing.days)}</span>
              <span className={`text-[11px] whitespace-nowrap ${selected && free ? "text-primary-black/75" : ""}`}>
                {free ? formatBRL(pricing.price) : "Ocupado"}
              </span>
            </button>
          );
        })}
      </div>
      <span className="text-[10.5px] text-primary-gold/45">
        {each === 0
          ? `Mais tempo sem custo a mais.`
          : `Cada ${periodLabel(game.rentalDays).replace(/^1 /, "")} a mais: +${formatBRL(each)}.`}
      </span>
    </div>
  );
}
