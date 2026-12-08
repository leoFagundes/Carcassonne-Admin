"use client";

/**
 * Um combo no cardápio de vendas: código, preço e as partes (cada parte é
 * "um destes itens"; parte sem itens só aparece na conta, ex.: Passaporte).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { LuArrowDown, LuArrowUp, LuPlus, LuSearch, LuTrash2, LuX } from "react-icons/lu";
import { MAX_SLOT_CHOICES, MAX_SLOTS, newSaleId, suggestComboSale, type ComboSale, type ComboSlot, type SaleStatus } from "@/pedidos/catalog";
import type { SaleCombo } from "@/services/repositories/SaleCatalogRepository";
import { CodeInput, inputClass, MoneyInput } from "./saleInputs";
import { StatusTag } from "./saleItemRow";

/** Uma opção que dá para escolher num combo (item configurado + variação). */
export type PickableOption = { itemId: string; optionId: string; name: string; category: string; code: number | null };

type Props = {
  combo: SaleCombo;
  sale: ComboSale | null;
  dirty: boolean;
  saving: boolean;
  problems: string[];
  status: SaleStatus;
  usage: Map<number, string[]>;
  options: PickableOption[];
  canEdit: boolean;
  onChange: (sale: ComboSale) => void;
  onSave: () => void;
  onDiscard: () => void;
  onRemove: () => void;
};

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

function SlotPicker({ slot, options, onToggle, onClose }: { slot: ComboSlot; options: PickableOption[]; onToggle: (o: PickableOption) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  const chosen = (o: PickableOption) => slot.choices.some((c) => c.itemId === o.itemId && c.optionId === o.optionId);
  const words = norm(q).split(/\s+/).filter(Boolean);
  const shown = options.filter((o) => {
    const hay = norm(`${o.name} ${o.category} ${o.code ?? ""}`);
    return words.every((w) => hay.includes(w));
  });
  return (
    <div
      className="flex flex-col gap-2 rounded-lg border border-primary-gold/15 bg-primary-black/40 p-2.5"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <div className="relative">
        <LuSearch size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-primary-gold/40" />
        <input
          ref={input}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            // Enter marca o primeiro da lista (não salva o combo)
            if (e.key === "Enter") {
              e.preventDefault();
              if (shown[0]) onToggle(shown[0]);
            }
          }}
          placeholder="Buscar item ou categoria (Enter marca o primeiro)"
          className={`${inputClass} w-full pl-8`}
        />
      </div>
      {options.length === 0 ? (
        <p className="text-[11px] text-primary-gold/45">Nenhum item configurado ainda. Configure os itens acima para escolher aqui.</p>
      ) : (
        <ul className="flex max-h-56 flex-col gap-0.5 overflow-y-auto">
          {shown.slice(0, 60).map((o) => (
            <li key={`${o.itemId}:${o.optionId}`}>
              <label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-xs text-primary-gold/75 hover:bg-primary-gold/5">
                <input type="checkbox" checked={chosen(o)} onChange={() => onToggle(o)} className="h-3.5 w-3.5 accent-[#e6c56b]" />
                <span className="w-12 shrink-0 font-mono text-[11px] text-primary-gold/40">{o.code ?? "—"}</span>
                <span className="min-w-0 flex-1 truncate">{o.name}</span>
                <span className="shrink-0 text-[10px] text-primary-gold/35">{o.category}</span>
              </label>
            </li>
          ))}
          {shown.length === 0 && <li className="px-2 py-1 text-[11px] text-primary-gold/45">Nada encontrado.</li>}
        </ul>
      )}
      <button type="button" onClick={onClose} className="w-fit cursor-pointer text-[11px] text-primary-gold/60 hover:text-primary-gold">
        Pronto <span className="opacity-60">Esc</span>
      </button>
    </div>
  );
}

export default function SaleComboRow({ combo, sale, dirty, saving, problems, status, usage, options, canEdit, onChange, onSave, onDiscard, onRemove }: Props) {
  const [picking, setPicking] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const byKey = useMemo(() => new Map(options.map((o) => [`${o.itemId}:${o.optionId}`, o])), [options]);
  useEffect(() => {
    if (!confirmRemove) return;
    const t = setTimeout(() => setConfirmRemove(false), 4000);
    return () => clearTimeout(t);
  }, [confirmRemove]);

  const head = (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <StatusTag status={status} dirty={dirty} />
      <span className="text-sm font-medium text-primary-gold/90">{combo.name}</span>
      <span className="ml-auto text-[11px] text-primary-gold/40">Cardápio: {combo.value || "sem preço"}</span>
      {combo.description && <p className="w-full text-[11px] leading-relaxed text-primary-gold/45">{combo.description}</p>}
    </div>
  );

  if (!sale) {
    return (
      <li className="flex flex-col gap-2 rounded-xl border border-primary-gold/10 bg-primary-black/20 px-3.5 py-2.5">
        {head}
        {canEdit && (
          <button
            type="button"
            onClick={() => onChange(suggestComboSale(combo))}
            className="w-fit cursor-pointer rounded-lg border border-dashed border-primary-gold/30 px-3 py-1 text-xs text-primary-gold/70 transition-colors hover:border-primary-gold/60 hover:text-primary-gold"
          >
            Configurar para os pedidos
          </button>
        )}
      </li>
    );
  }

  const update = (patch: Partial<ComboSale>) => onChange({ ...sale, ...patch });
  // Marcas opcionais: some do registro quando desligadas (o banco não aceita "undefined")
  const setFlag = (key: "auto" | "offByRange", on: boolean, patch: Partial<ComboSale> = {}) => {
    const next: ComboSale = { ...sale, ...patch };
    if (on) next[key] = true;
    else delete next[key];
    onChange(next);
  };
  const setSlot = (i: number, patch: Partial<ComboSlot>) => update({ slots: sale.slots.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const moveSlot = (i: number, dir: -1 | 1) => {
    const slots = [...sale.slots];
    const j = i + dir;
    if (j < 0 || j >= slots.length) return;
    [slots[i], slots[j]] = [slots[j], slots[i]];
    update({ slots });
  };
  const toggleChoice = (i: number, o: PickableOption) => {
    const slot = sale.slots[i];
    const has = slot.choices.some((c) => c.itemId === o.itemId && c.optionId === o.optionId);
    const choices = has
      ? slot.choices.filter((c) => !(c.itemId === o.itemId && c.optionId === o.optionId))
      : [...slot.choices, { itemId: o.itemId, optionId: o.optionId }].slice(0, MAX_SLOT_CHOICES);
    setSlot(i, { choices });
  };

  return (
    <li className={`rounded-xl border px-3.5 py-2.5 ${dirty ? "border-sky-400/30 bg-sky-400/[0.03]" : "border-primary-gold/10 bg-primary-black/30"}`}>
      <form
        className="flex flex-col gap-2.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (dirty && !saving) onSave();
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape" && dirty && !picking) {
            e.preventDefault();
            onDiscard();
          }
        }}
      >
        {head}
        <fieldset disabled={!canEdit || saving} className="flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-[11px] text-primary-gold/45">
              Código
              <CodeInput value={sale.code} onChange={(code) => update({ code })} invalid={sale.code !== null && (usage.get(sale.code)?.length ?? 0) > 1} />
            </label>
            <label className="flex items-center gap-2 text-[11px] text-primary-gold/45">
              Preço
              <MoneyInput value={sale.priceCents} onChange={(priceCents) => update({ priceCents })} aria-label="Preço do combo" />
            </label>
            <label className="flex cursor-pointer items-center gap-2 text-[11px] text-primary-gold/60">
              <input type="checkbox" checked={sale.active} onChange={(e) => setFlag("offByRange", false, { active: e.target.checked })} className="h-3.5 w-3.5 accent-[#e6c56b]" />
              Lançar nos pedidos
            </label>
            <label
              className="flex cursor-pointer items-center gap-2 text-[11px] text-primary-gold/60"
              title="Na conta, quando os itens do combo foram lançados separados, junta no preço do combo sem precisar montar"
            >
              <input type="checkbox" checked={sale.auto === true} onChange={(e) => setFlag("auto", e.target.checked)} className="h-3.5 w-3.5 accent-[#e6c56b]" />
              Juntar sozinho no fechamento
            </label>
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-[10px] uppercase tracking-wide text-primary-gold/35">O que vem no combo</span>
            {sale.slots.map((slot, i) => (
              <div key={slot.id} className="flex flex-col gap-2 rounded-lg border border-primary-gold/10 bg-primary-black/20 p-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="w-5 text-center text-xs text-primary-gold/40">{i + 1}.</span>
                  <input
                    value={slot.label}
                    onChange={(e) => setSlot(i, { label: e.target.value.slice(0, 60) })}
                    placeholder="Ex.: Pizza broto"
                    aria-label={`Nome da parte ${i + 1}`}
                    className={`${inputClass} min-w-0 flex-1`}
                  />
                  <label className="flex items-center gap-1.5 text-[11px] text-primary-gold/45">
                    Qtd.
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={slot.qty}
                      onChange={(e) => setSlot(i, { qty: Math.min(20, Math.max(1, Math.round(Number(e.target.value) || 1))) })}
                      className={`${inputClass} w-14 text-center`}
                    />
                  </label>
                  <div className="flex">
                    <button type="button" onClick={() => moveSlot(i, -1)} disabled={i === 0} className="cursor-pointer p-1 text-primary-gold/40 hover:text-primary-gold disabled:opacity-20" aria-label="Subir">
                      <LuArrowUp size={13} />
                    </button>
                    <button type="button" onClick={() => moveSlot(i, 1)} disabled={i === sale.slots.length - 1} className="cursor-pointer p-1 text-primary-gold/40 hover:text-primary-gold disabled:opacity-20" aria-label="Descer">
                      <LuArrowDown size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => update({ slots: sale.slots.filter((_, j) => j !== i) })}
                      className="cursor-pointer p-1 text-primary-gold/35 hover:text-invalid-color"
                      aria-label={`Tirar a parte ${slot.label}`}
                    >
                      <LuX size={14} />
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 pl-7">
                  {slot.choices.length ? (
                    slot.choices.map((c) => {
                      const o = byKey.get(`${c.itemId}:${c.optionId}`);
                      return (
                        <span key={`${c.itemId}:${c.optionId}`} className={`rounded-full border px-2 py-px text-[11px] ${o ? "border-primary-gold/20 text-primary-gold/70" : "border-invalid-color/40 text-invalid-color"}`}>
                          {o ? o.name : "item que não existe mais"}
                        </span>
                      );
                    })
                  ) : (
                    <span className="text-[11px] text-primary-gold/40">Sem itens: só aparece na conta (ex.: Passaporte).</span>
                  )}
                  {canEdit && (
                    <button type="button" onClick={() => setPicking(picking === slot.id ? null : slot.id)} className="cursor-pointer text-[11px] text-primary-gold/60 hover:text-primary-gold hover:underline">
                      {picking === slot.id ? "fechar" : "escolher itens"}
                    </button>
                  )}
                </div>
                {picking === slot.id && <SlotPicker slot={slot} options={options} onToggle={(o) => toggleChoice(i, o)} onClose={() => setPicking(null)} />}
              </div>
            ))}
            {canEdit && sale.slots.length < MAX_SLOTS && (
              <button
                type="button"
                onClick={() => update({ slots: [...sale.slots, { id: newSaleId(), label: "", qty: 1, choices: [] }] })}
                className="flex w-fit cursor-pointer items-center gap-1 text-[11px] text-primary-gold/50 hover:text-primary-gold"
              >
                <LuPlus size={12} /> parte do combo
              </button>
            )}
          </div>
        </fieldset>

        {sale.active && problems.length > 0 && <p className="text-[11px] leading-relaxed text-orange-200/80">{problems.join(" ")}</p>}

        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            {dirty && (
              <>
                <button type="submit" disabled={saving} className="cursor-pointer rounded-lg bg-primary-gold px-3 py-1 text-xs font-semibold text-primary-black transition hover:brightness-105 disabled:opacity-50">
                  {saving ? "Salvando…" : "Salvar"}
                </button>
                <button type="button" onClick={onDiscard} className="cursor-pointer rounded-lg px-2 py-1 text-xs text-primary-gold/60 hover:text-primary-gold">
                  Desfazer <span className="opacity-60">Esc</span>
                </button>
              </>
            )}
            {combo.sale && (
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

