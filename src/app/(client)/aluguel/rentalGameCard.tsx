"use client";

import { MouseEvent } from "react";
import { LuCheck, LuChevronRight, LuClock, LuMinus, LuPlus, LuUsers } from "react-icons/lu";
import type { BoardgameType, RentalGameType } from "@/types";
import ShowcaseImage from "@/components/showcase/showcaseImage";
import { Highlight } from "@/components/showcase/search";
import { DifficultyMeter } from "@/app/(client)/clientCollection/gameCard";
import {
  BOARDGAME_PLACEHOLDER,
  CollectionView,
  playTimeLabel,
  playersLabel,
} from "@/app/(client)/clientCollection/collectionUtils";
import type { GameAvailability } from "@/rental/availability";
import type { GamePricing } from "@/rental/discounts";
import AvailabilityBadge from "./availabilityBadge";
import { PriceTag, PromoBadge } from "./priceTag";

export type RentalGameWithId = RentalGameType & { id: string };

/** Os helpers do acervo só leem campos que o jogo de aluguel também tem. */
export const asBoardgame = (game: RentalGameType) => game as unknown as BoardgameType;

export const rentalAnchor = (game: RentalGameWithId) => `rental-game-${game.id}`;

/** Jogo de teste (só admin vê): selo para não confundir com jogo de verdade. */
export function TestBadge({ className = "" }: { className?: string }) {
  return (
    <span
      title="Jogo de teste: só admins veem e alugam"
      className={`inline-flex items-center rounded-full border border-sky-300/60 bg-primary-black/90 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-sky-200 shadow-[0_1px_6px_rgba(0,0,0,0.6)] ${className}`}
    >
      Teste
    </span>
  );
}

/**
 * Pôr ou tirar do pedido direto do card (sem abrir o detalhe): + adiciona,
 * ✓ (já no pedido) tira. No computador, passar o mouse no ✓ mostra o "−".
 * Jogo indisponível não tem o botão.
 */
function QuickAdd({ name, inCart, onToggle, className = "" }: { name: string; inCart: boolean; onToggle: () => void; className?: string }) {
  return (
    <button
      type="button"
      aria-label={inCart ? `Tirar ${name} do pedido` : `Adicionar ${name} ao pedido`}
      title={inCart ? "Tirar do pedido" : "Adicionar ao pedido"}
      aria-pressed={inCart}
      onClick={(event) => {
        event.stopPropagation();
        onToggle();
      }}
      className={`group/quick flex h-9 w-9 items-center justify-center rounded-full border shadow-[0_2px_10px_rgba(0,0,0,0.55)] transition-all active:scale-90 cursor-pointer ${
        inCart
          ? "border-emerald-400/70 bg-emerald-500 text-primary-black hover:border-primary-gold/70 hover:bg-[#2a2620] hover:text-primary-gold"
          : "border-primary-gold bg-primary-gold text-primary-black hover:brightness-110"
      } ${className}`}
    >
      {inCart ? (
        <>
          <LuCheck size={17} strokeWidth={3} className="group-hover/quick:hidden" />
          <LuMinus size={18} strokeWidth={2.6} className="hidden group-hover/quick:block" />
        </>
      ) : (
        <LuPlus size={18} strokeWidth={2.6} />
      )}
    </button>
  );
}

/** Jogo para alugar, em grade ou em lista; tocar abre o detalhe. */
export default function RentalGameCard({
  game,
  view,
  words,
  availability,
  pricing,
  onOpen,
  inCart = false,
  onQuickToggle,
}: {
  game: RentalGameWithId;
  view: CollectionView;
  words: string[];
  availability: GameAvailability;
  /** Preço de hoje (com a promoção que valer). */
  pricing: GamePricing;
  onOpen: (game: RentalGameWithId, origin: HTMLElement | null) => void;
  inCart?: boolean;
  /** Pôr/tirar do pedido pelo card; sem isso (jogo indisponível), não há botão. */
  onQuickToggle?: () => void;
}) {
  const open = (event: MouseEvent<HTMLElement>) =>
    onOpen(game, event.currentTarget.querySelector<HTMLElement>(".cm-img"));
  const board = asBoardgame(game);

  if (view === "list") {
    return (
      <article
        id={rentalAnchor(game)}
        data-reveal
        onClick={open}
        className="cm-card group relative flex items-center gap-3 p-2 pr-3 rounded-xl border border-primary-gold/15 bg-secondary-black/50 cursor-pointer"
      >
        <ShowcaseImage
          src={game.image}
          placeholder={BOARDGAME_PLACEHOLDER}
          className="w-16 h-16 rounded-lg shrink-0"
        />
        <div className="flex flex-col gap-1 flex-1 min-w-0">
          <span className="text-sm font-semibold text-primary-gold truncate">
            <Highlight text={game.name} words={words} />
          </span>
          <span className="flex items-center gap-3 text-[11px] text-primary-gold/65">
            <span className="flex items-center gap-1">
              <LuUsers size={12} /> {playersLabel(board)}
            </span>
            <span className="flex items-center gap-1">
              <LuClock size={12} /> {playTimeLabel(game.playTime)}
            </span>
          </span>
          <span className="flex items-center gap-2 flex-wrap">
            <AvailabilityBadge availability={availability} short />
            {game.testOnly && <TestBadge />}
            <PromoBadge pricing={pricing} />
            <DifficultyMeter difficulty={game.difficulty} />
          </span>
        </div>
        <PriceTag pricing={pricing} variant="inline" />
        {onQuickToggle ? (
          <QuickAdd name={game.name} inCart={inCart} onToggle={onQuickToggle} className="shrink-0" />
        ) : (
          <LuChevronRight size={16} className="text-primary-gold/30 shrink-0" />
        )}
      </article>
    );
  }

  return (
    <article
      id={rentalAnchor(game)}
      data-reveal
      onClick={open}
      className="cm-card group relative flex flex-col rounded-xl border border-primary-gold/15 bg-secondary-black/50 cursor-pointer"
    >
      <div className="relative">
        <ShowcaseImage
          src={game.image}
          placeholder={BOARDGAME_PLACEHOLDER}
          className="w-full aspect-[4/3] rounded-t-[11px]"
        />
        <div className="absolute inset-0 rounded-t-[11px] bg-gradient-to-t from-black/40 via-transparent to-transparent pointer-events-none" />
        <div className={`absolute top-2 left-2 flex flex-col items-start gap-1 ${onQuickToggle ? "max-w-[calc(100%-3.25rem)]" : "max-w-[calc(100%-1rem)]"}`}>
          <AvailabilityBadge availability={availability} short className="max-w-full" />
          {game.testOnly && <TestBadge />}
          <PromoBadge pricing={pricing} />
        </div>
        {onQuickToggle && (
          <span className="absolute top-1.5 right-1.5">
            <QuickAdd name={game.name} inCart={inCart} onToggle={onQuickToggle} />
          </span>
        )}
        <span className="absolute bottom-2 right-2">
          <PriceTag pricing={pricing} variant="chip" />
        </span>
      </div>
      <div className="flex flex-col gap-1.5 p-2.5 sm:p-3 flex-1">
        <span className="block text-[13px] sm:text-sm font-semibold leading-snug line-clamp-2 text-primary-gold">
          <Highlight text={game.name} words={words} />
        </span>
        <span className="flex items-center gap-3 text-[11px] text-primary-gold/65 mt-auto">
          <span className="flex items-center gap-1">
            <LuUsers size={12} /> {playersLabel(board)}
          </span>
          <span className="flex items-center gap-1">
            <LuClock size={12} /> {playTimeLabel(game.playTime)}
          </span>
        </span>
        <DifficultyMeter difficulty={game.difficulty} />
      </div>
    </article>
  );
}
