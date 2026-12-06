"use client";

import type { RentalVideoPack } from "@/types";

// Peças comuns da Galeria de vídeos (lista e envio).

export type GalleryGame = { id: string; name: string; image?: string; videoPack?: RentalVideoPack };

export const field =
  "h-9 rounded-lg border border-primary-gold/20 bg-primary-black px-2.5 text-sm text-primary-gold outline-none placeholder:text-primary-gold/30 focus:border-primary-gold/50";

export function GameSelect({
  games,
  value,
  onChange,
  label,
}: {
  games: GalleryGame[];
  value: string;
  onChange: (gameId: string) => void;
  label: string;
}) {
  return (
    <select value={value} onChange={(event) => onChange(event.target.value)} aria-label={label} className={`${field} min-w-0 cursor-pointer`}>
      <option value="" className="bg-primary-black">
        Sem jogo (Outros vídeos)
      </option>
      {games.map((game) => (
        <option key={game.id} value={game.id} className="bg-primary-black">
          {game.name}
        </option>
      ))}
    </select>
  );
}

/** Campo de categoria com as categorias existentes como sugestão. */
export function CategoryInput({
  id,
  value,
  onChange,
  categories,
  autoFocus,
  onEnter,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  categories: string[];
  autoFocus?: boolean;
  onEnter?: () => void;
}) {
  return (
    <>
      <input
        value={value}
        maxLength={40}
        list={`${id}-list`}
        autoFocus={autoFocus}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && onEnter) {
            event.preventDefault();
            onEnter();
          }
        }}
        placeholder="Sem categoria"
        aria-label="Categoria"
        className={`${field} min-w-0 w-full`}
      />
      <datalist id={`${id}-list`}>
        {categories.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
    </>
  );
}
