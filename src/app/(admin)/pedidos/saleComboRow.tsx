"use client";

/**
 * Um combo no Cardápio de vendas. Fechado, mostra o resumo (código, preço e o
 * que vem); aberto, o editor: código, preço, as duas marcas e as partes. Cada
 * parte é "um destes itens" ou o Passaporte (a entrada da comanda).
 * Os itens marcados aparecem por categoria, sem repetir o que é igual (comboChoices).
 * Teclado: Enter abre/salva, Esc desfaz o que não foi salvo (ou fecha).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { LuArrowDown, LuArrowUp, LuCheck, LuChevronDown, LuListPlus, LuMinus, LuPencil, LuPlus, LuSearch, LuTicket, LuTrash2, LuX } from "react-icons/lu";
import { formatBRL } from "@/rental/money";
import { isPassport, MAX_SLOT_CHOICES, MAX_SLOTS, newSaleId, parsePriceText, suggestComboSale, type ComboSale, type ComboSlot, type SaleStatus } from "@/pedidos/catalog";
import { groupChoices, setChoices, type PickableOption } from "@/pedidos/comboChoices";
import type { SaleCombo } from "@/services/repositories/SaleCatalogRepository";
import { CodeInput, inputClass, MoneyInput } from "./saleInputs";
import { StatusTag } from "./saleItemRow";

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

const MAX_QTY = 20;

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

const iconBtn = "flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-primary-gold/65 transition-colors hover:bg-primary-gold/10 hover:text-primary-gold disabled:cursor-default disabled:opacity-20 disabled:hover:bg-transparent";

const slotBtn = "flex min-h-9 w-fit cursor-pointer items-center gap-1.5 rounded-lg border border-primary-gold/30 px-3 text-xs text-primary-gold/85 transition-colors hover:border-primary-gold/60 hover:bg-primary-gold/10";

/** Quantos itens diferentes a parte aceita. */
const itemCount = (slot: ComboSlot) => new Set(slot.choices.map((c) => c.itemId)).size;

/** Marcar os itens de uma parte: busca e lista por categoria, com "marcar todos" do que a busca mostra. */
function SlotPicker({ slot, options, onChange, onClose }: { slot: ComboSlot; options: PickableOption[]; onChange: (choices: ComboSlot["choices"]) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  const chosen = new Set(slot.choices.map((c) => `${c.itemId}:${c.optionId}`));
  const has = (o: PickableOption) => chosen.has(`${o.itemId}:${o.optionId}`);
  const set = (list: PickableOption[], on: boolean) => onChange(setChoices(slot.choices, list, on, MAX_SLOT_CHOICES));
  const words = norm(q).split(/\s+/).filter(Boolean);
  const shown = options.filter((o) => {
    const hay = norm(`${o.name} ${o.category} ${o.code ?? ""}`);
    return words.every((w) => hay.includes(w));
  });
  const categories = [...new Set(shown.map((o) => o.category))].map((name) => ({ name, list: shown.filter((o) => o.category === name) }));
  const full = slot.choices.length >= MAX_SLOT_CHOICES;
  return (
    <div
      className="flex flex-col gap-2 rounded-lg border border-primary-gold/25 bg-primary-black/70 p-2.5"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <LuSearch size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-primary-gold/60" />
          <input
            ref={input}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              // Enter marca o primeiro da lista (não salva o combo)
              if (e.key === "Enter") {
                e.preventDefault();
                if (shown[0] && words.length) set([shown[0]], !has(shown[0]));
              }
            }}
            placeholder="Buscar item, tamanho ou categoria"
            aria-label="Buscar itens para esta parte"
            className={`${inputClass} h-10 w-full pl-8`}
          />
        </div>
        <button type="button" onClick={onClose} className="h-10 shrink-0 cursor-pointer rounded-lg border border-primary-gold/35 px-3 text-xs font-semibold text-primary-gold hover:bg-primary-gold/10">
          Pronto
        </button>
      </div>
      {options.length === 0 ? (
        <p className="text-xs text-primary-gold/60">Nenhum item configurado ainda. Configure na aba Itens para escolher aqui.</p>
      ) : (
        <div className="flex max-h-72 flex-col gap-2 overflow-y-auto pr-1">
          {categories.map(({ name, list }) => {
            const all = list.every(has);
            return (
              <div key={name} role="group" aria-label={name}>
                <div className="flex items-center justify-between gap-2 border-b border-primary-gold/10 px-2 py-1">
                  <span className="text-xs font-semibold text-primary-gold/85">
                    {name} <span className="font-normal text-primary-gold/60 tabular-nums">{list.filter(has).length} de {list.length}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => set(list, !all)}
                    aria-label={`${all ? "Desmarcar" : "Marcar"} todos de ${name}`}
                    className="min-h-8 cursor-pointer rounded-md px-2 text-xs text-primary-gold/75 underline-offset-2 hover:text-primary-gold hover:underline"
                  >
                    {all ? "Desmarcar todos" : "Marcar todos"}
                  </button>
                </div>
                <ul className="grid grid-cols-1 sm:grid-cols-2">
                  {list.map((o) => (
                    <li key={`${o.itemId}:${o.optionId}`}>
                      <label className={`flex min-h-9 cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-xs hover:bg-primary-gold/5 ${has(o) ? "text-primary-gold" : "text-primary-gold/70"}`}>
                        <input type="checkbox" checked={has(o)} onChange={() => set([o], !has(o))} className="h-4 w-4 shrink-0 accent-[#e6c56b] [color-scheme:dark]" />
                        <span className="min-w-0 flex-1">{o.name}</span>
                        <span className="shrink-0 font-mono text-[11px] text-primary-gold/60">{o.code ?? "—"}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
          {shown.length === 0 && <p className="px-2 py-1 text-xs text-primary-gold/60">Nada encontrado.</p>}
        </div>
      )}
      {full && <p className="text-[11px] text-orange-200/85">Limite de {MAX_SLOT_CHOICES} opções nesta parte.</p>}
    </div>
  );
}

/** Itens marcados de uma parte, por categoria. O "x" tira o item (com todas as opções dele). */
function SlotChoices({ slot, options, canEdit, onChange }: { slot: ComboSlot; options: PickableOption[]; canEdit: boolean; onChange: (choices: ComboSlot["choices"]) => void }) {
  const { groups, missing } = useMemo(() => groupChoices(slot.choices, options), [slot.choices, options]);
  const chip = "inline-flex max-w-full items-center gap-1 rounded-full border py-0.5 text-xs";
  return (
    <div className="flex flex-col gap-2">
      {groups.map((g) => (
        <div key={g.category} className="flex flex-col gap-1.5">
          <span className="text-xs text-primary-gold/60">
            <strong className="font-semibold text-primary-gold/85">{g.category}</strong>
            {g.common && ` (${g.common})`} · {g.items.length}
          </span>
          <div className="flex flex-wrap gap-1.5">
            {g.items.map((it) => (
              <span key={it.itemId} title={it.labels.length > 1 ? it.labels.join(", ") : undefined} className={`${chip} border-primary-gold/20 pl-2.5 text-primary-gold/85 ${canEdit ? "pr-0.5" : "pr-2.5"}`}>
                <span className="min-w-0">
                  {it.name}
                  {it.detail && <span className="text-primary-gold/60"> · {it.detail}</span>}
                </span>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => onChange(slot.choices.filter((c) => c.itemId !== it.itemId))}
                    aria-label={`Tirar ${it.name}`}
                    className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-primary-gold/60 hover:bg-invalid-color/15 hover:text-invalid-color"
                  >
                    <LuX size={12} />
                  </button>
                )}
              </span>
            ))}
          </div>
        </div>
      ))}
      {missing.length > 0 && (
        <span className={`${chip} w-fit border-invalid-color/50 pl-2.5 text-invalid-color ${canEdit ? "pr-0.5" : "pr-2.5"}`}>
          {missing.length === 1 ? "1 item que não existe mais" : `${missing.length} itens que não existem mais`}
          {canEdit && (
            <button type="button" onClick={() => onChange(setChoices(slot.choices, missing, false, MAX_SLOT_CHOICES))} aria-label="Tirar o que não existe mais" className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full hover:bg-invalid-color/15">
              <LuX size={12} />
            </button>
          )}
        </span>
      )}
    </div>
  );
}

/** Marca com nome e explicação curta. */
function Mark({ checked, onChange, label, hint }: { checked: boolean; onChange: (on: boolean) => void; label: string; hint: string }) {
  return (
    <label className={`flex min-w-0 cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2 transition-colors ${checked ? "border-primary-gold/40 bg-primary-gold/[0.07]" : "border-primary-gold/15 hover:border-primary-gold/35"}`}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[#e6c56b] [color-scheme:dark]" />
      <span className="flex min-w-0 flex-col">
        <span className="text-xs font-semibold text-primary-gold/90">{label}</span>
        <span className="text-[11px] leading-snug text-primary-gold/60">{hint}</span>
      </span>
    </label>
  );
}

export default function SaleComboRow({ combo, sale, dirty, saving, problems, status, usage, options, canEdit, onChange, onSave, onDiscard, onRemove }: Props) {
  const box = useRef<HTMLFormElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [picking, setPicking] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  // Com mudança não salva, fica aberto
  const expanded = !!sale && (open || dirty);
  useEffect(() => {
    if (!confirmRemove) return;
    const t = setTimeout(() => setConfirmRemove(false), 4000);
    return () => clearTimeout(t);
  }, [confirmRemove]);

  const close = () => {
    setOpen(false);
    setPicking(null);
    setTimeout(() => opener.current?.focus(), 0);
  };
  /** Fecha a escolha de itens e devolve o foco ao botão da parte. */
  const closePicker = () => {
    const id = picking;
    setPicking(null);
    setTimeout(() => box.current?.querySelector<HTMLElement>(`[data-pick="${id}"]`)?.focus(), 0);
  };

  // Preço do cardápio diferente do de venda: avisa (o cliente vê um, a conta cobra outro)
  const menuCents = parsePriceText(combo.value)[0]?.priceCents ?? null;
  const priceDiffers = !!sale && sale.priceCents !== null && menuCents !== null && menuCents !== sale.priceCents;

  const title = (
    <span className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-0.5">
      <StatusTag status={status} dirty={dirty} />
      <span className="text-sm font-semibold text-primary-gold">{combo.name}</span>
    </span>
  );

  // ── Não configurado ──
  if (!sale) {
    return (
      <li className="flex flex-col gap-2 rounded-xl border border-primary-gold/10 bg-primary-black/30 px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {title}
          <span className="ml-auto text-xs text-primary-gold/60">Cardápio: {combo.value || "sem preço"}</span>
        </div>
        {combo.description && <p className="text-xs leading-relaxed text-primary-gold/60">{combo.description}</p>}
        {canEdit && (
          <button
            type="button"
            onClick={() => {
              setOpen(true);
              onChange(suggestComboSale(combo));
            }}
            className="min-h-9 w-fit cursor-pointer rounded-lg border border-dashed border-primary-gold/30 px-3 text-xs text-primary-gold/75 transition-colors hover:border-primary-gold/60 hover:text-primary-gold"
          >
            Configurar para os pedidos
          </button>
        )}
      </li>
    );
  }

  // ── Fechado: resumo ──
  if (!expanded) {
    return (
      <li className="rounded-xl border border-primary-gold/10 bg-primary-black/30">
        <button
          ref={opener}
          type="button"
          onClick={() => setOpen(true)}
          aria-expanded={false}
          className="flex w-full cursor-pointer flex-col gap-2 rounded-xl px-3.5 py-3 text-left transition-colors hover:bg-primary-gold/[0.04] focus-visible:outline focus-visible:outline-1 focus-visible:outline-primary-gold/60"
        >
          <span className="flex w-full items-start gap-2">
            {title}
            <span className="ml-auto flex shrink-0 items-center gap-1 text-[11px] text-primary-gold/60">
              {canEdit ? <LuPencil size={11} /> : <LuChevronDown size={12} />} {canEdit ? "Editar" : "Ver"}
            </span>
          </span>
          <span className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="flex items-center gap-1.5 rounded-md border border-primary-gold/15 bg-primary-black/40 px-1.5 py-0.5 tabular-nums">
              <span className={`font-mono font-semibold ${sale.code === null ? "text-orange-300" : "text-primary-gold"}`}>{sale.code ?? "sem código"}</span>
              <span className={sale.priceCents === null ? "text-orange-300" : "text-primary-gold/75"}>{sale.priceCents === null ? "sem preço" : formatBRL(sale.priceCents)}</span>
            </span>
            {sale.auto && (
              <span className="flex items-center gap-1 text-primary-gold/65">
                <LuCheck size={11} /> Junta sozinho
              </span>
            )}
            {priceDiffers && <span className="text-orange-300">No cardápio: {formatBRL(menuCents)}</span>}
          </span>
          {sale.slots.length > 0 && (
            <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-primary-gold/85">
              {sale.slots.map((s, i) => (
                <span key={s.id} className="flex min-w-0 items-center gap-1.5">
                  {i > 0 && <LuPlus size={11} aria-hidden className="shrink-0 text-primary-gold/60" />}
                  <span className="min-w-0">
                    {s.qty > 1 && `${s.qty}x `}
                    {s.label || "sem nome"}
                    {isPassport(s) ? (
                      <span className="text-primary-gold/60"> (entrada)</span>
                    ) : s.choices.length > 0 ? (
                      <span className="text-primary-gold/60">
                        {" "}
                        ({itemCount(s)} {itemCount(s) === 1 ? "item" : "itens"})
                      </span>
                    ) : (
                      <span className="text-orange-300"> (falta escolher)</span>
                    )}
                  </span>
                </span>
              ))}
            </span>
          )}
          {sale.active && problems.length > 0 && (
            <span className="text-xs text-orange-200/85">
              {problems[0]}
              {problems.length > 1 ? ` (e mais ${problems.length - 1})` : ""}
            </span>
          )}
        </button>
      </li>
    );
  }

  // ── Aberto: editor ──
  const update = (patch: Partial<ComboSale>) => onChange({ ...sale, ...patch });
  // Marcas opcionais: some do registro quando desligadas (o banco não aceita "undefined")
  const setFlag = (key: "auto" | "offByRange", on: boolean, patch: Partial<ComboSale> = {}) => {
    const next: ComboSale = { ...sale, ...patch };
    if (on) next[key] = true;
    else delete next[key];
    onChange(next);
  };
  const setSlot = (i: number, patch: Partial<ComboSlot>) => update({ slots: sale.slots.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  /** Itens da parte: sem nenhum, fica "falta escolher" (não vira Passaporte sozinha). */
  const setItems = (i: number, choices: ComboSlot["choices"]) => setSlot(i, { choices, entrada: false });
  const setPassport = (i: number, on: boolean) => {
    const slot = sale.slots[i];
    setSlot(i, { choices: [], entrada: on, ...(on && !slot.label.trim() ? { label: "Passaporte" } : {}) });
    setPicking(null);
    // O botão tocado some: o foco vai para o que ficou no lugar
    setTimeout(() => box.current?.querySelector<HTMLElement>(on ? `[data-passport="${slot.id}"]` : `[data-pick="${slot.id}"]`)?.focus(), 0);
  };
  const moveSlot = (i: number, dir: -1 | 1) => {
    const slots = [...sale.slots];
    const j = i + dir;
    if (j < 0 || j >= slots.length) return;
    [slots[i], slots[j]] = [slots[j], slots[i]];
    update({ slots });
  };
  const addSlot = () => {
    const slot: ComboSlot = { id: newSaleId(), label: "", qty: 1, choices: [], entrada: false };
    update({ slots: [...sale.slots, slot] });
    setTimeout(() => box.current?.querySelector<HTMLInputElement>(`[data-slot-name="${slot.id}"]`)?.focus(), 0);
  };
  const repeated = sale.code !== null && (usage.get(sale.code)?.length ?? 0) > 1;

  return (
    <li className={`rounded-xl border px-3.5 py-3 ${dirty ? "border-sky-400/30 bg-sky-400/[0.03]" : "border-primary-gold/25 bg-primary-black/40"}`}>
      <form
        ref={box}
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!dirty || saving) return;
          // Salvou: fecha (se falhar, a mudança continua e o editor fica aberto)
          setOpen(false);
          setPicking(null);
          onSave();
        }}
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          e.preventDefault();
          if (picking) closePicker();
          else if (dirty) onDiscard();
          else close();
        }}
      >
        <div className="flex flex-col gap-1">
          <div className="flex items-start gap-2">
            {title}
            <button type="button" onClick={close} disabled={dirty} className="ml-auto shrink-0 cursor-pointer text-[11px] text-primary-gold/60 hover:text-primary-gold disabled:hidden">
              Fechar <span className="hidden opacity-60 sm:inline">Esc</span>
            </button>
          </div>
          {combo.description && (
            <p className="text-xs leading-relaxed text-primary-gold/60">
              No cardápio: {combo.description}
              {combo.value && ` · ${combo.value}`}
            </p>
          )}
        </div>

        <fieldset disabled={!canEdit || saving} className="flex min-w-0 flex-col gap-4">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)] sm:items-stretch">
            <div className="flex flex-wrap gap-3">
              <label className="flex flex-col gap-1 text-[11px] text-primary-gold/65">
                Código
                <CodeInput value={sale.code} onChange={(code) => update({ code })} invalid={repeated} className="h-10" />
              </label>
              <label className="flex flex-col gap-1 text-[11px] text-primary-gold/65">
                Preço
                <MoneyInput value={sale.priceCents} onChange={(priceCents) => update({ priceCents })} aria-label="Preço do combo" className="[&_input]:h-10" />
              </label>
            </div>
            <Mark checked={sale.active} onChange={(on) => setFlag("offByRange", false, { active: on })} label="Lançar nos pedidos" hint="Aparece para o garçom" />
            <Mark checked={sale.auto === true} onChange={(on) => setFlag("auto", on)} label="Juntar sozinho no fechamento" hint="Itens lançados separados viram o combo na conta" />
          </div>
          {priceDiffers && <p className="-mt-2 text-xs text-orange-200/85">O cardápio do cliente mostra {formatBRL(menuCents)}.</p>}

          <div className="flex flex-col gap-2">
            <h4 className="text-xs font-semibold text-primary-gold/85">O que vem no combo</h4>
            <ol className="flex flex-col gap-2">
              {sale.slots.map((slot, i) => (
                <li key={slot.id} className="flex flex-col gap-2.5 rounded-lg border border-primary-gold/15 bg-primary-black/30 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span aria-hidden className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary-gold/15 text-xs font-semibold text-primary-gold">
                      {i + 1}
                    </span>
                    <input
                      data-slot-name={slot.id}
                      value={slot.label}
                      onChange={(e) => setSlot(i, { label: e.target.value.slice(0, 60) })}
                      placeholder="Ex.: Pizza broto"
                      aria-label={`Nome da parte ${i + 1}`}
                      className={`${inputClass} h-10 min-w-0 flex-1 basis-40 ${slot.label ? "" : "border-orange-300/40"}`}
                    />
                    <span className="ml-auto flex shrink-0 items-center gap-1">
                      <span role="group" aria-label={`Quantidade da parte ${i + 1}`} className="flex items-center rounded-lg border border-primary-gold/20">
                        <button type="button" onClick={() => setSlot(i, { qty: slot.qty - 1 })} disabled={slot.qty <= 1} aria-label="Menos um" className={iconBtn}>
                          <LuMinus size={13} />
                        </button>
                        <span aria-live="polite" className="w-7 text-center text-sm font-semibold text-primary-gold tabular-nums">
                          {slot.qty}x
                        </span>
                        <button type="button" onClick={() => setSlot(i, { qty: slot.qty + 1 })} disabled={slot.qty >= MAX_QTY} aria-label="Mais um" className={iconBtn}>
                          <LuPlus size={13} />
                        </button>
                      </span>
                      {canEdit && (
                        <>
                          <button type="button" onClick={() => moveSlot(i, -1)} disabled={i === 0} className={iconBtn} aria-label={`Subir a parte ${i + 1}`} title="Subir">
                            <LuArrowUp size={14} />
                          </button>
                          <button type="button" onClick={() => moveSlot(i, 1)} disabled={i === sale.slots.length - 1} className={iconBtn} aria-label={`Descer a parte ${i + 1}`} title="Descer">
                            <LuArrowDown size={14} />
                          </button>
                          <button type="button" onClick={() => update({ slots: sale.slots.filter((_, j) => j !== i) })} className={`${iconBtn} hover:bg-invalid-color/10 hover:text-invalid-color`} aria-label={`Tirar a parte ${slot.label || i + 1}`} title="Tirar esta parte">
                            <LuTrash2 size={14} />
                          </button>
                        </>
                      )}
                    </span>
                  </div>
                  <div className="flex flex-col gap-2 sm:pl-8">
                    {isPassport(slot) ? (
                      <>
                        <span className={`inline-flex w-fit items-center gap-1.5 rounded-full border border-primary-gold/45 bg-primary-gold/10 py-0.5 pl-2.5 text-xs font-semibold text-primary-gold ${canEdit ? "pr-0.5" : "pr-2.5"}`}>
                          <LuTicket size={13} aria-hidden /> Passaporte (entrada)
                          {canEdit && (
                            <button
                              type="button"
                              data-passport={slot.id}
                              onClick={() => setPassport(i, false)}
                              aria-label="Tirar o Passaporte desta parte"
                              title="Tirar o Passaporte para escolher itens"
                              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-primary-gold/60 hover:bg-invalid-color/15 hover:text-invalid-color"
                            >
                              <LuX size={12} />
                            </button>
                          )}
                        </span>
                        <p className="text-xs leading-relaxed text-primary-gold/60">É a entrada da comanda: já está no preço do combo, a conta não cobra de novo.</p>
                      </>
                    ) : slot.choices.length ? (
                      <SlotChoices slot={slot} options={options} canEdit={canEdit} onChange={(choices) => setItems(i, choices)} />
                    ) : (
                      picking !== slot.id && <p className="text-xs text-orange-200/85">Falta dizer o que entra nesta parte: itens do cardápio ou o Passaporte.</p>
                    )}
                    {picking === slot.id ? (
                      <SlotPicker slot={slot} options={options} onChange={(choices) => setItems(i, choices)} onClose={closePicker} />
                    ) : (
                      canEdit &&
                      !isPassport(slot) && (
                        <div className="flex flex-wrap gap-2">
                          <button type="button" data-pick={slot.id} onClick={() => setPicking(slot.id)} className={slotBtn}>
                            <LuListPlus size={14} /> Escolher itens
                          </button>
                          {!slot.choices.length && (
                            <button type="button" onClick={() => setPassport(i, true)} className={slotBtn}>
                              <LuTicket size={14} /> Passaporte (entrada)
                            </button>
                          )}
                        </div>
                      )
                    )}
                  </div>
                </li>
              ))}
            </ol>
            {canEdit && sale.slots.length < MAX_SLOTS && (
              <button
                type="button"
                onClick={addSlot}
                className="flex min-h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-dashed border-primary-gold/25 text-xs text-primary-gold/70 transition-colors hover:border-primary-gold/60 hover:text-primary-gold"
              >
                <LuPlus size={13} /> Acrescentar parte
              </button>
            )}
          </div>
        </fieldset>

        {sale.active && problems.length > 0 && <p className="text-xs leading-relaxed text-orange-200/85">{problems.join(" ")}</p>}

        {canEdit && (
          <div className="flex flex-wrap items-center gap-2 border-t border-primary-gold/10 pt-3">
            {dirty ? (
              <>
                <button type="submit" disabled={saving} className="min-h-9 cursor-pointer rounded-lg bg-primary-gold px-4 text-xs font-semibold text-primary-black transition hover:brightness-105 disabled:opacity-50">
                  {saving ? "Salvando…" : "Salvar"} <span className="font-normal opacity-60">Enter</span>
                </button>
                <button type="button" onClick={onDiscard} className="min-h-9 cursor-pointer rounded-lg px-2 text-xs text-primary-gold/70 hover:text-primary-gold">
                  {combo.sale ? "Desfazer" : "Cancelar"} <span className="hidden opacity-60 sm:inline">Esc</span>
                </button>
              </>
            ) : (
              <span className="text-[11px] text-primary-gold/60">Salvo. Qualquer mudança aparece aqui para salvar.</span>
            )}
            {combo.sale && (
              <button
                type="button"
                onClick={() => (confirmRemove ? (setConfirmRemove(false), setOpen(false), onRemove()) : setConfirmRemove(true))}
                className={`ml-auto flex min-h-9 cursor-pointer items-center gap-1 rounded-lg px-2 text-[11px] transition-colors ${confirmRemove ? "bg-invalid-color/15 text-invalid-color" : "text-primary-gold/60 hover:text-invalid-color"}`}
              >
                <LuTrash2 size={12} /> {confirmRemove ? "Confirmar: voltar a não configurado" : "Voltar a não configurado"}
              </button>
            )}
          </div>
        )}
      </form>
    </li>
  );
}
