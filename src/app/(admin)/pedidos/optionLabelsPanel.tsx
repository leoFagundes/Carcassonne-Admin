"use client";

/**
 * Nomes das opções em massa (Cardápio de vendas): cada nome em uso, quantos
 * itens usam, e o nome novo. "Tirar parênteses" sugere "Broto" para
 * "Broto (4 pedaços)". Aplicar vira mudança a salvar (Salvar tudo), como o
 * resto da página. O cardápio do cliente não muda.
 */
import { useMemo, useState } from "react";
import { LuArrowRight, LuX } from "react-icons/lu";
import { optionLabelCounts, renameOptionLabels, shortOptionLabel, type MenuSale } from "@/pedidos/catalog";
import { inputClass } from "./saleInputs";

export default function OptionLabelsPanel({
  items,
  onApply,
  onClose,
}: {
  /** Todos os itens com os dados de venda de agora (com as mudanças não salvas). */
  items: { id: string; sale: MenuSale | null }[];
  /** Os itens que mudaram e quantos nomes trocaram. */
  onApply: (changed: Record<string, MenuSale>, renamed: number) => void;
  onClose: () => void;
}) {
  const labels = useMemo(() => optionLabelCounts(items), [items]);
  const [next, setNext] = useState<Record<string, string>>({});
  const value = (label: string) => next[label] ?? label;
  const pending = labels.filter((l) => value(l.label).trim() && value(l.label).trim() !== l.label);
  const withParens = labels.filter((l) => shortOptionLabel(l.label) !== l.label);

  const apply = () => {
    const changed = renameOptionLabels(items, Object.fromEntries(pending.map((l) => [l.label, value(l.label)])));
    onApply(changed, pending.length);
  };

  return (
    <section aria-label="Nomes das opções" className="flex flex-col gap-3 rounded-2xl border border-primary-gold/25 bg-secondary-black/70 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h3 className="text-sm font-semibold text-primary-gold">Nomes das opções</h3>
          <p className="text-xs leading-relaxed text-primary-gold/50">
            Troca o nome em todos os itens de uma vez. É o nome que sai na comanda e na conta (ex.: “Pizza de Calabresa (Grande)”); o cardápio do cliente não muda.
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label="Fechar" className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-primary-gold/45 hover:text-primary-gold">
          <LuX size={16} />
        </button>
      </div>

      {labels.length === 0 ? (
        <p className="py-3 text-center text-xs text-primary-gold/45">Nenhum item com opções nomeadas.</p>
      ) : (
        <>
          {withParens.length > 0 && (
            <button
              type="button"
              onClick={() => setNext((prev) => ({ ...prev, ...Object.fromEntries(withParens.map((l) => [l.label, shortOptionLabel(l.label)])) }))}
              className="w-fit cursor-pointer rounded-lg border border-primary-gold/30 px-3 py-1.5 text-xs text-primary-gold/80 transition-colors hover:bg-primary-gold/10"
            >
              Tirar o que está entre parênteses ({withParens.length} {withParens.length === 1 ? "nome" : "nomes"})
            </button>
          )}
          <ul className="flex max-h-80 flex-col gap-1.5 overflow-y-auto pr-1">
            {labels.map((l) => {
              const changed = value(l.label).trim() !== l.label;
              return (
                <li key={l.label} className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
                  <span className="min-w-0 text-xs text-primary-gold/70">
                    <span className="block truncate" title={l.label}>
                      {l.label}
                    </span>
                    <span className="text-[10px] text-primary-gold/35">{l.count === 1 ? "1 item" : `${l.count} itens`}</span>
                  </span>
                  <LuArrowRight size={13} aria-hidden className={changed ? "text-primary-gold" : "text-primary-gold/25"} />
                  <input
                    value={value(l.label)}
                    onChange={(e) => setNext((prev) => ({ ...prev, [l.label]: e.target.value.slice(0, 40) }))}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && pending.length) {
                        e.preventDefault();
                        apply();
                      }
                    }}
                    aria-label={`Nome novo para ${l.label}`}
                    className={`${inputClass} min-w-0 ${changed ? "border-primary-gold/70" : ""}`}
                  />
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap items-center gap-2 border-t border-primary-gold/10 pt-3">
            <button
              type="button"
              onClick={apply}
              disabled={!pending.length}
              className="cursor-pointer rounded-lg bg-primary-gold px-3 py-1.5 text-xs font-semibold text-primary-black transition hover:brightness-105 disabled:cursor-default disabled:opacity-40"
            >
              Trocar {pending.length ? `${pending.length} ${pending.length === 1 ? "nome" : "nomes"}` : "nomes"}
            </button>
            {Object.keys(next).length > 0 && (
              <button type="button" onClick={() => setNext({})} className="cursor-pointer rounded-lg px-2 py-1.5 text-xs text-primary-gold/55 hover:text-primary-gold">
                Desfazer as trocas
              </button>
            )}
            <span className="text-[11px] text-primary-gold/40">Depois, Salvar tudo grava.</span>
          </div>
        </>
      )}
    </section>
  );
}
