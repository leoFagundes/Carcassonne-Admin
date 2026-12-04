"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { LuChevronDown, LuChevronUp, LuEyeOff, LuPencil, LuPlus } from "react-icons/lu";
import type { RentalCustomQuickFilter, RentalGameType, RentalSettingsType } from "@/types";
import RentalGameRepository from "@/services/repositories/RentalGameRepository";
import RentalConfigRepository from "@/services/repositories/RentalConfigRepository";
import { availabilityOptions, gameAvailability } from "@/rental/availability";
import { gamePricing } from "@/rental/discounts";
import { withLiveBookings } from "@/rental/payments";
import { todaySP } from "@/rental/dates";
import {
  MAX_CUSTOM_QUICK,
  QUICK_FILTERS,
  allQuickOptions,
  passesQuick,
  quickFiltersOf,
  sanitizeCustomQuick,
  type QuickExtra,
  type QuickOption,
} from "@/rental/catalogSort";
import { QuickIcon } from "@/rental/quickIcons";
import { FieldNote, SubLabel } from "./settingsBlocks";
import QuickShortcutBuilder, { type PreviewGame } from "./quickShortcutBuilder";

type Game = RentalGameType & { id: string };

const iconButton =
  "flex h-8 w-8 items-center justify-center rounded-lg text-primary-gold/55 transition-colors hover:bg-primary-gold/10 hover:text-primary-gold disabled:pointer-events-none disabled:opacity-25 cursor-pointer";

/**
 * Atalhos da faixa embaixo da busca: quais aparecem e em que ordem, e os
 * atalhos criados pelo pub (com várias condições, ícone e prévia).
 */
export default function QuickFiltersEditor({
  quickFilters,
  customQuickFilters,
  onChange,
}: {
  quickFilters?: string[];
  customQuickFilters?: RentalCustomQuickFilter[];
  onChange: (next: { quickFilters: string[]; customQuickFilters: RentalCustomQuickFilter[] }) => void;
}) {
  const customs = sanitizeCustomQuick(customQuickFilters);
  const all = allQuickOptions({ customQuickFilters: customs });
  const onList = quickFiltersOf({ quickFilters, customQuickFilters: customs });
  const enabled = onList.map((option) => option.id);
  const offList = all.filter((option) => !enabled.includes(option.id));

  // Jogos e configuração salva: a prévia conta igual ao site (preço com promoção, disponibilidade)
  const [games, setGames] = useState<Game[] | null>(null);
  const [saved, setSaved] = useState<RentalSettingsType | null>(null);
  useEffect(() => RentalGameRepository.subscribeToAll(setGames), []);
  useEffect(() => RentalConfigRepository.subscribeSettings(setSaved), []);
  const today = todaySP();
  const active = useMemo<PreviewGame[]>(() => (games ?? []).filter((game) => game.isActive), [games]);
  const extraOf = (game: PreviewGame): QuickExtra => {
    const full = game as unknown as Game;
    const price = gamePricing(full, saved, today).price;
    return {
      availability: gameAvailability(withLiveBookings(full, Date.now()), today, availabilityOptions(saved)),
      onSale: price < full.price,
      price,
    };
  };
  const countOf = (option: QuickOption) =>
    games ? active.filter((game) => passesQuick(game, [option], extraOf(game))).length : null;

  // Criar (null) ou editar (id) um atalho
  const [editing, setEditing] = useState<string | null | undefined>(undefined);
  const builderRef = useRef<HTMLDivElement>(null);
  const openBuilder = (id: string | null) => {
    setEditing(id);
    requestAnimationFrame(() => builderRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
  };

  const emit = (ids: string[], nextCustoms = customs) => onChange({ quickFilters: ids, customQuickFilters: nextCustoms });
  const move = (index: number, delta: number) => {
    const ids = [...enabled];
    const [id] = ids.splice(index, 1);
    ids.splice(index + delta, 0, id);
    emit(ids);
  };

  const editingCustom = editing ? customs.find((custom) => custom.id === editing) ?? null : null;

  return (
    <div className="flex flex-col gap-3">
      <SubLabel>Atalhos de filtro embaixo da busca</SubLabel>

      {/* Como o cliente vê */}
      <div className="flex flex-col gap-1.5 rounded-xl border border-primary-gold/10 bg-primary-black/40 p-2.5">
        <span className="px-0.5 text-[10.5px] uppercase tracking-wider text-primary-gold/40">Como o cliente vê</span>
        {onList.length ? (
          <div className="no-scrollbar flex gap-2 overflow-x-auto">
            {onList.map((option) => {
              const hidden = (option.id === "promo" || option.custom) && countOf(option) === 0;
              return (
                <span
                  key={option.id}
                  title={hidden ? "Escondido no site agora: nenhum jogo se encaixa" : undefined}
                  className={`flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-primary-gold/25 bg-secondary-black/70 px-3 text-xs font-medium text-primary-gold/80 ${hidden ? "opacity-35 line-through" : ""}`}
                >
                  <QuickIcon icon={option.icon} size={12} className="opacity-80" />
                  {option.label}
                </span>
              );
            })}
          </div>
        ) : (
          <span className="px-0.5 text-xs text-primary-gold/45">Nenhum atalho: a faixa some e fica só o botão de filtros.</span>
        )}
      </div>

      {/* Na faixa, em ordem */}
      {onList.length > 0 && (
        <div className="flex flex-col overflow-hidden rounded-xl border border-primary-gold/15">
          {onList.map((option, index) => {
            const count = countOf(option);
            const warn = (option.custom || option.id === "promo") && count === 0;
            return (
              <div key={option.id} className="flex items-center gap-2 border-b border-primary-gold/10 bg-secondary-black/40 py-1.5 pl-3 pr-1.5 last:border-b-0">
                <span className="w-5 shrink-0 text-center text-[11px] tabular-nums text-primary-gold/35">{index + 1}</span>
                <QuickIcon icon={option.icon} size={14} className="shrink-0 text-primary-gold/70" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-[13px] font-medium text-primary-gold">{option.label}</span>
                  <span className={`truncate text-[10.5px] ${warn ? "text-orange-300/90" : "text-primary-gold/40"}`}>
                    {option.custom ? "Criado" : "Padrão"}
                    {count !== null && ` · ${count} ${count === 1 ? "jogo" : "jogos"}`}
                    {warn && " · escondido"}
                  </span>
                </span>
                <button type="button" onClick={() => move(index, -1)} disabled={index === 0} aria-label={`Subir ${option.label}`} className={iconButton}>
                  <LuChevronUp size={16} />
                </button>
                <button type="button" onClick={() => move(index, 1)} disabled={index === onList.length - 1} aria-label={`Descer ${option.label}`} className={iconButton}>
                  <LuChevronDown size={16} />
                </button>
                {option.custom && (
                  <button type="button" onClick={() => openBuilder(option.id)} aria-label={`Editar ${option.label}`} title="Editar" className={iconButton}>
                    <LuPencil size={14} />
                  </button>
                )}
                <button type="button" onClick={() => emit(enabled.filter((id) => id !== option.id))} aria-label={`Tirar ${option.label} da faixa`} title="Tirar da faixa" className={iconButton}>
                  <LuEyeOff size={15} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Fora da faixa */}
      {offList.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] text-primary-gold/45">Fora da faixa (toque para pôr de volta, no fim):</span>
          <div className="flex flex-wrap gap-1.5">
            {offList.map((option) => (
              <span key={option.id} className="flex items-center rounded-full border border-dashed border-primary-gold/25 text-xs text-primary-gold/60">
                <button type="button" onClick={() => emit([...enabled, option.id])} className={`flex items-center gap-1 py-1.5 ${option.custom ? "pl-2.5 pr-1" : "px-2.5"} hover:text-primary-gold cursor-pointer`}>
                  <LuPlus size={12} />
                  {option.label}
                </button>
                {option.custom && (
                  <button type="button" onClick={() => openBuilder(option.id)} aria-label={`Editar ${option.label}`} className="mr-1 flex h-6 w-6 items-center justify-center rounded-full hover:bg-primary-gold/10 hover:text-primary-gold cursor-pointer">
                    <LuPencil size={11} />
                  </button>
                )}
              </span>
            ))}
          </div>
        </div>
      )}

      <FieldNote>
        As setas mudam a ordem da faixa.{" "}
        <button
          type="button"
          onClick={() => emit(QUICK_FILTERS.map((option) => option.id))}
          className="underline underline-offset-2 hover:text-primary-gold cursor-pointer"
        >
          Voltar ao padrão
        </button>{" "}
        (os seis padrão, nessa ordem; os criados ficam guardados fora da faixa).
      </FieldNote>

      <div ref={builderRef}>
        {editing === undefined ? (
          <button
            type="button"
            onClick={() => openBuilder(null)}
            disabled={customs.length >= MAX_CUSTOM_QUICK}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-primary-gold/35 text-sm font-semibold text-primary-gold/85 transition-colors hover:border-primary-gold/60 hover:bg-primary-gold/5 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
          >
            <LuPlus size={16} />
            {customs.length >= MAX_CUSTOM_QUICK ? `Máximo de ${MAX_CUSTOM_QUICK} atalhos criados` : "Criar atalho"}
            {customs.length > 0 && customs.length < MAX_CUSTOM_QUICK && (
              <span className="text-[11px] font-normal text-primary-gold/40">
                {customs.length}/{MAX_CUSTOM_QUICK}
              </span>
            )}
          </button>
        ) : (
          <QuickShortcutBuilder
            key={editing ?? "new"}
            initial={editingCustom}
            games={active}
            extraOf={extraOf}
            onCancel={() => setEditing(undefined)}
            onDelete={
              editingCustom
                ? () => {
                    emit(
                      enabled.filter((id) => id !== editingCustom.id),
                      customs.filter((custom) => custom.id !== editingCustom.id),
                    );
                    setEditing(undefined);
                  }
                : undefined
            }
            onSave={(next) => {
              if (editingCustom) {
                emit(enabled, customs.map((custom) => (custom.id === editingCustom.id ? { id: custom.id, ...next } : custom)));
              } else {
                const id = `c-${Date.now().toString(36)}`;
                emit([...enabled, id], [...customs, { id, ...next }]);
              }
              setEditing(undefined);
            }}
          />
        )}
      </div>
    </div>
  );
}
