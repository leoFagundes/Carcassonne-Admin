"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { RentalExtension, RentalGameType } from "@/types";
import RentalGameRepository from "@/services/repositories/RentalGameRepository";
import { formatBRL } from "@/rental/money";
import {
  MAX_EXTRA_AMOUNT,
  MAX_EXTRA_PERCENT,
  MAX_MAX_PERIODS,
  MIN_MAX_PERIODS,
  periodLabel,
  periodPricing,
  sanitizeExtension,
} from "@/rental/extension";
import { todaySP } from "@/rental/dates";
import { FieldNote, PillChoice, SubLabel, ToggleRow } from "./settingsBlocks";

type Game = RentalGameType & { id: string };

const field =
  "h-10 w-28 rounded-lg border border-primary-gold/25 bg-primary-black px-3 text-sm text-primary-gold outline-none focus:border-primary-gold/60";

const centsText = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");

/** "10,50", "R$ 10" → centavos; inválido → null. */
function parseCents(text: string): number | null {
  const clean = text.replace(/R\$/gi, "").replace(/\s/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  return Math.round(Number(clean) * 100);
}

/**
 * Regras do "mais tempo de aluguel": liga, até quantos períodos e quanto
 * custa cada período a mais, com um exemplo ao vivo num jogo de verdade.
 */
export default function ExtensionSettings({
  value,
  onChange,
  game,
}: {
  value: RentalExtension | undefined;
  onChange: (next: RentalExtension) => void;
  /** Regras de um jogo só (jogo de teste): sempre ligado, exemplo com o próprio jogo, sem a nota dos outros jogos. */
  game?: { name: string; price: number; rentalDays: number };
}) {
  const ext = game ? { ...sanitizeExtension(value), enabled: true } : sanitizeExtension(value);
  const set = (patch: Partial<RentalExtension>) => onChange({ ...ext, ...patch });

  // Valor fixo digitado em reais (o número salvo é em centavos)
  const [amountText, setAmountText] = useState(() => (ext.kind === "amount" ? centsText(ext.value) : "10,00"));
  const [percentText, setPercentText] = useState(() => (ext.kind === "percent" ? String(ext.value) : "50"));
  const amountBad = ext.kind === "amount" && parseCents(amountText) === null;
  const percentBad = ext.kind === "percent" && !/^\d{1,3}$/.test(percentText.trim());

  const [games, setGames] = useState<Game[] | null>(null);
  useEffect(() => RentalGameRepository.subscribeToAll(setGames), []);
  const active = useMemo(() => (games ?? []).filter((game) => game.isActive), [games]);
  const outside = active.filter((game) => game.allowExtension === false);
  const [exampleId, setExampleId] = useState<string>("");
  const example = game
    ? ({ id: "", allowExtension: true, ...game } as Game)
    : active.find((game) => game.id === exampleId) ??
    active.find((game) => game.allowExtension !== false) ??
    ({ id: "", name: "Jogo de exemplo", price: 3000, rentalDays: 7 } as Game);

  const today = todaySP();
  const rows = Array.from({ length: ext.maxPeriods }, (_, i) => periodPricing(example, { extension: { ...ext, enabled: true } }, today, i + 1));

  return (
    <div className="flex flex-col gap-4">
      {!game && (
      <ToggleRow
        checked={ext.enabled}
        onChange={(enabled) => set({ enabled })}
        title="Deixar o cliente escolher mais tempo"
        description={
          ext.enabled
            ? `Ligado: no pedido, cada jogo mostra as opções de tempo (ex.: ${periodLabel(7)}, ${periodLabel(14)}…) com o preço de cada uma.`
            : "Desligado: cada jogo fica só o prazo do cadastro dele (ex.: 7 dias)."
        }
      />
      )}

      {ext.enabled && (
        <>
          <div className="flex flex-col gap-2">
            <PillChoice
              label="Até quanto tempo o cliente pode escolher"
              options={Array.from({ length: MAX_MAX_PERIODS - MIN_MAX_PERIODS + 1 }, (_, i) => {
                const n = MIN_MAX_PERIODS + i;
                return { value: n, label: `${n}× o prazo` };
              })}
              value={ext.maxPeriods}
              onChange={(maxPeriods) => set({ maxPeriods })}
            />
            <FieldNote>
              O prazo é o de cada jogo (no cadastro). Num jogo de 7 dias, {ext.maxPeriods}× = até {periodLabel(7 * ext.maxPeriods)}.
            </FieldNote>
          </div>

          <div className="flex flex-col gap-2">
            <SubLabel>Preço de cada período a mais</SubLabel>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Como cobrar o período a mais">
              {(
                [
                  ["percent", "Porcentagem do preço do jogo"],
                  ["amount", "Valor fixo"],
                ] as const
              ).map(([kind, label]) => (
                <button
                  key={kind}
                  type="button"
                  role="radio"
                  aria-checked={ext.kind === kind}
                  onClick={() => {
                    if (kind === "percent") set({ kind, value: Math.min(MAX_EXTRA_PERCENT, Number(percentText) || 0) });
                    else set({ kind, value: parseCents(amountText) ?? 0 });
                  }}
                  className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    ext.kind === kind
                      ? "border-primary-gold bg-primary-gold text-primary-black"
                      : "border-primary-gold/20 text-primary-gold/60 hover:border-primary-gold/50 hover:text-primary-gold"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {ext.kind === "percent" ? (
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-2">
                  <input
                    inputMode="numeric"
                    value={percentText}
                    aria-label="Porcentagem por período a mais"
                    onChange={(event) => {
                      const text = event.target.value.replace(/[^\d]/g, "").slice(0, 3);
                      setPercentText(text);
                      if (text) set({ value: Math.min(MAX_EXTRA_PERCENT, Number(text)) });
                    }}
                    className={field}
                  />
                  <span className="text-sm text-primary-gold/70">% do preço</span>
                </label>
                <span className="flex gap-1">
                  {[50, 75, 100].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => {
                        setPercentText(String(pct));
                        set({ value: pct });
                      }}
                      className={`rounded-full border px-2.5 py-1 text-[11px] cursor-pointer ${
                        ext.value === pct ? "border-primary-gold/60 text-primary-gold" : "border-primary-gold/15 text-primary-gold/50 hover:text-primary-gold"
                      }`}
                    >
                      {pct}%
                    </button>
                  ))}
                </span>
              </div>
            ) : (
              <label className="flex items-center gap-2">
                <span className="text-sm text-primary-gold/70">R$</span>
                <input
                  inputMode="decimal"
                  value={amountText}
                  aria-label="Valor por período a mais"
                  onChange={(event) => {
                    setAmountText(event.target.value);
                    const cents = parseCents(event.target.value);
                    if (cents !== null) set({ value: Math.min(MAX_EXTRA_AMOUNT, cents) });
                  }}
                  className={field}
                />
                <span className="text-sm text-primary-gold/70">por período a mais</span>
              </label>
            )}
            {(amountBad || percentBad) && <span className="text-[11px] text-orange-300">Digite um número válido (ex.: {ext.kind === "amount" ? "10,00" : "50"}).</span>}
            <FieldNote>
              {ext.kind === "percent"
                ? `Com ${ext.value}%, um jogo de R$ 30,00 por semana fica R$ ${centsText(3000 + Math.round((3000 * ext.value) / 100))} por 2 semanas. Promoção vale para o aluguel todo.`
                : "O mesmo valor para todos os jogos, por período a mais. Promoção não mexe no valor fixo."}
            </FieldNote>
          </div>

          {/* Exemplo ao vivo */}
          <div className="flex flex-col gap-2 rounded-xl border border-primary-gold/15 bg-primary-black/40 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SubLabel>Como o cliente vê</SubLabel>
              {!game && active.length > 0 && (
                <select
                  value={example.id}
                  onChange={(event) => setExampleId(event.target.value)}
                  aria-label="Jogo do exemplo"
                  className="h-8 max-w-[60%] rounded-lg border border-primary-gold/20 bg-primary-black px-2 text-xs text-primary-gold cursor-pointer"
                >
                  {active.map((game) => (
                    <option key={game.id} value={game.id} className="bg-primary-black">
                      {game.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <span className="text-xs text-primary-gold/55">
              {example.name} · {formatBRL(example.price)} por {periodLabel(example.rentalDays)}
            </span>
            {example.allowExtension === false ? (
              <span className="text-xs text-orange-300/90">Este jogo está de fora (só o prazo normal). Mude no cadastro dele.</span>
            ) : (
              <div className={`grid gap-1.5 ${ext.maxPeriods === 4 ? "grid-cols-2 sm:grid-cols-4" : ext.maxPeriods === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
                {rows.map((row, i) => (
                  <div
                    key={row.periods}
                    className={`flex flex-col items-center rounded-lg border px-2 py-1.5 leading-tight ${
                      i === 0 ? "border-primary-gold bg-primary-gold text-primary-black" : "border-primary-gold/20 text-primary-gold/85"
                    }`}
                  >
                    <span className="text-[12.5px] font-semibold">{periodLabel(row.days)}</span>
                    <span className="text-[11px]">{formatBRL(row.price)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {!game && (
          <FieldNote tone="box">
            Quer deixar um jogo só com o prazo normal (ex.: muito procurado)? Desmarque{" "}
            <strong>Permitir mais tempo</strong> no cadastro do jogo, em{" "}
            <Link href="/aluguel-admin?tab=jogos" className="underline underline-offset-2">
              Jogos
            </Link>
            .{" "}
            {outside.length > 0
              ? `${outside.length} ${outside.length === 1 ? "jogo está" : "jogos estão"} de fora: ${outside
                  .slice(0, 4)
                  .map((game) => game.name)
                  .join(", ")}${outside.length > 4 ? "…" : ""}.`
              : "Hoje todos os jogos aceitam mais tempo."}{" "}
            A cópia precisa estar livre o período todo: se houver outra reserva logo depois, o cliente vê a opção como
            &ldquo;Ocupado&rdquo;.
          </FieldNote>
          )}
        </>
      )}
    </div>
  );
}
