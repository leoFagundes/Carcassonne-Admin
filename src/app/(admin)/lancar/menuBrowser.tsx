"use client";

/**
 * O cardápio para tocar, em dois passos: primeiro só as categorias (grade
 * grande, fácil no dedo); tocar numa abre os itens dela, com "Categorias"
 * para voltar. Tocar num item põe na comanda. A busca (sempre no alto) acha
 * por nome (sem acento) ou pelo código em todas as categorias; no computador,
 * código + Enter lança direto. "3*101" (ou "3x chopp") lança 3 de uma vez.
 * Pizza que divide tem o botão "½": escolhe a outra metade na hora.
 * Favoritos (da conta, quando o gerente deixa): a primeira categoria da grade.
 * Segurar um item (ou "i" com ele em foco) abre o card com foto e descrição.
 */
import { forwardRef, useEffect, useMemo, useRef, useState } from "react";
import { LuChevronLeft, LuChevronRight, LuPackage, LuSearch, LuStar, LuX } from "react-icons/lu";
import { searchMenu } from "@/pedidos/menuSearch";
import { EXTRA_PREFIX, isCodeTerm, matchesCode, unavailableWord, type LaunchCombo, type LaunchGroup, type LaunchItem, type LaunchMenu } from "@/pedidos/orders";
import { directHalf, parseHalfTerm } from "@/pedidos/halfPizza";
import { parseQtyTerm } from "@/pedidos/quick";
import { formatBRL } from "@/rental/money";
import type { DetailTarget, InfoIndex } from "@/pedidos/itemDetail";
import { useBackToClose } from "@/components/useBackToClose";
import ItemInfoSheet from "./itemInfoSheet";
import { useHold } from "./useHold";

const COMBOS = "__combos";
const FAVS = "__favoritos";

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
  /** "½": lança a pizza e abre a escolha da outra metade. */
  onAddHalf?: (entry: LaunchItem) => void;
  /** Esc com a busca vazia. */
  onEscape: () => void;
  disabled?: boolean;
  /** Botões embaixo das categorias (item avulso, observação). */
  actions?: React.ReactNode;
  /** Favoritos da conta (vazio ou ausente: a categoria não aparece). */
  favorites?: { groups: LaunchGroup[]; combos: LaunchCombo[] };
  /** Descrição e foto dos itens (segurar o item abre o card). Sem isso, segurar não faz nada. */
  info?: InfoIndex;
  /** Vibração ligada nas regras (vibra ao abrir o card). */
  vibrate?: boolean;
};

const HOLD_HINT = "lancar-segurar-dica";
const holdLi = "select-none [-webkit-touch-callout:none]";

function Count({ n }: { n: number | undefined }) {
  if (!n) return null;
  return (
    <span className="flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full bg-primary-gold px-1.5 text-xs font-bold text-primary-black tabular-nums" aria-label={`${n} na comanda`}>
      {n}
    </span>
  );
}

const halfBtn =
  "flex shrink-0 cursor-pointer items-center justify-center rounded-lg border border-sky-300/30 text-sm font-bold text-sky-200/85 transition-colors hover:border-sky-300/60 hover:bg-sky-300/10 active:bg-sky-300/15 disabled:cursor-default disabled:opacity-40";

/** Achado pela descrição: o trecho que bateu, para dar para entender por que o item apareceu. */
const NoteHit = ({ children }: { children: string }) => <span className="mt-1 line-clamp-2 text-[13px] leading-snug text-primary-gold/80 [overflow-wrap:anywhere]">{children}</span>;

type HoldProps = { onInfo?: () => void; vibrate?: boolean };

function ItemRow({ group, note, counts, onAdd, onHalf, disabled, onInfo, vibrate }: { group: LaunchGroup; /** Busca: o trecho da descrição que bateu. */ note?: string; counts: Map<number, number>; onAdd: (e: LaunchItem) => void; onHalf?: (e: LaunchItem) => void; disabled?: boolean } & HoldProps) {
  const hold = useHold(onInfo, vibrate);
  const hint = onInfo ? HOLD_HINT : undefined;
  const single = group.options.length === 1 ? group.options[0] : null;
  // Meio a meio: com um só tamanho que divide, "½" vai direto nele; com dois ou mais, arma e o toque na opção escolhe o tamanho
  const canHalf = !!onHalf && group.options.some((o) => o.half && !o.soldOut);
  const direct = canHalf ? directHalf(group.options) : null;
  const [halfArmed, setHalfArmed] = useState(false);
  const extrasHint = (o: LaunchItem) => (o.sides.length ? (o.refId.startsWith(EXTRA_PREFIX) ? "escolher qual" : "escolher acompanhamento") : o.addons.length ? "tem extras" : "");

  if (single) {
    return (
      <li className={`flex gap-2 ${holdLi}`} {...hold}>
        <button
          type="button"
          disabled={disabled}
          aria-disabled={single.soldOut || undefined}
          aria-describedby={hint}
          aria-label={single.soldOut ? `${group.name}: ${unavailableWord(single)}` : undefined}
          onClick={() => !single.soldOut && onAdd(single)}
          className="flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-xl border border-primary-gold/12 bg-secondary-black/50 px-3.5 py-2.5 text-left transition-colors active:scale-[0.99] active:bg-primary-gold/10 hover:border-primary-gold/35 disabled:cursor-default disabled:opacity-40 aria-disabled:cursor-default aria-disabled:opacity-60"
        >
          <span className="flex min-w-0 flex-1 flex-col leading-tight">
            <span className="text-[15px] font-medium text-primary-gold/95">{group.name}</span>
            <span className="mt-0.5 flex flex-wrap gap-x-2 text-[13px] text-primary-gold/80">
              <span className="font-mono">{single.code}</span>
              {group.subtype && <span>{group.subtype}</span>}
              {single.soldOut ? <span className="font-semibold text-orange-300">{single.offMenu ? "Indisponível" : "em falta"}</span> : extrasHint(single) && <span className="text-sky-200">{extrasHint(single)}</span>}
            </span>
            {note && <NoteHit>{note}</NoteHit>}
          </span>
          <Count n={counts.get(single.code)} />
          <span className="shrink-0 text-[15px] font-semibold text-primary-gold tabular-nums">{formatBRL(single.priceCents)}</span>
        </button>
        {canHalf && single.half && (
          <button type="button" disabled={disabled || single.soldOut} onClick={() => onHalf?.(single)} aria-label={`${group.name} meio a meio`} title="Meio a meio" className={`${halfBtn} w-12`}>
            ½
          </button>
        )}
      </li>
    );
  }

  return (
    <li className={`flex flex-col gap-2 rounded-xl border border-primary-gold/12 bg-secondary-black/50 px-3.5 py-2.5 ${holdLi}`} {...hold}>
      <span className="flex items-start gap-2">
        <span className="flex min-w-0 flex-1 flex-col leading-tight">
          <span className="text-[15px] font-medium text-primary-gold/95">{group.name}</span>
          <span className="mt-0.5 text-[13px] text-primary-gold/80">{halfArmed ? <span className="text-sky-200/80">Meio a meio: toque no tamanho</span> : group.subtype}</span>
          {note && <NoteHit>{note}</NoteHit>}
        </span>
        {canHalf && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => (direct ? onHalf?.(direct) : setHalfArmed((v) => !v))}
            aria-pressed={direct ? undefined : halfArmed}
            aria-label={direct ? `${direct.name} meio a meio` : undefined}
            title={direct ? `Meio a meio (${direct.name})` : "Meio a meio"}
            className={`${halfBtn} h-9 gap-1 px-2.5 ${halfArmed ? "border-sky-300 bg-sky-300/20 text-sky-100" : ""}`}
          >
            ½ <span className="text-[13px] font-semibold">{halfArmed ? "Cancelar" : "Meio a meio"}</span>
          </button>
        )}
      </span>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {group.options.map((o) => {
          const label = o.name.startsWith(`${group.name} (`) ? o.name.slice(group.name.length + 2, -1) : o.name;
          const asHalf = halfArmed && !!o.half;
          return (
            <button
              key={o.code}
              type="button"
              disabled={disabled || (halfArmed && !o.half)}
              aria-disabled={o.soldOut || undefined}
              aria-describedby={hint}
              aria-label={o.soldOut ? `${o.name}: ${unavailableWord(o)}` : asHalf ? `${o.name} meio a meio` : undefined}
              onClick={() => {
                if (o.soldOut) return;
                if (asHalf) {
                  setHalfArmed(false);
                  onHalf?.(o);
                } else onAdd(o);
              }}
              className={`relative flex min-h-12 cursor-pointer flex-col items-start justify-center rounded-lg border px-2.5 py-1.5 text-left transition-colors active:scale-[0.98] disabled:cursor-default disabled:opacity-40 aria-disabled:cursor-default aria-disabled:opacity-60 ${
                asHalf ? "border-sky-300/60 bg-sky-300/10 active:bg-sky-300/20" : "border-primary-gold/25 hover:border-primary-gold/60 active:bg-primary-gold/10"
              }`}
            >
              <span className="text-sm font-medium leading-tight text-primary-gold/90">
                {asHalf && <span className="mr-1 text-sky-200">½</span>}
                {label}
              </span>
              <span className="text-[13px] text-primary-gold/80 tabular-nums">
                <span className="font-mono text-primary-gold/80">{o.code}</span> · {o.soldOut ? <span className="font-semibold text-orange-300">{o.offMenu ? "Indisponível" : "em falta"}</span> : formatBRL(o.priceCents)}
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

function ComboRow({ combo, note, count, onAdd, disabled, onInfo, vibrate }: { combo: LaunchCombo; note?: string; count?: number; onAdd: () => void; disabled?: boolean } & HoldProps) {
  const hold = useHold(onInfo, vibrate);
  return (
    <li className={holdLi} {...hold}>
      <button
        type="button"
        disabled={disabled}
        aria-disabled={combo.soldOut || undefined}
        aria-describedby={onInfo ? HOLD_HINT : undefined}
        aria-label={combo.soldOut ? `${combo.name}: em falta` : undefined}
        onClick={() => !combo.soldOut && onAdd()}
        className="flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-xl border border-primary-gold/12 bg-secondary-black/50 px-3.5 py-2.5 text-left transition-colors active:scale-[0.99] active:bg-primary-gold/10 hover:border-primary-gold/35 disabled:cursor-default disabled:opacity-40 aria-disabled:cursor-default aria-disabled:opacity-60"
      >
        <LuPackage size={18} className="shrink-0 text-primary-gold/80" />
        <span className="flex min-w-0 flex-1 flex-col leading-tight">
          <span className="text-[15px] font-medium text-primary-gold/95">{combo.name}</span>
          <span className="mt-0.5 text-[13px] text-primary-gold/80">
            <span className="font-mono">{combo.code}</span> · {combo.soldOut ? <span className="font-semibold text-orange-300">em falta</span> : combo.slots.map((s) => (s.qty > 1 ? `${s.qty}x ${s.label}` : s.label)).join(" + ")}
          </span>
          {note && <NoteHit>{note}</NoteHit>}
        </span>
        <Count n={count} />
        <span className="shrink-0 text-[15px] font-semibold text-primary-gold tabular-nums">{formatBRL(combo.priceCents)}</span>
      </button>
    </li>
  );
}

const tileClass =
  "relative flex min-h-[4.5rem] cursor-pointer flex-col items-start justify-center gap-0.5 rounded-2xl border border-primary-gold/15 bg-secondary-black/75 px-4 py-3 text-left backdrop-blur-sm transition-colors active:scale-[0.98] active:bg-primary-gold/10 hover:border-primary-gold/45";

const MenuBrowser = forwardRef<HTMLInputElement, Props>(function MenuBrowser({ menu, counts, onAddItem, onAddCombo, onSubmitSearch, halfPreview, onSubmitHalf, onAddHalf, onEscape, disabled, actions, favorites, info, vibrate }, searchRef) {
  const favCount = favorites ? favorites.groups.length + favorites.combos.length : 0;
  const tabs = useMemo(() => [...(favCount ? [FAVS] : []), ...menu.categories.map((c) => c.name), ...(menu.combos.length ? [COMBOS] : [])], [menu, favCount]);
  // Categoria aberta (null = a grade de categorias)
  const [chosen, setChosen] = useState<string | null>(null);
  const [rawTerm, setTerm] = useState("");
  const [error, setError] = useState("");
  // Card de detalhes (segurar o item)
  const [detail, setDetail] = useState<DetailTarget | null>(null);
  const top = useRef<HTMLDivElement>(null);
  const groupInfo = (g: LaunchGroup) => (info ? () => setDetail({ kind: "group", group: g }) : undefined);
  const comboInfo = (c: LaunchCombo) => (info ? () => setDetail({ kind: "combo", combo: c }) : undefined);
  const active = chosen && tabs.includes(chosen) ? chosen : null;
  // "3*101": quantidade + o que buscar
  const { qty, term } = parseQtyTerm(rawTerm);
  const searching = term.length > 0 && rawTerm.trim().length > 0;
  // "43/47": pizza meio a meio
  const pair = onSubmitHalf ? parseHalfTerm(term) : null;
  const half = pair && halfPreview ? halfPreview(pair[0], pair[1]) : null;

  // "Voltar" do celular: limpa a busca; depois, volta para as categorias
  useBackToClose(!!active, () => setChosen(null), { esc: false });
  useBackToClose(
    rawTerm.length > 0,
    () => {
      setTerm("");
      setError("");
    },
    { esc: false },
  );

  // Abrir/fechar categoria: volta ao começo da lista (a busca fica à vista)
  useEffect(() => {
    const el = top.current;
    // A folga (scroll-mt) é a altura da barra presa no alto no celular
    if (el && el.getBoundingClientRect().top < parseFloat(getComputedStyle(el).scrollMarginTop)) el.scrollIntoView({ block: "start" });
  }, [active]);

  // Busca em todas as categorias: nome, código e, embaixo, quem só bate pela descrição ou observação
  const found = useMemo(() => (searching ? searchMenu(menu, term, info) : null), [menu, term, searching, info]);

  // Quantos de cada categoria já estão na comanda (bolinha na grade)
  const inCategory = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of menu.categories) m.set(c.name, c.groups.reduce((n, g) => n + g.options.reduce((k, o) => k + (counts.get(o.code) ?? 0), 0), 0));
    m.set(COMBOS, menu.combos.reduce((n, c) => n + (counts.get(c.code) ?? 0), 0));
    if (favorites) m.set(FAVS, favorites.groups.reduce((n, g) => n + (counts.get(g.options[0].code) ?? 0), 0) + favorites.combos.reduce((n, c) => n + (counts.get(c.code) ?? 0), 0));
    return m;
  }, [menu, counts, favorites]);

  const category = menu.categories.find((c) => c.name === active);
  const label = (t: string) => (t === COMBOS ? "Combos" : t === FAVS ? "Favoritos" : t);
  const size = (t: string) => (t === COMBOS ? menu.combos.length : t === FAVS ? favCount : (menu.categories.find((c) => c.name === t)?.groups.length ?? 0));

  return (
    <div ref={top} className="flex scroll-mt-2 flex-col gap-3 max-md:scroll-mt-[60px]">
      {/* Busca (e a categoria aberta), presas no alto ao rolar. Sem faixa de fundo: o cenário do tema aparece; só os controles têm fundo próprio */}
      <div className="pointer-events-none sticky top-0 z-20 flex flex-col gap-2 pb-2 pt-1 max-md:top-[60px] [&>*]:pointer-events-auto">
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
            const byCode = isCodeTerm(t);
            const named = found ? [...found.groups.flatMap((g) => g.options), ...found.combos] : [];
            // Número no Enter é sempre código: o "310 ml" do nome aparece na lista, mas só entra tocando
            const list = byCode ? named.filter((o) => matchesCode(o.code, t)) : named;
            // Achado só pela descrição: também não lança (quem busca assim está escolhendo, não pedindo)
            if (!list.length && (named.length || (found && found.groupsByText.length + found.combosByText.length > 0))) return setError(byCode ? `Nenhum código ${t}: toque no item (ou digite o código dele).` : "Encontrado pela descrição: toque no item (ou digite o código).");
            const exact = byCode ? list.find((o) => String(o.code) === t) : undefined;
            const msg = onSubmitSearch(t, exact ?? (list.length === 1 ? list[0] : null), qty);
            if (msg) setError(msg);
            else {
              setTerm("");
              setError("");
            }
          }}
          className="flex flex-col gap-1"
        >
          <label className="flex h-12 items-center gap-2 rounded-xl border border-primary-gold/30 bg-secondary-black/90 px-3 shadow-[0_4px_14px_rgba(0,0,0,0.35)] backdrop-blur-md focus-within:border-primary-gold">
            <LuSearch size={17} className="shrink-0 text-primary-gold/80" />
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
                } else if (active) setChosen(null);
                else onEscape();
              }}
              disabled={disabled}
              autoComplete="off"
              enterKeyHint="search"
              placeholder={info ? "Item, código ou descrição" : "Buscar item ou código"}
              aria-label={info ? "Buscar item por nome, código ou descrição" : "Buscar item ou código"}
              className="min-w-0 flex-1 bg-transparent text-base text-primary-gold outline-none placeholder:text-primary-gold/55"
            />
            {qty > 1 && searching && <span className="shrink-0 rounded-md bg-primary-gold/15 px-1.5 py-0.5 text-[13px] font-bold text-primary-gold tabular-nums">{qty}×</span>}
            {rawTerm && (
              <button
                type="button"
                onClick={() => {
                  setTerm("");
                  setError("");
                }}
                aria-label="Limpar a busca"
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-primary-gold/80 hover:text-primary-gold"
              >
                <LuX size={16} />
              </button>
            )}
          </label>
          {error ? (
            <span className="self-start rounded-md bg-secondary-black/90 px-2 py-0.5 text-[13px] text-orange-300 backdrop-blur-md">{error}</span>
          ) : (
            half && (
              <span className={`self-start rounded-md bg-secondary-black/90 px-2 py-0.5 text-[13px] backdrop-blur-md ${half.ok ? "text-primary-gold/80" : "text-orange-300"}`} aria-live="polite">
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

        {!searching && active && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setChosen(null)}
              className="flex h-10 shrink-0 cursor-pointer items-center gap-1 rounded-xl border border-primary-gold/30 bg-secondary-black/90 pl-2 pr-3 text-sm font-semibold text-primary-gold/85 shadow-[0_4px_14px_rgba(0,0,0,0.35)] backdrop-blur-md transition-colors hover:border-primary-gold/60 hover:text-primary-gold active:bg-primary-gold/15"
            >
              <LuChevronLeft size={18} /> Categorias
            </button>
            <h2 className="ml-auto min-w-0 truncate rounded-xl bg-secondary-black/90 px-3 py-2 text-base font-semibold text-primary-gold shadow-[0_4px_14px_rgba(0,0,0,0.35)] backdrop-blur-md">{label(active)}</h2>
          </div>
        )}
      </div>

      {pair ? null : found ? (
        found.groups.length + found.combos.length + found.groupsByText.length + found.combosByText.length === 0 ? (
          <p className="rounded-xl border border-dashed border-primary-gold/20 px-4 py-6 text-center text-sm text-primary-gold/80">Nada encontrado para “{term.trim()}”.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {found.groups.map((g) => (
              <ItemRow key={g.itemId} group={g} counts={counts} onAdd={onAddItem} onHalf={onAddHalf} disabled={disabled} onInfo={groupInfo(g)} vibrate={vibrate} />
            ))}
            {found.combos.map((c) => (
              <ComboRow key={c.code} combo={c} count={counts.get(c.code)} onAdd={() => onAddCombo(c)} disabled={disabled} onInfo={comboInfo(c)} vibrate={vibrate} />
            ))}
            {found.groupsByText.map(({ group: g, text }) => (
              <ItemRow key={g.itemId} group={g} note={text} counts={counts} onAdd={onAddItem} onHalf={onAddHalf} disabled={disabled} onInfo={groupInfo(g)} vibrate={vibrate} />
            ))}
            {found.combosByText.map(({ combo: c, text }) => (
              <ComboRow key={c.code} combo={c} note={text} count={counts.get(c.code)} onAdd={() => onAddCombo(c)} disabled={disabled} onInfo={comboInfo(c)} vibrate={vibrate} />
            ))}
          </ul>
        )
      ) : active === FAVS && favorites ? (
        <ul className="flex flex-col gap-2">
          {favorites.groups.map((g) => (
            <ItemRow key={g.itemId} group={g} counts={counts} onAdd={onAddItem} onHalf={onAddHalf} disabled={disabled} onInfo={groupInfo(g)} vibrate={vibrate} />
          ))}
          {favorites.combos.map((c) => (
            <ComboRow key={c.code} combo={c} count={counts.get(c.code)} onAdd={() => onAddCombo(c)} disabled={disabled} onInfo={comboInfo(c)} vibrate={vibrate} />
          ))}
        </ul>
      ) : active === COMBOS ? (
        <ul className="flex flex-col gap-2">
          {menu.combos.map((c) => (
            <ComboRow key={c.code} combo={c} count={counts.get(c.code)} onAdd={() => onAddCombo(c)} disabled={disabled} onInfo={comboInfo(c)} vibrate={vibrate} />
          ))}
        </ul>
      ) : category ? (
        <ul className="flex flex-col gap-2">
          {category.groups.map((g) => (
            <ItemRow key={g.itemId} group={g} counts={counts} onAdd={onAddItem} onHalf={onAddHalf} disabled={disabled} onInfo={groupInfo(g)} vibrate={vibrate} />
          ))}
        </ul>
      ) : (
        <div className="flex flex-col gap-3">
          <nav aria-label="Categorias" className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
            {tabs.map((t) => {
              const n = inCategory.get(t) ?? 0;
              return (
                <button key={t} type="button" onClick={() => setChosen(t)} className={tileClass}>
                  <span className="flex w-full items-center gap-1.5">
                    {t === COMBOS && <LuPackage size={15} className="shrink-0 text-primary-gold/80" />}
                    {t === FAVS && <LuStar size={15} aria-hidden className="shrink-0 fill-primary-gold text-primary-gold" />}
                    <span className="min-w-0 flex-1 text-[15px] font-semibold leading-tight text-primary-gold/95">{label(t)}</span>
                    <LuChevronRight size={15} className="shrink-0 text-primary-gold/80" />
                  </span>
                  <span className="text-[13px] text-primary-gold/80">
                    {size(t)} {size(t) === 1 ? "item" : "itens"}
                  </span>
                  {n > 0 && (
                    <span className="absolute -right-1.5 -top-1.5">
                      <Count n={n} />
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
          {tabs.length === 0 && <p className="rounded-xl border border-dashed border-primary-gold/20 px-4 py-6 text-center text-sm text-primary-gold/80">Cardápio vazio.</p>}
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </div>
      )}
      {info && (
        <span id={HOLD_HINT} hidden>
          Segure o item ou aperte i para ver a foto e a descrição.
        </span>
      )}
      {detail && info && (
        <ItemInfoSheet
          target={detail}
          info={info}
          counts={counts}
          disabled={disabled}
          onClose={() => setDetail(null)}
          onLaunch={(e) => (e.kind === "combo" ? onAddCombo(e) : onAddItem(e))}
        />
      )}
    </div>
  );
});

export default MenuBrowser;
