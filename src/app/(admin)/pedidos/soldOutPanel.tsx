"use client";

/**
 * Pedidos → Ao vivo → "Em falta" (Alt+E, dá para trocar), no meio do movimento,
 * sem ir ao Cardápio:
 *  - Itens: "Acabou hoje" (busca por nome ou código). Vale só no Lançar e só
 *    no dia de trabalho de hoje; na virada (hora do Caixa) volta sozinho. O
 *    cardápio do cliente não muda.
 *  - Acompanhamentos: em falta até alguém religar; o cardápio do cliente esconde.
 * O garçom vê apagado e não consegue lançar. Só para quem edita o cardápio ou
 * o cardápio de vendas.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { LuChevronDown, LuPackageX, LuSearch, LuSoup, LuX } from "react-icons/lu";
import { AvailabilitySwitch } from "@/components/sideDishesManager";
import { useAlert } from "@/contexts/alertProvider";
import { isCodeTerm, matchesCode, matchesSearch } from "@/pedidos/orders";
import { activeSoldOut, toggleSoldOut, type SoldOutDoc } from "@/pedidos/soldOutItems";
import type { saveSoldOutItems, subscribeSoldOutItems } from "@/services/repositories/SaleCatalogRepository";
import type { setSideDishAvailable, subscribeSideDishes } from "@/services/repositories/SideDishRepository";
import type { SideDish } from "@/utils/sideDishes";
import { useShortcut, useShortcutLabel } from "./shortcuts";

export type SoldOutServices = {
  subscribeSideDishes: typeof subscribeSideDishes;
  setSideDishAvailable: typeof setSideDishAvailable;
  subscribeSoldOutItems: typeof subscribeSoldOutItems;
  saveSoldOutItems: typeof saveSoldOutItems;
};

/** Item do cardápio de vendas que dá para marcar (um por item: vale para todos os tamanhos). */
export type SoldOutPick = { refId: string; name: string; codes: number[] };

const MAX_RESULTS = 8;

export default function SoldOutPanel({ services, active, items }: { services: SoldOutServices; active: boolean; items: SoldOutPick[] }) {
  const { addAlert } = useAlert();
  const [sides, setSides] = useState<SideDish[] | null>(null);
  const [doc, setDoc] = useState<SoldOutDoc | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [term, setTerm] = useState("");
  const button = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);

  useEffect(
    () =>
      services.subscribeSideDishes(setSides, (e) => {
        console.warn("Em falta indisponível:", e.message);
        setSides([]);
      }),
    [services],
  );
  useEffect(
    () =>
      services.subscribeSoldOutItems(setDoc, (e) => {
        console.warn("Itens em falta indisponíveis:", e.message);
        setDoc({ day: "", items: [] });
      }),
    [services],
  );

  // O atalho abre e fecha (só com a aba Ao vivo aberta)
  const shortcut = useShortcutLabel("aovivo.emFalta");
  useShortcut(
    "aovivo.emFalta",
    () => {
      setOpen((o) => {
        if (!o) setTimeout(() => search.current?.focus(), 0);
        return !o;
      });
      button.current?.focus();
    },
    active,
  );

  const outIds = useMemo(() => (doc ? activeSoldOut(doc, Date.now()) : new Set<string>()), [doc]);
  const outItems = items.filter((i) => outIds.has(i.refId));
  const results = useMemo(() => {
    const t = term.trim();
    if (!t) return [];
    return items.filter((i) => i.codes.some((c) => matchesSearch(i.name, c, t))).slice(0, MAX_RESULTS);
  }, [items, term]);

  const toggleSide = async (side: SideDish) => {
    setBusy(side.id);
    try {
      await services.setSideDishAvailable(side.id, !side.available);
    } catch (e) {
      console.error("Erro ao mudar o em falta:", e);
      addAlert("Não foi possível mudar. Confira a internet e a permissão.");
    } finally {
      setBusy(null);
    }
  };

  const toggleItem = async (it: SoldOutPick) => {
    if (!doc) return;
    setBusy(it.refId);
    try {
      await services.saveSoldOutItems(toggleSoldOut(doc, it.refId, Date.now()));
    } catch (e) {
      console.error("Erro ao mudar o acabou hoje:", e);
      addAlert("Não foi possível mudar. Confira a internet e a permissão (e se as regras do banco foram publicadas).");
    } finally {
      setBusy(null);
    }
  };

  const hasSides = !!sides && sides.length > 0;
  if (!hasSides && !items.length) return null;
  const outSides = (sides ?? []).filter((s) => !s.available);
  const outNames = [...outItems.map((i) => i.name), ...outSides.map((s) => s.name)];

  const itemButton = (it: SoldOutPick) => {
    const out = outIds.has(it.refId);
    return (
      <li key={it.refId} className="flex items-center justify-between gap-2 rounded-lg px-1 py-0.5">
        <span className={`min-w-0 truncate text-sm ${out ? "text-orange-200" : "text-primary-gold/85"}`}>
          {it.name}
          <span className="ml-1.5 font-mono text-[11px] text-primary-gold/60">{it.codes.join(", ")}</span>
        </span>
        <button
          type="button"
          disabled={busy === it.refId || !doc}
          aria-pressed={out}
          onClick={() => void toggleItem(it)}
          className={`flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors disabled:opacity-50 ${
            out ? "border-orange-300/50 bg-orange-300/10 text-orange-200 hover:bg-orange-300/20" : "border-primary-gold/25 text-primary-gold/75 hover:border-primary-gold/60 hover:text-primary-gold"
          }`}
        >
          {out ? "Voltou" : "Acabou hoje"}
        </button>
      </li>
    );
  };

  return (
    <div className="flex flex-col rounded-xl border border-primary-gold/15 bg-secondary-black/40">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        onClick={() => {
          setOpen((o) => !o);
          if (!open) setTimeout(() => search.current?.focus(), 0);
        }}
        title={`Itens e acompanhamentos em falta (${shortcut})`}
        className="flex min-h-11 w-full cursor-pointer items-center gap-2 px-3.5 py-2 text-left text-sm"
      >
        <LuPackageX size={15} className="shrink-0 text-primary-gold/60" />
        <span className="min-w-0 flex-1 truncate text-primary-gold/85">
          Em falta: {outNames.length ? <strong className="text-orange-200">{outNames.join(", ")}</strong> : <span className="text-primary-gold/65">nada</span>}
        </span>
        <kbd className="hidden rounded border border-primary-gold/20 px-1.5 text-[10px] text-primary-gold/60 sm:inline">{shortcut}</kbd>
        <LuChevronDown size={15} className={`shrink-0 text-primary-gold/60 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="flex flex-col gap-4 border-t border-primary-gold/10 px-3.5 pt-3 pb-3.5">
          {items.length > 0 && (
            <section className="flex flex-col gap-2" aria-labelledby="emfalta-itens">
              <h3 id="emfalta-itens" className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-widest text-primary-gold/60">
                <LuPackageX size={13} /> Itens · acabou hoje
              </h3>
              <label className="flex h-10 items-center gap-2 rounded-lg border border-primary-gold/20 bg-primary-black/40 px-2.5 focus-within:border-primary-gold">
                <LuSearch size={14} className="shrink-0 text-primary-gold/60" />
                <input
                  ref={search}
                  value={term}
                  onChange={(e) => setTerm(e.target.value)}
                  onKeyDown={(e) => {
                    // Número no Enter é código: achado só pelo nome ("310 ml"), precisa tocar
                    if (e.key === "Enter" && results.length === 1 && (!isCodeTerm(term) || results[0].codes.some((c) => matchesCode(c, term)))) {
                      e.preventDefault();
                      void toggleItem(results[0]);
                      setTerm("");
                    }
                  }}
                  placeholder="Buscar item por nome ou código"
                  aria-label="Buscar item para marcar em falta"
                  autoComplete="off"
                  className="min-w-0 flex-1 bg-transparent text-base text-primary-gold outline-none placeholder:text-primary-gold/45 sm:text-sm"
                />
                {term && (
                  <button type="button" onClick={() => setTerm("")} aria-label="Limpar a busca" className="cursor-pointer text-primary-gold/60 hover:text-primary-gold">
                    <LuX size={14} />
                  </button>
                )}
              </label>
              {term.trim() && !results.length && <p className="text-xs text-primary-gold/60">Nenhum item com esse nome ou código.</p>}
              {results.length > 0 && <ul className="flex flex-col gap-1">{results.map(itemButton)}</ul>}
              {outItems.length > 0 && (
                <>
                  <span className="pt-1 text-[11px] text-primary-gold/65">Em falta hoje</span>
                  <ul className="flex flex-col gap-1">{outItems.filter((i) => !results.includes(i)).map(itemButton)}</ul>
                </>
              )}
              <p className="text-[11px] leading-relaxed text-primary-gold/60">Fica apagado no Lançar (o garçom não consegue pôr) só hoje: na virada do dia volta sozinho. O cardápio do cliente não muda.</p>
            </section>
          )}
          {hasSides && (
            <section className="flex flex-col gap-2" aria-labelledby="emfalta-acomp">
              <h3 id="emfalta-acomp" className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-widest text-primary-gold/60">
                <LuSoup size={13} /> Acompanhamentos
              </h3>
              <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {sides!.map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-2 rounded-lg px-1 py-0.5">
                    <span className={`truncate text-sm ${s.available ? "text-primary-gold/85" : "text-primary-gold/65"}`}>{s.name}</span>
                    <AvailabilitySwitch side={s} disabled={busy === s.id} onToggle={() => void toggleSide(s)} />
                  </li>
                ))}
              </ul>
              <p className="text-[11px] leading-relaxed text-primary-gold/60">Fica em falta até religar: o garçom não consegue lançar e o cardápio do cliente esconde.</p>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
