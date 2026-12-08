"use client";

/**
 * Montar combo no fechamento: o garçom lançou os itens separados e quem fecha
 * junta. Primeiro escolhe o combo (os que dão para montar com a conta vêm
 * primeiro); depois, em cada parte, qual item da conta entra (já vem com o mais
 * caro escolhido). Só monta se sair mais barato que separado.
 * Teclado: Tab/setas nos botões, Enter escolhe; Esc volta/sai.
 */
import { useMemo, useState } from "react";
import { LuArrowLeft, LuCheck, LuPackagePlus, LuTicket } from "react-icons/lu";
import { slotFits, type AutoCombo, type AutoComboSlot } from "@/pedidos/closingRules";
import type { ChoiceEntrada, ChoiceLine, ManualPick } from "@/pedidos/manualCombo";
import { formatBRL } from "@/rental/money";
import BottomSheet from "../../lancar/bottomSheet";

type Option = { key: string; label: string; number: number; cents: number };
type Props = {
  combos: AutoCombo[];
  choices: { lines: ChoiceLine[]; entradas: ChoiceEntrada[] };
  /** Conta com mais de uma comanda: mostra o número de cada item. */
  multi: boolean;
  onApply: (combo: AutoCombo, picks: ManualPick[]) => void;
  onClose: () => void;
};

/** O que serve na parte, sem o que outras partes já pegaram. `picks`: parte → chave escolhida. */
function optionsFor(slot: AutoComboSlot, choices: Props["choices"], picks: Record<string, string>, slots: AutoComboSlot[]): Option[] {
  const takenBy = (key: string) => slots.filter((s) => s.id !== slot.id && picks[s.id] === key).length;
  if (slot.entrada) {
    return choices.entradas
      .filter((e) => takenBy(`e:${e.comandaId}`) === 0)
      .map((e) => ({ key: `e:${e.comandaId}`, label: "Entrada", number: e.number, cents: e.priceCents }));
  }
  return choices.lines
    .filter((l) => slotFits(slot, l) && l.free - takenBy(`l:${l.lineId}`) > 0)
    .map((l) => ({ key: `l:${l.lineId}`, label: l.name, number: l.number, cents: l.unitCents }))
    .sort((a, b) => b.cents - a.cents);
}

/** Preenche cada parte com o mais caro que ainda serve (null = falta alguma). */
function autoPick(combo: AutoCombo, choices: Props["choices"]): Record<string, string> | null {
  const picks: Record<string, string> = {};
  for (const slot of combo.slots) {
    const first = optionsFor(slot, choices, picks, combo.slots)[0];
    if (!first) return null;
    picks[slot.id] = first.key;
  }
  return picks;
}

export default function ComboBuilder({ combos, choices, multi, onApply, onClose }: Props) {
  const [chosen, setChosen] = useState<number | null>(null);
  const [picks, setPicks] = useState<Record<string, string>>({});

  const ranked = useMemo(
    () =>
      combos
        .map((combo, i) => {
          const auto = autoPick(combo, choices);
          const missing = auto ? [] : combo.slots.filter((s) => !optionsFor(s, choices, {}, combo.slots).length).map((s) => s.label);
          return { combo, i, auto, missing };
        })
        .sort((a, b) => Number(!!b.auto) - Number(!!a.auto)),
    [combos, choices],
  );

  const combo = chosen === null ? null : combos[chosen];
  const priceOf = (key: string | undefined) => {
    if (!key) return 0;
    if (key.startsWith("e:")) return choices.entradas.find((e) => `e:${e.comandaId}` === key)?.priceCents ?? 0;
    return choices.lines.find((l) => `l:${l.lineId}` === key)?.unitCents ?? 0;
  };
  const complete = !!combo && combo.slots.every((s) => picks[s.id]);
  const gross = combo ? combo.slots.reduce((s, slot) => s + priceOf(picks[slot.id]), 0) : 0;
  const saving = combo ? gross - combo.priceCents : 0;
  const ok = complete && saving > 0;

  const apply = () => {
    if (!combo || !ok) return;
    onApply(
      combo,
      combo.slots.map((s) => {
        const key = picks[s.id];
        return key.startsWith("e:") ? { slotId: s.id, lineId: null, comandaId: key.slice(2) } : { slotId: s.id, lineId: key.slice(2), comandaId: null };
      }),
    );
  };

  if (!combo) {
    return (
      <BottomSheet title="Montar combo" subtitle="Itens lançados separados que formam um combo" onClose={onClose} autoFocus="[data-combo]">
        <ul className="flex flex-col gap-2 pb-1" aria-label="Combos">
          {ranked.map(({ combo: c, i, auto, missing }) => (
            <li key={c.id}>
              <button
                type="button"
                data-combo={auto ? "" : undefined}
                disabled={!auto}
                onClick={() => {
                  setChosen(i);
                  setPicks(auto ?? {});
                }}
                className="flex w-full cursor-pointer items-center gap-3 rounded-xl border border-primary-gold/20 px-3 py-2.5 text-left transition-colors hover:border-primary-gold/60 disabled:cursor-default disabled:opacity-45 disabled:hover:border-primary-gold/20"
              >
                <LuPackagePlus size={18} className="shrink-0 text-emerald-300/80" aria-hidden />
                <span className="flex min-w-0 flex-1 flex-col leading-snug">
                  <span className="text-sm font-semibold text-primary-gold">{c.name}</span>
                  <span className="text-xs text-primary-gold/50">{auto ? c.slots.map((s) => s.label).join(" + ") : `Falta na conta: ${missing.join(", ") || "item livre"}`}</span>
                </span>
                <span className="shrink-0 text-sm font-semibold text-primary-gold tabular-nums">{formatBRL(c.priceCents)}</span>
              </button>
            </li>
          ))}
        </ul>
        {!ranked.length && <p className="text-sm text-primary-gold/50">Nenhum combo pronto no cardápio de vendas.</p>}
      </BottomSheet>
    );
  }

  return (
    <BottomSheet
      title={combo.name}
      subtitle={`Combo ${formatBRL(combo.priceCents)} · escolha o item de cada parte`}
      onClose={() => setChosen(null)}
      autoFocus="[data-apply]"
      footer={
        <div className="flex flex-col gap-2">
          <p className={`text-center text-xs tabular-nums ${ok ? "text-emerald-300/85" : "text-orange-200"}`}>
            {!complete ? "Falta escolher uma parte." : ok ? `Separado ${formatBRL(gross)} → combo ${formatBRL(combo.priceCents)} · economia de ${formatBRL(saving)}` : `Não sai mais barato que separado (${formatBRL(gross)}).`}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setChosen(null)}
              className="flex h-12 cursor-pointer items-center gap-1.5 rounded-xl border border-primary-gold/15 px-3.5 text-sm text-primary-gold/70 hover:border-primary-gold/40"
            >
              <LuArrowLeft size={16} /> Outro combo
            </button>
            <button
              type="button"
              data-apply
              disabled={!ok}
              onClick={apply}
              className="ml-auto flex h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary-gold px-4 text-base font-bold text-primary-black transition hover:brightness-105 disabled:cursor-default disabled:opacity-40"
            >
              <LuCheck size={18} strokeWidth={3} /> Montar combo
            </button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-4 pb-1">
        {combo.slots.map((slot) => {
          const opts = optionsFor(slot, choices, picks, combo.slots);
          return (
            <section key={slot.id} className="flex flex-col gap-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-widest text-primary-gold/55">{slot.label}</h3>
              <div role="radiogroup" aria-label={slot.label} className="flex flex-col gap-1.5">
                {opts.map((o) => {
                  const on = picks[slot.id] === o.key;
                  return (
                    <button
                      key={o.key}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => setPicks((p) => ({ ...p, [slot.id]: o.key }))}
                      className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm transition-colors ${
                        on ? "border-primary-gold bg-primary-gold/12 text-primary-gold" : "border-primary-gold/20 text-primary-gold/75 hover:border-primary-gold/50"
                      }`}
                    >
                      <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${on ? "border-primary-gold" : "border-primary-gold/40"}`}>
                        {on && <span className="h-2 w-2 rounded-full bg-primary-gold" />}
                      </span>
                      {slot.entrada && <LuTicket size={14} className="text-primary-gold/50" aria-hidden />}
                      <span className="min-w-0 flex-1">{o.label}</span>
                      {(multi || slot.entrada) && <span className="rounded bg-primary-gold/10 px-1 font-mono text-[10px] text-primary-gold/55">{o.number}</span>}
                      <span className="shrink-0 tabular-nums text-primary-gold/70">{formatBRL(o.cents)}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </BottomSheet>
  );
}
