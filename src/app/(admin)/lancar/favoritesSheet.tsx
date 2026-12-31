"use client";

/**
 * Meus favoritos (estrela no canto do Lançar): a conta logada marca os itens
 * que mais lança. Cada toque já salva; os marcados aparecem primeiro no
 * cardápio, na categoria Favoritos. Duas abas: o cardápio inteiro e só os
 * marcados. Marcar nunca tira a linha do lugar (dá para marcar vários seguidos),
 * e a busca fica presa no alto. Busca por nome (sem acento) ou código.
 * No alto, a chave das comandas recentes (também por conta; começa desligada).
 */
import { useMemo, useRef, useState } from "react";
import { LuHistory, LuPackage, LuSearch, LuStar, LuX } from "react-icons/lu";
import { favoriteEntries, favoriteKey, MAX_FAVORITES } from "@/pedidos/favorites";
import { matchesSearch, type LaunchCombo, type LaunchItem, type LaunchMenu } from "@/pedidos/orders";
import { formatBRL } from "@/rental/money";
import BottomSheet from "./bottomSheet";

type Props = {
  menu: LaunchMenu;
  keys: string[];
  onToggle: (key: string) => void;
  /** Comandas recentes na tela inicial do Lançar, nesta conta. */
  recents: boolean;
  onRecents: (on: boolean) => void;
  onClose: () => void;
};

function Row({ entry, on, full, onToggle }: { entry: LaunchItem | LaunchCombo; on: boolean; full: boolean; onToggle: () => void }) {
  const blocked = !on && full;
  return (
    <li>
      <button
        type="button"
        aria-pressed={on}
        disabled={blocked}
        onClick={onToggle}
        className={`flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 text-left transition-colors active:scale-[0.99] disabled:cursor-default disabled:opacity-40 ${
          on ? "border-primary-gold/55 bg-primary-gold/10" : "border-primary-gold/12 bg-secondary-black/50 hover:border-primary-gold/35"
        }`}
      >
        <LuStar size={20} aria-hidden className={`shrink-0 ${on ? "fill-primary-gold text-primary-gold" : "text-primary-gold/80"}`} />
        {entry.kind === "combo" && <LuPackage size={15} aria-hidden className="shrink-0 text-primary-gold/80" />}
        <span className="flex min-w-0 flex-1 flex-col leading-tight">
          <span className="text-[15px] font-medium text-primary-gold/95">{entry.name}</span>
          <span className="font-mono text-[13px] text-primary-gold/80">{entry.code}</span>
        </span>
        <span className="shrink-0 text-sm tabular-nums text-primary-gold/80">{formatBRL(entry.priceCents)}</span>
      </button>
    </li>
  );
}

export default function FavoritesSheet({ menu, keys, onToggle, recents, onRecents, onClose }: Props) {
  const [term, setTerm] = useState("");
  const [tab, setTab] = useState<"cardapio" | "marcados">("cardapio");
  const top = useRef<HTMLDivElement>(null);
  const recentsBox = useRef<HTMLButtonElement>(null);
  // Aba Marcados: quem saiu agora continua na lista, sem a estrela, até trocar de aba (toque errado volta com outro toque)
  const [shownKeys, setShownKeys] = useState<string[]>([]);
  const chosen = useMemo(() => new Set(keys), [keys]);
  const full = keys.length >= MAX_FAVORITES;
  const mine = useMemo(() => favoriteEntries(menu, [...new Set([...shownKeys, ...keys])]), [menu, keys, shownKeys]);
  const t = term.trim();

  // Todo o cardápio, por categoria (cada tamanho é uma linha), filtrado pela busca
  const sections = useMemo(() => {
    const out = menu.categories
      .map((c) => ({
        name: c.name,
        entries: c.groups.flatMap((g) => g.options.filter((o) => !t || matchesSearch(`${g.name} ${o.name}`, o.code, t))) as (LaunchItem | LaunchCombo)[],
      }))
      .filter((s) => s.entries.length > 0);
    const combos = menu.combos.filter((c) => !t || matchesSearch(c.name, c.code, t));
    if (combos.length) out.push({ name: "Combos", entries: combos });
    return out;
  }, [menu, t]);
  const mineList = ([...mine.groups.map((g) => g.options[0]), ...mine.combos] as (LaunchItem | LaunchCombo)[]).filter((e) => !t || matchesSearch(e.name, e.code, t));
  const go = (next: "cardapio" | "marcados") => {
    if (next === tab) return;
    setShownKeys(next === "marcados" ? keys : []);
    setTab(next);
    // A lista nova começa do começo dela, com a busca no alto
    requestAnimationFrame(() => {
      const box = top.current?.closest<HTMLElement>(".overflow-y-auto");
      if (box && recentsBox.current) box.scrollTop = Math.min(box.scrollTop, recentsBox.current.offsetHeight + 16);
    });
  };

  return (
    <BottomSheet
      tall
      title={
        <span className="flex items-center gap-2">
          <LuStar size={18} className="fill-primary-gold text-primary-gold" aria-hidden /> Meus favoritos
        </span>
      }
      subtitle={`Aparecem primeiro no cardápio do Lançar, só nesta conta · ${keys.length} de ${MAX_FAVORITES}`}
      autoFocus="#favoritos-busca"
      onClose={onClose}
      footer={
        <div className="flex flex-col gap-2">
          {full && (
            <p role="status" className="text-center text-[13px] text-orange-200">
              Limite de {MAX_FAVORITES} favoritos. Tire um para marcar outro.
            </p>
          )}
          <button type="button" onClick={onClose} className="h-12 w-full cursor-pointer rounded-xl bg-primary-gold text-base font-bold text-primary-black hover:brightness-105">
            Pronto
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <button
          ref={recentsBox}
          type="button"
          role="switch"
          aria-checked={recents}
          onClick={() => onRecents(!recents)}
          className="flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-xl border border-primary-gold/20 bg-secondary-black/50 px-3.5 py-2.5 text-left transition-colors hover:border-primary-gold/45"
        >
          <LuHistory size={20} aria-hidden className="shrink-0 text-primary-gold/80" />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5 leading-snug">
            <span className="text-[15px] font-medium text-primary-gold">Comandas recentes</span>
            <span className="text-[13px] text-primary-gold/85">Na tela inicial, as últimas comandas em que esta conta lançou neste aparelho.</span>
          </span>
          <span
            aria-hidden
            className={`flex h-7 w-12 shrink-0 items-center rounded-full border p-0.5 transition-colors ${recents ? "justify-end border-primary-gold bg-primary-gold" : "justify-start border-primary-gold/35 bg-primary-black/60"}`}
          >
            <span className={`h-5 w-5 rounded-full ${recents ? "bg-primary-black" : "bg-primary-gold/60"}`} />
          </span>
        </button>
        {/* Presa no alto enquanto a lista rola */}
        <div ref={top} className="sticky -top-3 z-10 -mx-4 flex flex-col gap-2 bg-[var(--modal-bg,#17130f)] px-4 py-3 shadow-[0_8px_12px_-10px_rgba(0,0,0,0.8)]">
          <label className="flex h-12 items-center gap-2 rounded-xl border border-primary-gold/30 bg-secondary-black/90 px-3 focus-within:border-primary-gold">
            <LuSearch size={17} className="shrink-0 text-primary-gold/80" aria-hidden />
            <input
              id="favoritos-busca"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              autoComplete="off"
              enterKeyHint="search"
              placeholder="Buscar item ou código"
              aria-label="Buscar item ou código"
              className="min-w-0 flex-1 bg-transparent text-base text-primary-gold outline-none placeholder:text-primary-gold/55"
            />
            {term && (
              <button
                type="button"
                onClick={() => setTerm("")}
                aria-label="Limpar a busca"
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-primary-gold/80 hover:text-primary-gold"
              >
                <LuX size={16} />
              </button>
            )}
          </label>
          <div role="radiogroup" aria-label="O que mostrar" className="grid grid-cols-2 gap-1 rounded-xl border border-primary-gold/20 p-1">
            {(["cardapio", "marcados"] as const).map((id) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={tab === id}
                tabIndex={tab === id ? 0 : -1}
                onClick={() => go(id)}
                onKeyDown={(e) => {
                  if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
                  e.preventDefault();
                  go(id === "cardapio" ? "marcados" : "cardapio");
                  ((e.currentTarget.nextElementSibling ?? e.currentTarget.previousElementSibling) as HTMLElement | null)?.focus();
                }}
                className={`h-10 cursor-pointer rounded-lg text-sm font-semibold transition-colors ${tab === id ? "bg-primary-gold/20 text-primary-gold" : "text-primary-gold/75 hover:text-primary-gold"}`}
              >
                {id === "cardapio" ? "Cardápio" : `Marcados (${keys.length})`}
              </button>
            ))}
          </div>
        </div>

        {tab === "marcados" && (
          <section aria-label="Marcados" className="flex flex-col gap-2">
            {mineList.length ? (
              <ul className="flex flex-col gap-2">
                {mineList.map((e) => (
                  <Row key={favoriteKey(e)} entry={e} on={chosen.has(favoriteKey(e))} full={full} onToggle={() => onToggle(favoriteKey(e))} />
                ))}
              </ul>
            ) : (
              <p className="rounded-xl border border-dashed border-primary-gold/20 px-4 py-4 text-center text-sm text-primary-gold/80">
                {t ? <>Nenhum marcado com “{t}”.</> : "Nenhum ainda. Toque na estrela dos itens, em Cardápio."}
              </p>
            )}
          </section>
        )}

        {tab === "cardapio" &&
          sections.map((s) => (
            <section key={s.name} className="flex flex-col gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-primary-gold/80">{s.name}</h3>
              <ul className="flex flex-col gap-2">
                {s.entries.map((e) => (
                  <Row key={favoriteKey(e)} entry={e} on={chosen.has(favoriteKey(e))} full={full} onToggle={() => onToggle(favoriteKey(e))} />
                ))}
              </ul>
            </section>
          ))}
        {tab === "cardapio" && t && sections.length === 0 && (
          <p className="rounded-xl border border-dashed border-primary-gold/20 px-4 py-6 text-center text-sm text-primary-gold/80">Nada encontrado para “{t}”.</p>
        )}
      </div>
    </BottomSheet>
  );
}
