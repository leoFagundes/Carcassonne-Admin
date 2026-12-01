"use client";

import { useId, useMemo, useRef, useState } from "react";
import { LuMapPin, LuSearch, LuX } from "react-icons/lu";
import { searchGames, type CatalogGame, type GameLocation } from "@/floorplan/shelves";

/** Busca "Onde está o jogo?": escolher um jogo abre o armário dele no mapa. */
export default function GameFinder({
  catalog,
  located,
  onPick,
}: {
  catalog: CatalogGame[];
  located: ReadonlyMap<string, GameLocation[]>;
  onPick: (gameId: string) => void;
}) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  // Primeiro os que têm lugar no mapa
  const results = useMemo(() => {
    if (!q.trim()) return [];
    const found = searchGames(catalog, q, 60);
    return [...found.filter((g) => located.has(g.id)), ...found.filter((g) => !located.has(g.id))].slice(0, 8);
  }, [catalog, located, q]);

  const pick = (g: CatalogGame) => {
    onPick(g.id);
    setQ("");
    setOpen(false);
    inputRef.current?.blur();
  };

  const showList = open && q.trim().length > 0;

  return (
    <div className="relative w-full min-w-0 sm:max-w-sm">
      <label className="flex h-10 items-center gap-2 rounded-xl border border-primary-gold/20 bg-secondary-black/80 px-3 transition-colors focus-within:border-primary-gold/60">
        <LuSearch size={16} className="shrink-0 text-primary-gold/55" />
        <input
          ref={inputRef}
          type="text"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-activedescendant={showList && results[active] ? `${listId}-${active}` : undefined}
          aria-label="Onde está o jogo?"
          placeholder="Onde está o jogo?"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setActive(0);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(a + 1, results.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, 0));
            } else if (e.key === "Enter" && results[active]) {
              e.preventDefault();
              pick(results[active]);
            } else if (e.key === "Escape") {
              setOpen(false);
            }
          }}
          className="min-w-0 flex-1 bg-transparent text-sm text-primary-gold outline-none placeholder:text-primary-gold/40"
        />
        {q && (
          <button type="button" onClick={() => setQ("")} aria-label="Limpar a busca" className="text-primary-gold/50 transition-colors hover:text-primary-gold">
            <LuX size={15} />
          </button>
        )}
      </label>

      {showList && (
        <ul
          id={listId}
          role="listbox"
          className="absolute inset-x-0 top-full z-40 mt-1.5 max-h-[min(60vh,360px)] overflow-y-auto rounded-xl border border-primary-gold/25 bg-primary-black/95 p-1 shadow-card backdrop-blur"
        >
          {results.length === 0 && <li className="px-3 py-2.5 text-xs text-primary-gold/55">Nenhum jogo com esse nome no acervo.</li>}
          {results.map((g, i) => {
            const places = located.get(g.id) ?? [];
            return (
              <li
                key={g.id}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(g)}
                onMouseEnter={() => setActive(i)}
                className={`flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 ${i === active ? "bg-primary-gold/10" : ""}`}
              >
                {g.image ? (
                  <img src={g.image} alt="" className="h-9 w-7 shrink-0 rounded-[3px] object-cover" loading="lazy" />
                ) : (
                  <span className="h-9 w-7 shrink-0 rounded-[3px] bg-[#3a2a1e]" />
                )}
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-semibold text-primary-gold">{g.name}</span>
                  <span className={`flex items-center gap-1 truncate text-[11px] ${places.length ? "text-primary-gold/60" : "text-primary-gold/35"}`}>
                    {places.length ? (
                      <>
                        <LuMapPin size={10} className="shrink-0" />
                        {places[0].shelfName} · {places[0].slotName}
                        {places.length > 1 && ` (+${places.length - 1})`}
                      </>
                    ) : (
                      "sem lugar marcado no mapa"
                    )}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
