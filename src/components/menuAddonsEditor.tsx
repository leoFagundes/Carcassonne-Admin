"use client";

/**
 * Extras cobrados à parte (+ Bacon R$ 5,00), no formulário do item do cardápio.
 * Ficam nos dados de venda do item: o garçom escolhe ao lançar e o cliente vê no
 * cardápio. As observações continuam para avisos do item (sem preço).
 */
import { LuArrowDownToLine, LuPlus, LuX } from "react-icons/lu";
import { MAX_ADDONS, newSaleId, type SaleAddon } from "@/pedidos/catalog";
import AddonListSelect from "@/app/(admin)/pedidos/addonListSelect";
import type { AddonList } from "@/pedidos/config";
import { inputClass, MoneyInput } from "@/app/(admin)/pedidos/saleInputs";

type Props = {
  addons: SaleAddon[];
  setAddons: (next: SaleAddon[]) => void;
  /** O item já tem dados de venda (sem eles não há onde guardar os extras). */
  hasSale: boolean;
  /** Observações com preço que podem virar extras. */
  pricedObservations: number;
  onMoveObservations: () => void;
  problem: string | null;
  /** Listas de opções (Pedidos → Cardápio de vendas → Opções dos extras). */
  lists?: AddonList[];
};

export default function MenuAddonsEditor({ addons, setAddons, hasSale, pricedObservations, onMoveObservations, problem, lists = [] }: Props) {
  const set = (i: number, patch: Partial<SaleAddon>) => setAddons(addons.map((a, j) => (j === i ? { ...a, ...patch } : a)));

  return (
    <section aria-label="Extras cobrados à parte" className="flex w-full max-w-[524px] flex-col gap-2 rounded-xl border border-primary-gold/15 bg-primary-black/30 p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-primary-gold/70">Extras cobrados à parte</h3>
        <span className="text-[11px] text-primary-gold/45">O garçom escolhe ao lançar; o cliente vê no cardápio.</span>
      </div>

      {!hasSale ? (
        <p className="text-xs text-primary-gold/55">
          Os extras ficam nos dados de venda do item. Configure o item em Pedidos → Vendas e os extras aparecem aqui.
          {pricedObservations > 0 && ` Há ${pricedObservations === 1 ? "1 observação" : `${pricedObservations} observações`} com preço que pode${pricedObservations === 1 ? "" : "m"} virar extra.`}
        </p>
      ) : (
        <>
          {addons.map((a, i) => (
            <div key={a.id} className={`flex items-center gap-2 ${lists.length ? "flex-wrap" : ""}`}>
              <span className="text-xs text-primary-gold/40">+</span>
              <input
                value={a.label}
                onChange={(e) => set(i, { label: e.target.value.slice(0, 40) })}
                placeholder="Ex.: Molho extra"
                aria-label="Nome do extra"
                className={`${inputClass} min-w-0 flex-1 ${lists.length ? "basis-32" : ""}`}
              />
              <AddonListSelect addon={a} lists={lists} onChange={(next) => setAddons(addons.map((x, j) => (j === i ? next : x)))} />
              <MoneyInput value={a.priceCents} onChange={(priceCents) => set(i, { priceCents })} aria-label={`Preço do extra ${a.label}`} />
              <button
                type="button"
                onClick={() => setAddons(addons.filter((_, j) => j !== i))}
                className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-primary-gold/35 hover:bg-invalid-color/10 hover:text-invalid-color"
                aria-label={`Tirar o extra ${a.label}`}
              >
                <LuX size={14} />
              </button>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {addons.length < MAX_ADDONS && (
              <button
                type="button"
                onClick={() => setAddons([...addons, { id: newSaleId(), label: "", priceCents: null }])}
                className="flex w-fit cursor-pointer items-center gap-1 text-xs text-primary-gold/55 hover:text-primary-gold"
              >
                <LuPlus size={12} /> {addons.length ? "outro extra" : "adicionar um extra (ex.: + bacon R$ 5,00)"}
              </button>
            )}
            {pricedObservations > 0 && (
              <button
                type="button"
                onClick={onMoveObservations}
                className="flex w-fit cursor-pointer items-center gap-1 text-xs text-primary-gold/75 hover:text-primary-gold"
              >
                <LuArrowDownToLine size={12} />
                {pricedObservations === 1 ? "Trazer 1 observação com preço" : `Trazer ${pricedObservations} observações com preço`}
              </button>
            )}
          </div>
          {problem && <p className="text-xs text-orange-200/90">{problem}</p>}
        </>
      )}
    </section>
  );
}
