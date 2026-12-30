"use client";

/**
 * Detalhes de um item do Lançar (segurar o item): foto, descrição, o que
 * acompanha, extras e tamanhos, com "Lançar" ali mesmo. Fecha tocando fora,
 * no X, em Fechar ou com Esc. A foto amplia (com zoom) como no cardápio do cliente.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { LuLeaf, LuMaximize2, LuPlus } from "react-icons/lu";
import ImageViewer from "@/components/showcase/imageViewer";
import BottomSheet from "./bottomSheet";
import { itemDetail, type DetailTarget, type InfoIndex } from "@/pedidos/itemDetail";
import type { LaunchEntry } from "@/pedidos/orders";
import { formatBRL } from "@/rental/money";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

type Props = {
  target: DetailTarget;
  info: InfoIndex;
  counts: Map<number, number>;
  disabled?: boolean;
  onLaunch: (entry: LaunchEntry) => void;
  onClose: () => void;
};

export default function ItemInfoSheet({ target, info, counts, disabled, onLaunch, onClose }: Props) {
  const d = itemDetail(target, info);
  const [broken, setBroken] = useState(false);
  const src = d.photo && !broken ? d.photo : d.placeholder;
  const single = d.options.length === 1 ? d.options[0] : null;
  // Foto inteira (só foto de verdade; a ilustração padrão não amplia)
  const canExpand = !!d.photo && !broken;
  const photo = useRef<HTMLImageElement>(null);
  const [viewer, setViewer] = useState(false);
  const closeViewer = useCallback(() => setViewer(false), []);
  const keepHero = useCallback(() => {}, []);

  // Com a foto ampliada, Esc fecha só ela (o "voltar" do visualizador), não o card
  useEffect(() => {
    if (!viewer) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      // A foto ampliada guarda uma entrada no histórico (o "voltar" do celular fecha ela)
      if (window.history.state?.__carcassonneLayer) window.history.back();
      else setViewer(false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [viewer]);

  // Abre com o dedo ainda na tela: o toque que solta o dedo não fecha; só um novo toque ou tecla
  const ready = useRef(false);
  useEffect(() => {
    const arm = () => (ready.current = true);
    // O "toque longo" do navegador chega depois do card abrir: sem o menu da foto/página
    const noMenu = (e: Event) => {
      if (!ready.current) e.preventDefault();
    };
    window.addEventListener("pointerdown", arm, true);
    window.addEventListener("keydown", arm, true);
    window.addEventListener("contextmenu", noMenu, true);
    return () => {
      window.removeEventListener("pointerdown", arm, true);
      window.removeEventListener("keydown", arm, true);
      window.removeEventListener("contextmenu", noMenu, true);
    };
  }, []);
  const close = () => {
    if (ready.current && !viewer) onClose();
  };
  const launch = (entry: LaunchEntry) => {
    onClose();
    onLaunch(entry);
  };

  const subtitle = [single ? String(single.code) : "", ...d.tags.filter((t) => t !== "Vegano")].filter(Boolean).join(" · ");
  const vegan = d.tags.includes("Vegano");
  const nothing = !d.description && !d.notes.length && !d.sides.length && !d.addons.length && !d.parts.length;

  return (
    <BottomSheet
      title={d.title}
      subtitle={subtitle || undefined}
      onClose={close}
      onBack={onClose}
      autoFocus={single && !single.unavailable && !disabled ? "#item-info-lancar" : undefined}
      footer={
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex h-12 flex-1 cursor-pointer items-center justify-center rounded-xl border border-primary-gold/30 text-sm font-semibold text-primary-gold/85 transition-colors hover:border-primary-gold/60 hover:text-primary-gold"
          >
            Fechar
          </button>
          {single && (
            <button
              id="item-info-lancar"
              type="button"
              disabled={disabled || !!single.unavailable}
              onClick={() => launch(single.entry)}
              className="flex h-12 flex-[1.4] cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary-gold text-sm font-bold text-primary-black transition-colors hover:bg-primary-gold/90 disabled:cursor-default disabled:bg-primary-gold/25 disabled:text-primary-black/70"
            >
              {single.unavailable ? (
                <span>{cap(single.unavailable)}</span>
              ) : (
                <>
                  <LuPlus size={17} /> Lançar · {formatBRL(single.priceCents)}
                </>
              )}
            </button>
          )}
        </div>
      }
    >
      <div className="flex flex-col gap-4 px-4 py-4">
        <div
          onContextMenu={(e) => e.preventDefault()}
          onClick={() => canExpand && setViewer(true)}
          className={`relative aspect-[16/10] w-full select-none overflow-hidden rounded-xl border border-primary-gold/10 bg-black/40 [-webkit-touch-callout:none] ${canExpand ? "cursor-zoom-in" : ""}`}
        >
          <img
            ref={photo}
            key={src}
            src={src}
            alt={d.photo && !broken ? d.title : ""}
            decoding="async"
            onError={() => setBroken(true)}
            onContextMenu={(e) => e.preventDefault()}
            draggable={false}
            className={`pointer-events-none h-full w-full select-none object-cover [-webkit-touch-callout:none] ${d.photo && !broken ? "" : "opacity-60"}`}
          />
          {vegan && (
            <span className="absolute left-2 top-2 flex items-center gap-1 rounded-full bg-black/70 px-2 py-0.5 text-[13px] font-semibold text-emerald-300 backdrop-blur-sm">
              <LuLeaf size={13} aria-hidden /> Vegano
            </span>
          )}
          {/* Ver a foto inteira (também abre tocando na própria foto) */}
          {canExpand && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setViewer(true);
              }}
              aria-label="Ver a foto inteira"
              title="Ver a foto inteira"
              className="absolute bottom-2.5 right-2.5 flex cursor-pointer items-center justify-center rounded-full border border-primary-gold/25 bg-primary-black/65 p-2 text-primary-gold/85 backdrop-blur-sm transition-colors hover:border-primary-gold/55 hover:text-primary-gold"
            >
              <LuMaximize2 size={16} />
            </button>
          )}
        </div>
        {viewer && canExpand && <ImageViewer src={src} alt={d.title} hero={photo} onLeaveHero={keepHero} onReturnHero={keepHero} onClosed={closeViewer} />}

        {d.description && <p className="whitespace-pre-line text-sm leading-relaxed text-primary-gold/90">{d.description}</p>}
        {d.notes.length > 0 && (
          <ul className="flex flex-col gap-1 text-[13px] text-primary-gold/85">
            {d.notes.map((n) => (
              <li key={n} className="flex gap-2">
                <span aria-hidden className="text-primary-gold/50">
                  •
                </span>
                {n}
              </li>
            ))}
          </ul>
        )}
        {nothing && <p className="text-sm text-primary-gold/80">Sem descrição no cardápio.</p>}

        {d.parts.length > 0 && (
          <section className="flex flex-col gap-1.5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-primary-gold/80">Vem no combo</h3>
            <ul className="flex flex-col gap-1 text-sm text-primary-gold/90">
              {d.parts.map((p, i) => (
                <li key={i}>
                  <span className="font-semibold">{p.label}</span>
                  {p.choices.length > 0 && !(p.choices.length === 1 && p.choices[0] === p.label) && <span className="text-primary-gold/80">: {p.choices.join(" ou ")}</span>}
                </li>
              ))}
            </ul>
          </section>
        )}

        {d.sides.length > 0 && (
          <section className="flex flex-col gap-1.5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-primary-gold/80">Acompanha (escolher um)</h3>
            <ul className="flex flex-wrap gap-1.5">
              {d.sides.map((s) => (
                <li key={s.label} className={`rounded-lg border px-2 py-1 text-[13px] ${s.out ? "border-orange-300/30 text-orange-200" : "border-primary-gold/20 text-primary-gold/90"}`}>
                  {s.label}
                  {s.out && <span className="ml-1 text-[13px] font-semibold">(em falta)</span>}
                </li>
              ))}
            </ul>
          </section>
        )}

        {d.addons.length > 0 && (
          <section className="flex flex-col gap-1.5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-primary-gold/80">Extras</h3>
            <ul className="flex flex-wrap gap-1.5">
              {d.addons.map((a) => (
                <li key={a.label} className="rounded-lg border border-primary-gold/20 px-2 py-1 text-[13px] text-primary-gold/90">
                  {a.label} <span className="text-primary-gold/80 tabular-nums">+{formatBRL(a.priceCents)}</span>
                  {!!a.choices?.length && <span className="block text-primary-gold/75">{a.choices.join(", ")}</span>}
                </li>
              ))}
            </ul>
          </section>
        )}

        {!single && (
          <section className="flex flex-col gap-1.5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-primary-gold/80">Tamanhos</h3>
            <ul className="flex flex-col gap-1.5">
              {d.options.map((o) => {
                const n = counts.get(o.code);
                return (
                  <li key={o.code} className="flex items-center gap-3 rounded-xl border border-primary-gold/15 px-3 py-2">
                    <span className="flex min-w-0 flex-1 flex-col leading-tight">
                      <span className="text-sm font-medium text-primary-gold/95">{o.label}</span>
                      <span className="text-[13px] text-primary-gold/80 tabular-nums">
                        <span className="font-mono">{o.code}</span> · {formatBRL(o.priceCents)}
                        {n ? <span className="text-primary-gold/80"> · {n} na comanda</span> : null}
                      </span>
                    </span>
                    {o.unavailable ? (
                      <span className="text-[13px] font-semibold text-orange-300">{cap(o.unavailable)}</span>
                    ) : (
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => launch(o.entry)}
                        aria-label={`Lançar ${o.entry.name}`}
                        className="flex h-10 shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-primary-gold px-3 text-sm font-bold text-primary-black transition-colors hover:bg-primary-gold/90 disabled:cursor-default disabled:opacity-40"
                      >
                        <LuPlus size={15} /> Lançar
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </div>
    </BottomSheet>
  );
}
