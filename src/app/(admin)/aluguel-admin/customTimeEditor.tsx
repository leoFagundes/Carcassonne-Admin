"use client";

import { LuCircleAlert, LuCopy, LuMinus, LuPlus } from "react-icons/lu";
import Input from "@/components/input";
import type { RentalGameType, RentalSettingsType } from "@/types";
import { dueDateFor, pickUnit, type AvailabilityOptions } from "@/rental/availability";
import { formatDateBR } from "@/rental/dates";
import { formatBRL, parseBRL } from "@/rental/money";
import { periodPricing } from "@/rental/extension";
import { MAX_EXTRA_CHARGE, MAX_EXTRA_DAYS, extraCharge, suggestedPerDay, type CustomTime } from "@/rental/customTime";

type Game = RentalGameType & { id: string };

/** O que o admin está digitando: o valor fica em texto até virar centavos. */
export type CustomDraft = { extraDays: number; charge: CustomTime["charge"]; amountText: string };

export const draftFor = (game: Pick<Game, "price" | "rentalDays">, extraDays: number): CustomDraft => ({
  extraDays: Math.min(MAX_EXTRA_DAYS, Math.max(1, extraDays)),
  charge: "per_day",
  amountText: formatBRL(suggestedPerDay(game)).replace(/^R\$\s*/, ""),
});

/** O rascunho como tempo combinado (null se o valor não é válido). */
export function draftTime(draft: CustomDraft): CustomTime | null {
  const amount = parseBRL(draft.amountText);
  if (amount === null) return null;
  const time: CustomTime = { extraDays: draft.extraDays, charge: draft.charge, amount };
  return extraCharge(time) > MAX_EXTRA_CHARGE ? null : time;
}

/** Quantos dias a mais a cópia aguenta a partir da data (0 a MAX_EXTRA_DAYS). */
export function maxFreeExtra(game: Game, startDate: string, today: string, opts: AvailabilityOptions): number {
  let n = 0;
  while (n < MAX_EXTRA_DAYS && pickUnit({ ...game, rentalDays: game.rentalDays + n + 1 }, startDate, today, opts) !== null) n++;
  return n;
}

const pill = (active: boolean) =>
  `rounded-full border px-3 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
    active
      ? "border-primary-gold bg-primary-gold text-primary-black"
      : "border-primary-gold/20 text-primary-gold/60 hover:border-primary-gold/50 hover:text-primary-gold"
  }`;

const fieldLabel = "px-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-primary-gold/70";

const stepBtn =
  "flex h-8 w-8 items-center justify-center rounded-lg border border-primary-gold/25 text-primary-gold/70 transition-colors hover:border-primary-gold/60 hover:text-primary-gold disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer";

/**
 * Tempo combinado no balcão para um jogo: quantos dias a mais e quanto cobra
 * (por dia ou um valor fechado). A sugestão por dia é o preço do jogo dividido
 * pelos dias do prazo; o admin muda à vontade.
 */
export default function CustomTimeEditor({
  game,
  settings,
  today,
  startDate,
  opts,
  draft,
  onChange,
  onCopyAll,
}: {
  game: Game;
  settings: RentalSettingsType | null;
  today: string;
  startDate: string;
  opts: AvailabilityOptions;
  draft: CustomDraft;
  onChange: (draft: CustomDraft) => void;
  /** Aplicar o mesmo tempo e valor aos outros jogos escolhidos. */
  onCopyAll?: () => void;
}) {
  const time = draftTime(draft);
  const amount = parseBRL(draft.amountText);
  const base = periodPricing(game, settings, today, 1).price;
  const totalDays = game.rentalDays + draft.extraDays;
  const due = dueDateFor(startDate, totalDays, opts);
  const maxFree = startDate >= today ? maxFreeExtra(game, startDate, today, opts) : 0;
  const tooLong = draft.extraDays > maxFree;
  const suggestion = suggestedPerDay(game);
  const setDays = (n: number) => onChange({ ...draft, extraDays: Math.min(MAX_EXTRA_DAYS, Math.max(1, Math.round(n) || 1)) });

  const amountProblem =
    amount === null
      ? "Valor inválido. Use, por exemplo, 5,00."
      : time === null
        ? `Passa do limite de ${formatBRL(MAX_EXTRA_CHARGE)} a mais por jogo.`
        : null;

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-primary-gold/20 bg-primary-gold/[0.03] p-3">
      <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
        <div className="flex flex-col gap-1">
          <span className={fieldLabel}>Dias a mais</span>
          <div className="flex items-center gap-1.5">
            <button type="button" aria-label="Menos um dia" className={stepBtn} disabled={draft.extraDays <= 1} onClick={() => setDays(draft.extraDays - 1)}>
              <LuMinus size={13} />
            </button>
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_EXTRA_DAYS}
              aria-label="Dias a mais"
              value={draft.extraDays}
              onChange={(e) => setDays(Number(e.target.value))}
              className="h-8 w-14 rounded-lg border border-primary-gold/25 bg-primary-black/40 text-center text-sm font-semibold text-primary-gold outline-none focus:border-primary-gold/60 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            />
            <button
              type="button"
              aria-label="Mais um dia"
              className={stepBtn}
              disabled={draft.extraDays >= MAX_EXTRA_DAYS}
              onClick={() => setDays(draft.extraDays + 1)}
            >
              <LuPlus size={13} />
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <span className={fieldLabel}>Como cobra</span>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className={pill(draft.charge === "per_day")} onClick={() => onChange({ ...draft, charge: "per_day" })}>
              Por dia
            </button>
            <button type="button" className={pill(draft.charge === "total")} onClick={() => onChange({ ...draft, charge: "total" })}>
              Valor fechado
            </button>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-1">
        <Input
          labelSpace
          label={draft.charge === "per_day" ? "Valor por dia a mais (R$)" : `Valor pelos ${draft.extraDays} ${draft.extraDays === 1 ? "dia" : "dias"} a mais (R$)`}
          placeholder="0,00"
          inputMode="decimal"
          value={draft.amountText}
          setValue={(e) => onChange({ ...draft, amountText: e.target.value })}
          width="!w-full !max-w-none !min-w-0 sm:!max-w-[220px]"
        />
        {amountProblem ? (
          <p className="text-[11px] text-invalid-color">{amountProblem}</p>
        ) : (
          <p className="text-[11px] text-primary-gold/45">
            Sugestão: {formatBRL(suggestion)} por dia (o preço de {formatBRL(game.price)} dividido por {game.rentalDays} dias).{" "}
            {(draft.charge !== "per_day" || amount !== suggestion) && (
              <button
                type="button"
                onClick={() => onChange({ ...draft, charge: "per_day", amountText: formatBRL(suggestion).replace(/^R\$\s*/, "") })}
                className="underline underline-offset-2 hover:text-primary-gold cursor-pointer"
              >
                Usar a sugestão
              </button>
            )}
          </p>
        )}
      </div>

      {tooLong ? (
        <p className="flex items-start gap-1.5 rounded-lg border border-orange-300/30 bg-orange-300/[0.06] px-2.5 py-2 text-[11px] leading-snug text-orange-200/85">
          <LuCircleAlert size={13} className="mt-px shrink-0 text-orange-300" />
          {maxFree === 0
            ? "A cópia já tem reserva logo depois do prazo normal: não dá para ficar nenhum dia a mais nesta data."
            : `A cópia tem outra reserva depois: dá no máximo +${maxFree} ${maxFree === 1 ? "dia" : "dias"} a partir desta data.`}
          {maxFree > 0 && (
            <button type="button" onClick={() => setDays(maxFree)} className="ml-auto shrink-0 underline underline-offset-2 hover:text-orange-100 cursor-pointer">
              Usar +{maxFree}
            </button>
          )}
        </p>
      ) : (
        <div className="flex flex-col gap-0.5 rounded-lg bg-primary-black/30 px-2.5 py-2 text-[11px] leading-relaxed text-primary-gold/65">
          <span>
            Fica <strong className="text-primary-gold/90">{totalDays} dias</strong> ({game.rentalDays} + {draft.extraDays}) e volta até{" "}
            <strong className="text-primary-gold/90">{formatDateBR(due)}</strong>.
          </span>
          {time && (
            <span>
              {formatBRL(base)}
              {draft.charge === "per_day" ? ` + ${draft.extraDays} × ${formatBRL(time.amount)}` : ` + ${formatBRL(time.amount)}`} ={" "}
              <strong className="text-primary-gold">{formatBRL(base + extraCharge(time))}</strong>
            </span>
          )}
        </div>
      )}

      {onCopyAll && (
        <button
          type="button"
          onClick={onCopyAll}
          className="flex items-center gap-1.5 self-start text-[11px] text-primary-gold/55 underline underline-offset-2 hover:text-primary-gold cursor-pointer"
        >
          <LuCopy size={12} /> Usar o mesmo para todos os jogos
        </button>
      )}
    </div>
  );
}
