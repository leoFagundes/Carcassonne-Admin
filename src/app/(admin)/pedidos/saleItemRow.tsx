"use client";

/**
 * Um item no cardápio de vendas: variações (código e preço), setor,
 * adicionais e se entra nos pedidos. Enter salva, Esc desfaz.
 */
import { useEffect, useRef, useState } from "react";
import { LuEyeOff, LuPlus, LuTrash2, LuX } from "react-icons/lu";
import { formatBRL } from "@/rental/money";
import { MAX_ADDONS, MAX_OPTIONS, newSaleId, suggestMenuSale, type MenuSale, type SaleAddon, type SaleOption, type SaleStatus } from "@/pedidos/catalog";
import type { SaleItem } from "@/services/repositories/SaleCatalogRepository";
import { CodeInput, inputClass, MoneyInput } from "./saleInputs";

export const STATUS_LOOK: Record<SaleStatus, { label: string; dot: string; text: string }> = {
  pronto: { label: "Pronto", dot: "bg-emerald-400", text: "text-emerald-300" },
  faltando: { label: "Faltando", dot: "bg-orange-300", text: "text-orange-300" },
  fora: { label: "Fora dos pedidos", dot: "bg-primary-gold/30", text: "text-primary-gold/45" },
  "nao-configurado": { label: "Não configurado", dot: "border border-primary-gold/40", text: "text-primary-gold/45" },
};

export function StatusTag({ status, dirty }: { status: SaleStatus; dirty: boolean }) {
  const look = STATUS_LOOK[status];
  return (
    <span className={`flex shrink-0 items-center gap-1.5 text-[11px] font-medium ${look.text}`}>
      <span className={`h-2 w-2 rounded-full ${look.dot}`} />
      {look.label}
      {dirty && <span className="rounded-full bg-sky-400/15 px-1.5 py-px text-[10px] text-sky-300">não salvo</span>}
    </span>
  );
}

type Props = {
  item: SaleItem;
  sale: MenuSale | null;
  dirty: boolean;
  saving: boolean;
  problems: string[];
  status: SaleStatus;
  categorySector: string | null;
  sectors: string[];
  usage: Map<number, string[]>;
  canEdit: boolean;
  onChange: (sale: MenuSale) => void;
  onSave: () => void;
  onDiscard: () => void;
  onRemove: () => void;
};

export default function SaleItemRow({ item, sale, dirty, saving, problems, status, categorySector, sectors, usage, canEdit, onChange, onSave, onDiscard, onRemove }: Props) {
  const box = useRef<HTMLFormElement>(null);
  const focusFirst = useRef(false);
  const [editAddons, setEditAddons] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  // Acabou de configurar: o cursor vai para o primeiro código
  useEffect(() => {
    if (sale && focusFirst.current) {
      focusFirst.current = false;
      box.current?.querySelector<HTMLInputElement>("[data-code]")?.focus();
    }
  }, [sale]);
  useEffect(() => {
    if (!confirmRemove) return;
    const t = setTimeout(() => setConfirmRemove(false), 4000);
    return () => clearTimeout(t);
  }, [confirmRemove]);

  const head = (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <StatusTag status={status} dirty={dirty} />
      <span className="text-sm font-medium text-primary-gold/90">{item.name}</span>
      {item.subtype && <span className="text-[11px] text-primary-gold/40">{item.subtype}</span>}
      {!item.isVisible && (
        <span className="flex items-center gap-1 text-[10px] text-primary-gold/40" title="Escondido no cardápio do cliente">
          <LuEyeOff size={11} /> oculto no cardápio
        </span>
      )}
      <span className="ml-auto max-w-full truncate text-[11px] text-primary-gold/40" title={item.value}>
        Cardápio: {item.value || "sem preço"}
      </span>
    </div>
  );

  if (!sale) {
    return (
      <li className="flex flex-col gap-2 rounded-xl border border-primary-gold/10 bg-primary-black/20 px-3.5 py-2.5">
        {head}
        {canEdit && (
          <button
            type="button"
            onClick={() => {
              focusFirst.current = true;
              onChange(suggestMenuSale(item));
            }}
            className="w-fit cursor-pointer rounded-lg border border-dashed border-primary-gold/30 px-3 py-1 text-xs text-primary-gold/70 transition-colors hover:border-primary-gold/60 hover:text-primary-gold"
          >
            Configurar para os pedidos
          </button>
        )}
      </li>
    );
  }

  const update = (patch: Partial<MenuSale>) => onChange({ ...sale, ...patch });
  const setOption = (i: number, patch: Partial<SaleOption>) => update({ options: sale.options.map((o, j) => (j === i ? { ...o, ...patch } : o)) });
  const setAddon = (i: number, patch: Partial<SaleAddon>) => update({ addons: sale.addons.map((a, j) => (j === i ? { ...a, ...patch } : a)) });
  const multi = sale.options.length > 1;
  const repeated = (code: number | null) => code !== null && (usage.get(code)?.length ?? 0) > 1;

  return (
    <li className={`rounded-xl border px-3.5 py-2.5 ${dirty ? "border-sky-400/30 bg-sky-400/[0.03]" : "border-primary-gold/10 bg-primary-black/30"}`}>
      <form
        ref={box}
        className="flex flex-col gap-2.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (dirty && !saving) onSave();
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape" && dirty) {
            e.preventDefault();
            onDiscard();
          }
        }}
      >
        {head}

        <fieldset disabled={!canEdit || saving} className="flex flex-col gap-1.5">
          {multi && (
            <div className="grid grid-cols-[minmax(0,1fr)_5rem_7rem_1.75rem] gap-2 text-[10px] uppercase tracking-wide text-primary-gold/35">
              <span>Variação</span>
              <span className="text-center">Código</span>
              <span className="text-right">Preço</span>
              <span />
            </div>
          )}
          {sale.options.map((o, i) => (
            <div key={o.id} className={multi ? "grid grid-cols-[minmax(0,1fr)_5rem_7rem_1.75rem] items-center gap-2" : "flex flex-wrap items-center gap-2"}>
              {multi ? (
                <input
                  value={o.label}
                  onChange={(e) => setOption(i, { label: e.target.value.slice(0, 40) })}
                  placeholder="Ex.: 500 ml"
                  aria-label="Nome da variação"
                  className={`${inputClass} min-w-0`}
                />
              ) : (
                <span className="text-[11px] text-primary-gold/45">Código</span>
              )}
              <CodeInput data-code="" value={o.code} onChange={(code) => setOption(i, { code })} invalid={repeated(o.code)} aria-label={`Código${multi ? ` (${o.label})` : ""}`} />
              {!multi && <span className="ml-2 text-[11px] text-primary-gold/45">Preço</span>}
              <MoneyInput value={o.priceCents} onChange={(priceCents) => setOption(i, { priceCents })} aria-label={`Preço${multi ? ` (${o.label})` : ""}`} />
              {multi && (
                <button
                  type="button"
                  onClick={() => update({ options: sale.options.filter((_, j) => j !== i) })}
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-primary-gold/35 hover:bg-invalid-color/10 hover:text-invalid-color"
                  aria-label={`Tirar a variação ${o.label}`}
                >
                  <LuX size={14} />
                </button>
              )}
              {!multi && canEdit && (
                <button
                  type="button"
                  onClick={() => update({ options: [...sale.options, { id: newSaleId(), label: "", code: null, priceCents: null }] })}
                  className="ml-1 flex cursor-pointer items-center gap-1 text-[11px] text-primary-gold/50 hover:text-primary-gold"
                >
                  <LuPlus size={12} /> variação (tamanho, sabor…)
                </button>
              )}
            </div>
          ))}
          {multi && canEdit && sale.options.length < MAX_OPTIONS && (
            <button
              type="button"
              onClick={() => update({ options: [...sale.options, { id: newSaleId(), label: "", code: null, priceCents: null }] })}
              className="flex w-fit cursor-pointer items-center gap-1 text-[11px] text-primary-gold/50 hover:text-primary-gold"
            >
              <LuPlus size={12} /> variação
            </button>
          )}

          <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-2">
            <label className="flex items-center gap-2 text-[11px] text-primary-gold/45">
              Setor
              <select
                value={sale.sector ?? ""}
                onChange={(e) => update({ sector: e.target.value || null })}
                className={`${inputClass} py-1 text-xs ${sale.sector && !sectors.includes(sale.sector) ? "border-invalid-color/70" : ""}`}
              >
                <option value="">{categorySector ? `Da categoria (${categorySector})` : "Da categoria (sem setor)"}</option>
                {sectors.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
                {sale.sector && !sectors.includes(sale.sector) && <option value={sale.sector}>{sale.sector} (não existe mais)</option>}
              </select>
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-[11px] text-primary-gold/60">
              <input type="checkbox" checked={sale.active} onChange={(e) => update({ active: e.target.checked })} className="h-3.5 w-3.5 accent-[#e6c56b]" />
              Lançar nos pedidos
            </label>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-primary-gold/45">
              Adicionais:
              {sale.addons.length ? (
                sale.addons.map((a) => (
                  <span key={a.id} className="rounded-full border border-primary-gold/15 px-2 py-px text-primary-gold/65">
                    + {a.label || "sem nome"} {a.priceCents !== null ? formatBRL(a.priceCents) : "(sem preço)"}
                  </span>
                ))
              ) : (
                <span>nenhum</span>
              )}
              {canEdit && (
                <button type="button" onClick={() => setEditAddons((v) => !v)} className="cursor-pointer text-primary-gold/60 underline-offset-2 hover:text-primary-gold hover:underline">
                  {editAddons ? "fechar" : "editar"}
                </button>
              )}
            </div>
          </div>

          {editAddons && (
            <div className="flex flex-col gap-1.5 rounded-lg border border-primary-gold/10 bg-primary-black/30 p-2.5">
              {sale.addons.map((a, i) => (
                <div key={a.id} className="flex items-center gap-2">
                  <input
                    value={a.label}
                    onChange={(e) => setAddon(i, { label: e.target.value.slice(0, 40) })}
                    placeholder="Ex.: Vodka"
                    aria-label="Nome do adicional"
                    className={`${inputClass} min-w-0 flex-1`}
                  />
                  <MoneyInput value={a.priceCents} onChange={(priceCents) => setAddon(i, { priceCents })} aria-label={`Preço do adicional ${a.label}`} />
                  <button
                    type="button"
                    onClick={() => update({ addons: sale.addons.filter((_, j) => j !== i) })}
                    className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-primary-gold/35 hover:bg-invalid-color/10 hover:text-invalid-color"
                    aria-label={`Tirar o adicional ${a.label}`}
                  >
                    <LuX size={14} />
                  </button>
                </div>
              ))}
              {sale.addons.length < MAX_ADDONS && (
                <button
                  type="button"
                  onClick={() => update({ addons: [...sale.addons, { id: newSaleId(), label: "", priceCents: null }] })}
                  className="flex w-fit cursor-pointer items-center gap-1 text-[11px] text-primary-gold/50 hover:text-primary-gold"
                >
                  <LuPlus size={12} /> adicional
                </button>
              )}
            </div>
          )}
        </fieldset>

        {sale.active && problems.length > 0 && <p className="text-[11px] leading-relaxed text-orange-200/80">{problems.join(" ")}</p>}

        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            {dirty && (
              <>
                <button
                  type="submit"
                  disabled={saving}
                  className="cursor-pointer rounded-lg bg-primary-gold px-3 py-1 text-xs font-semibold text-primary-black transition hover:brightness-105 disabled:opacity-50"
                >
                  {saving ? "Salvando…" : "Salvar"} <span className="font-normal opacity-60">Enter</span>
                </button>
                <button type="button" onClick={onDiscard} className="cursor-pointer rounded-lg px-2 py-1 text-xs text-primary-gold/60 hover:text-primary-gold">
                  Desfazer <span className="opacity-60">Esc</span>
                </button>
              </>
            )}
            {item.sale && (
              <button
                type="button"
                onClick={() => (confirmRemove ? (setConfirmRemove(false), onRemove()) : setConfirmRemove(true))}
                className={`ml-auto flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[11px] transition-colors ${confirmRemove ? "bg-invalid-color/15 text-invalid-color" : "text-primary-gold/35 hover:text-invalid-color"}`}
              >
                <LuTrash2 size={12} /> {confirmRemove ? "Confirmar: tirar os dados de venda" : "Tirar os dados de venda"}
              </button>
            )}
          </div>
        )}
      </form>
    </li>
  );
}
