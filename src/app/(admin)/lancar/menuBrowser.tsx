"use client";

/**
 * O cardápio para tocar: categorias (faixa que rola de lado) e os itens da
 * categoria. Tocar num item põe na comanda. A busca acha por nome (sem
 * acento) ou pelo código; no computador, código + Enter lança direto.
 * "3*101" (ou "3x chopp") lança 3 de uma vez. "Mais pedidos" (primeira aba):
 * o que mais sai neste computador.
 */
import { forwardRef, useMemo, useState } from "react";
import { LuPackage, LuSearch, LuStar, LuX } from "react-icons/lu";
import { EXTRA_PREFIX, matchesSearch, unavailableWord, type LaunchCombo, type LaunchGroup, type LaunchItem, type LaunchMenu } from "@/pedidos/orders";
import { parseHalfTerm } from "@/pedidos/halfPizza";
import { parseQtyTerm } from "@/pedidos/quick";
import { formatBRL } from "@/rental/money";

const COMBOS = "__combos";
const FAVORITES = "__mais";

type Props = {
  menu: LaunchMenu;
  /** Quantas de cada código já estão na comanda (bolinha no item). */
  counts: Map<number, number>;
  onAddItem: (entry: LaunchItem) => void;
  onAddCombo: (entry: LaunchCombo) => void;
  /** Enter na busca: lança pelo código ou o único resultado (`qty` de "3*101"). Devolve a mensagem de erro, se houver. */
  onSubmitSearch: (term: string, single: LaunchItem | LaunchCombo | null, qty: number) => string | null;
  /** Pizza meio a meio pela busca ("43/47"): o nome que vai entrar ou o motivo de não dar. */
  halfPreview?: (a: number, b: number) => { ok: true; name: string } | { ok: false; error: string };
  /** Enter com "43/47": lança a meio a meio. Devolve a mensagem de erro, se houver. */
  onSubmitHalf?: (a: number, b: number, qty: number) => string | null;
  /** Os mais pedidos neste computador (primeira aba, se houver). */
  favorites?: (LaunchItem | LaunchCombo)[];
  /** Esc com a busca vazia. */
  onEscape: () => void;
  disabled?: boolean;
  /** Botões no fim da faixa de categorias (item avulso, observação). */
  actions?: React.ReactNode;
};

function Count({ n }: { n: number | undefined }) {
  if (!n) return null;
  return (
    <span className="flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full bg-primary-gold px-1.5 text-xs font-bold text-primary-black tabular-nums" aria-label={`${n} na comanda`}>
      {n}
    </span>
  );
}

function ItemRow({ group, counts, onAdd, disabled }: { group: LaunchGroup; counts: Map<number, number>; onAdd: (e: LaunchItem) => void; disabled?: boolean }) {
  const single = group.options.length === 1 ? group.options[0] : null;
  const extrasHint = (o: LaunchItem) => (o.sides.length ? (o.refId.startsWith(EXTRA_PREFIX) ? "escolher qual" : "escolher acompanhamento") : o.addons.length ? "tem extras" : "");

  if (single) {
    return (
      <li>
        <button
          type="button"
          disabled={disabled || single.soldOut}
          aria-label={single.soldOut ? `${group.name}: ${unavailableWord(single)}` : undefined}
          onClick={() => onAdd(single)}
          className="flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-xl border border-primary-gold/12 bg-secondary-black/50 px-3.5 py-2.5 text-left transition-colors active:scale-[0.99] active:bg-primary-gold/10 hover:border-primary-gold/35 disabled:cursor-default disabled:opacity-40"
        >
          <span className="flex min-w-0 flex-1 flex-col leading-tight">
            <span className="text-[15px] font-medium text-primary-gold/95">{group.name}</span>
            <span className="mt-0.5 flex flex-wrap gap-x-2 text-[11px] text-primary-gold/40">
              <span className="font-mono">{single.code}</span>
              {group.subtype && <span>{group.subtype}</span>}
              {single.soldOut ? <span className="font-semibold text-orange-300">{single.offMenu ? "Indisponível" : "em falta"}</span> : extrasHint(single) && <span className="text-sky-300/70">{extrasHint(single)}</span>}
            </span>
          </span>
          <Count n={counts.get(single.code)} />
          <span className="shrink-0 text-[15px] font-semibold text-primary-gold tabular-nums">{formatBRL(single.priceCents)}</span>
        </button>
      </li>
    );
  }

  return (
    <li className="flex flex-col gap-2 rounded-xl border border-primary-gold/12 bg-secondary-black/50 px-3.5 py-2.5">
      <span className="flex flex-col leading-tight">
        <span className="text-[15px] font-medium text-primary-gold/95">{group.name}</span>
        {group.subtype && <span className="mt-0.5 text-[11px] text-primary-gold/40">{group.subtype}</span>}
      </span>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {group.options.map((o) => {
          const label = o.name.startsWith(`${group.name} (`) ? o.name.slice(group.name.length + 2, -1) : o.name;
          return (
            <button
              key={o.code}
              type="button"
              disabled={disabled || o.soldOut}
              aria-label={o.soldOut ? `${o.name}: ${unavailableWord(o)}` : undefined}
              onClick={() => onAdd(o)}
              className="relative flex min-h-12 cursor-pointer flex-col items-start justify-center rounded-lg border border-primary-gold/25 px-2.5 py-1.5 text-left transition-colors active:scale-[0.98] active:bg-primary-gold/10 hover:border-primary-gold/60 disabled:cursor-default disabled:opacity-40"
            >
              <span className="text-sm font-medium leading-tight text-primary-gold/90">{label}</span>
              <span className="text-xs text-primary-gold/60 tabular-nums">
                <span className="font-mono text-primary-gold/35">{o.code}</span> · {o.soldOut ? <span className="font-semibold text-orange-300">{o.offMenu ? "Indisponível" : "em falta"}</span> : formatBRL(o.priceCents)}
              </span>
              {!!counts.get(o.code) && (
                <span className="absolute -right-1.5 -top-1.5">
                  <Count n={counts.get(o.code)} />
                </span>
              )}
            </button>
          );
        })}
      </div>
    </li>
  );
}

function ComboRow({ combo, count, onAdd, disabled }: { combo: LaunchCombo; count?: number; onAdd: () => void; disabled?: boolean }) {
  return (
    <li>
      <button
        type="button"
        disabled={disabled || combo.soldOut}
        aria-label={combo.soldOut ? `${combo.name}: em falta` : undefined}
        onClick={onAdd}
        className="flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-xl border border-primary-gold/12 bg-secondary-black/50 px-3.5 py-2.5 text-left transition-colors active:scale-[0.99] active:bg-primary-gold/10 hover:border-primary-gold/35 disabled:cursor-default disabled:opacity-40"
      >
        <LuPackage size={18} className="shrink-0 text-primary-gold/45" />
        <span className="flex min-w-0 flex-1 flex-col leading-tight">
          <span className="text-[15px] font-medium text-primary-gold/95">{combo.name}</span>
          <span className="mt-0.5 text-[11px] text-primary-gold/40">
            <span className="font-mono">{combo.code}</span> · {combo.soldOut ? <span className="font-semibold text-orange-300">em falta</span> : combo.slots.map((s) => (s.qty > 1 ? `${s.qty}x ${s.label}` : s.label)).join(" + ")}
          </span>
        </span>
        <Count n={count} />
        <span className="shrink-0 text-[15px] font-semibold text-primary-gold tabular-nums">{formatBRL(combo.priceCents)}</span>
      </button>
    </li>
  );
}

const MenuBrowser = forwardRef<HTMLInputElement, Props>(function MenuBrowser({ menu, counts, onAddItem, onAddCombo, onSubmitSearch, halfPreview, onSubmitHalf, onEscape, disabled, actions, favorites = [] }, searchRef) {
  const hasFavorites = favorites.length > 0;
  const tabs = useMemo(() => [...(hasFavorites ? [FAVORITES] : []), ...menu.categories.map((c) => c.name), ...(menu.combos.length ? [COMBOS] : [])], [menu, hasFavorites]);
  const [chosen, setChosen] = useState<string | null>(null);
  const [rawTerm, setTerm] = useState("");
  const [error, setError] = useState("");
  const active = chosen && tabs.includes(chosen) ? chosen : tabs[0];
  // "3*101": quantidade + o que buscar
  const { qty, term } = parseQtyTerm(rawTerm);
  const searching = term.length > 0 && rawTerm.trim().length > 0;
  // "43/47": pizza meio a meio
  const pair = onSubmitHalf ? parseHalfTerm(term) : null;
  const half = pair && halfPreview ? halfPreview(pair[0], pair[1]) : null;

  // Busca: grupos de todas as categorias com alguma variação que bate
  const found = useMemo(() => {
    if (!searching) return null;
    const groups = menu.categories.flatMap((c) =>
      c.groups.filter((g) => g.options.some((o) => matchesSearch(`${g.name} ${o.name}`, o.code, term))).map((g) => ({ ...g, options: g.options.filter((o) => matchesSearch(`${g.name} ${o.name}`, o.code, term)) })),
    );
    const combos = menu.combos.filter((c) => matchesSearch(c.name, c.code, term));
    return { groups, combos };
  }, [menu, term, searching]);

  const category = menu.categories.find((c) => c.name === active);

  return (
    <div className="flex flex-col gap-3">
      {/* Busca + categorias, presas no alto ao rolar */}
      <div className="sticky top-0 z-20 -mx-3 flex flex-col gap-2 bg-primary-black/95 px-3 pb-2 pt-1 backdrop-blur sm:-mx-0 sm:px-0">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const t = term.trim();
            if (!t) return;
            if (pair && onSubmitHalf) {
              const msg = onSubmitHalf(pair[0], pair[1], qty);
              if (msg) setError(msg);
              else {
                setTerm("");
                setError("");
              }
              return;
            }
            const list = found ? [...found.groups.flatMap((g) => g.options), ...found.combos] : [];
            const exact = /^\d+$/.test(t) ? list.find((o) => String(o.code) === t) : undefined;
            const msg = onSubmitSearch(t, exact ?? (list.length === 1 ? list[0] : null), qty);
            if (msg) setError(msg);
            else {
              setTerm("");
              setError("");
            }
          }}
          className="flex flex-col gap-1"
        >
          <label className="flex h-12 items-center gap-2 rounded-xl border border-primary-gold/25 bg-secondary-black/70 px-3 focus-within:border-primary-gold">
            <LuSearch size={17} className="shrink-0 text-primary-gold/45" />
            <input
              ref={searchRef}
              id="lancar-busca"
              value={rawTerm}
              onChange={(e) => {
                setTerm(e.target.value);
                setError("");
              }}
              onKeyDown={(e) => {
                if (e.key !== "Escape") return;
                e.preventDefault();
                if (rawTerm) {
                  setTerm("");
                  setError("");
                } else onEscape();
              }}
              disabled={disabled}
              autoComplete="off"
              enterKeyHint="search"
              placeholder="Buscar item ou código"
              aria-label="Buscar item ou código"
              className="min-w-0 flex-1 bg-transparent text-base text-primary-gold outline-none placeholder:text-primary-gold/30"
            />
            {qty > 1 && searching && <span className="shrink-0 rounded-md bg-primary-gold/15 px-1.5 py-0.5 text-xs font-bold text-primary-gold tabular-nums">{qty}×</span>}
            {rawTerm && (
              <button
                type="button"
                onClick={() => {
                  setTerm("");
                  setError("");
                }}
                aria-label="Limpar a busca"
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-primary-gold/45 hover:text-primary-gold"
              >
                <LuX size={16} />
              </button>
            )}
          </label>
          {error ? (
            <span className="text-xs text-orange-300">{error}</span>
          ) : (
            half && (
              <span className={`text-xs ${half.ok ? "text-primary-gold/70" : "text-orange-300"}`} aria-live="polite">
                {half.ok ? (
                  <>
                    Enter lança <strong className="font-semibold text-primary-gold">{half.name}</strong>
                  </>
                ) : (
                  half.error
                )}
              </span>
            )
          )}
        </form>

        {!searching && (tabs.length > 1 || actions) && (
          <div className="flex flex-col gap-1.5 sm:flex-row sm:flex-wrap">
            {tabs.length > 1 && (
              <div role="tablist" aria-label="Categorias" className="-mx-3 flex gap-1.5 overflow-x-auto px-3 pb-0.5 [scrollbar-width:none] sm:contents">
                {tabs.map((t) => (
                  <button
                    key={t}
                    type="button"
                    role="tab"
                    aria-selected={t === active}
                    onClick={() => setChosen(t)}
                    className={`h-10 shrink-0 cursor-pointer rounded-full border px-4 text-sm font-medium whitespace-nowrap transition-colors ${
                      t === active ? "border-primary-gold bg-primary-gold text-primary-black" : "border-primary-gold/20 text-primary-gold/70 hover:border-primary-gold/50"
                    }`}
                  >
                    {t === COMBOS ? (
                      "Combos"
                    ) : t === FAVORITES ? (
                      <span className="flex items-center gap-1.5">
                        <LuStar size={13} /> Mais pedidos
                      </span>
                    ) : (
                      t
                    )}
                  </button>
                ))}
              </div>
            )}
            {actions && <div className="flex gap-1.5 sm:contents">{actions}</div>}
          </div>
        )}
      </div>

      {pair ? null : found ? (
        found.groups.length + found.combos.length === 0 ? (
          <p className="rounded-xl border border-dashed border-primary-gold/20 px-4 py-6 text-center text-sm text-primary-gold/50">Nada encontrado para “{term.trim()}”.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {found.groups.map((g) => (
              <ItemRow key={g.itemId} group={g} counts={counts} onAdd={onAddItem} disabled={disabled} />
            ))}
            {found.combos.map((c) => (
              <ComboRow key={c.code} combo={c} count={counts.get(c.code)} onAdd={() => onAddCombo(c)} disabled={disabled} />
            ))}
          </ul>
        )
      ) : active === FAVORITES ? (
        <ul className="flex flex-col gap-2">
          {favorites.map((f) =>
            f.kind === "combo" ? (
              <ComboRow key={f.code} combo={f} count={counts.get(f.code)} onAdd={() => onAddCombo(f)} disabled={disabled} />
            ) : (
              <ItemRow key={f.code} group={{ itemId: f.refId, name: f.name, subtype: "", options: [f] }} counts={counts} onAdd={onAddItem} disabled={disabled} />
            ),
          )}
        </ul>
      ) : active === COMBOS ? (
        <ul className="flex flex-col gap-2">
          {menu.combos.map((c) => (
            <ComboRow key={c.code} combo={c} count={counts.get(c.code)} onAdd={() => onAddCombo(c)} disabled={disabled} />
          ))}
        </ul>
      ) : (
        <ul className="flex flex-col gap-2">
          {category?.groups.map((g) => (
            <ItemRow key={g.itemId} group={g} counts={counts} onAdd={onAddItem} disabled={disabled} />
          ))}
        </ul>
      )}
    </div>
  );
});

export default MenuBrowser;
