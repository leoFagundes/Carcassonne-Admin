"use client";

/**
 * Escolher itens do cardápio de vendas: filtro de categoria + busca por nome
 * ou código, com a lista aberta embaixo. Marca e desmarca vários sem fechar.
 * Teclado: ↑/↓ andam, Enter marca/desmarca, Esc fecha.
 */
import { useId, useMemo, useRef, useState } from "react";
import { LuCheck, LuSearch } from "react-icons/lu";
import { filterPickItems, type PickItem } from "@/pedidos/itemPicker";

const MAX_SHOWN = 60;

type Props = {
  items: PickItem[];
  categories: string[];
  selected: number[];
  onToggle: (code: number) => void;
  /** Para o leitor de tela: "Itens do modelo Funcionário". */
  label: string;
  disabled?: boolean;
};

export default function ItemPicker({ items, categories, selected, onToggle, label, disabled }: Props) {
  const id = useId();
  const listId = `${id}-lista`;
  const [term, setTerm] = useState("");
  const [category, setCategory] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const shown = useMemo(() => filterPickItems(items, term, category, MAX_SHOWN), [items, term, category]);
  const total = useMemo(() => filterPickItems(items, term, category, Infinity).length, [items, term, category]);
  const at = Math.min(active, Math.max(shown.length - 1, 0));
  const isOn = (code: number) => selected.includes(code);

  const move = (to: number) => {
    const next = (to + shown.length) % shown.length;
    setActive(next);
    listRef.current?.querySelector<HTMLElement>(`[data-i="${next}"]`)?.scrollIntoView({ block: "nearest" });
  };

  return (
    <div
      ref={box}
      className="relative flex flex-col gap-1.5"
      onBlur={(e) => {
        if (!box.current?.contains(e.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={category}
          disabled={disabled}
          aria-label={`${label}: categoria`}
          onChange={(e) => {
            setCategory(e.target.value);
            setActive(0);
            setOpen(true);
          }}
          className="h-10 max-w-44 rounded-lg border border-primary-gold/25 bg-secondary-black/70 px-2 text-sm text-primary-gold outline-none focus:border-primary-gold disabled:opacity-60"
        >
          <option value="">Todas as categorias</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <label className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-lg border border-primary-gold/25 bg-secondary-black/70 px-2.5 focus-within:border-primary-gold">
          <LuSearch size={14} className="shrink-0 text-primary-gold/45" aria-hidden />
          <input
            value={term}
            disabled={disabled}
            role="combobox"
            aria-label={`${label}: buscar item`}
            aria-expanded={open}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={open && shown.length ? `${id}-op-${at}` : undefined}
            autoComplete="off"
            placeholder="Buscar item por nome ou código"
            onFocus={() => setOpen(true)}
            onClick={() => setOpen(true)}
            onChange={(e) => {
              setTerm(e.target.value);
              setActive(0);
              setOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                if (open) e.stopPropagation();
                setOpen(false);
                return;
              }
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                if (!open) return setOpen(true);
                if (shown.length) move(at + (e.key === "ArrowDown" ? 1 : -1));
                return;
              }
              if (e.key === "Enter") {
                e.preventDefault();
                if (!open) return setOpen(true);
                if (shown[at]) onToggle(shown[at].code);
              }
            }}
            className="min-w-0 flex-1 bg-transparent text-sm text-primary-gold outline-none placeholder:text-primary-gold/30"
          />
        </label>
      </div>

      {open && !disabled && (
        <div className="absolute left-0 right-0 top-11 z-20 overflow-hidden rounded-xl border border-primary-gold/25 bg-[#15120d] shadow-2xl shadow-black/60">
          <ul ref={listRef} id={listId} role="listbox" aria-multiselectable="true" aria-label={label} className="max-h-64 overflow-y-auto py-1">
            {shown.map((it, i) => {
              const on = isOn(it.code);
              return (
                <li
                  key={it.code}
                  id={`${id}-op-${i}`}
                  data-i={i}
                  role="option"
                  aria-selected={on}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => onToggle(it.code)}
                  className={`flex cursor-pointer items-center gap-2.5 px-3 py-2 text-sm ${i === at ? "bg-primary-gold/10" : ""}`}
                >
                  <span
                    className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${on ? "border-sky-300 bg-sky-300 text-primary-black" : "border-primary-gold/35"}`}
                    aria-hidden
                  >
                    {on && <LuCheck size={11} strokeWidth={3} />}
                  </span>
                  <span className="w-12 shrink-0 font-mono text-xs text-primary-gold/50 tabular-nums">{it.code}</span>
                  <span className={`min-w-0 flex-1 truncate ${on ? "text-sky-100" : "text-primary-gold/90"}`}>{it.name}</span>
                  {!category && <span className="shrink-0 text-[11px] text-primary-gold/40">{it.category}</span>}
                </li>
              );
            })}
            {!shown.length && <li className="px-3 py-3 text-sm text-primary-gold/50">Nenhum item encontrado.</li>}
          </ul>
          <div className="flex items-center justify-between gap-2 border-t border-primary-gold/10 px-3 py-1.5 text-[11px] text-primary-gold/45">
            <span>
              {total > shown.length ? `Mostrando ${shown.length} de ${total}. Refine a busca.` : `${total} ${total === 1 ? "item" : "itens"}`}
              {selected.length > 0 && ` · ${selected.length} ${selected.length === 1 ? "marcado" : "marcados"}`}
            </span>
            <span className="hidden sm:inline">↑↓ escolhe · Enter marca · Esc fecha</span>
          </div>
        </div>
      )}
    </div>
  );
}
