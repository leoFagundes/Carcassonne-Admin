"use client";

import type { ReactNode } from "react";
import { LuMapPin, LuX } from "react-icons/lu";
import type { FindHint } from "@/floorplan/publicMap";
import type { CatalogGame, GameLocation } from "@/floorplan/shelves";

function Step({ n, icon, children }: { n: number; icon: ReactNode; children: ReactNode }) {
  return (
    <li className="flex items-start gap-2.5">
      <span className="relative mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-primary-gold/40 bg-primary-gold/10 text-primary-gold">
        {icon}
        <span className="absolute -right-1 -top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-primary-gold text-[8px] font-extrabold text-primary-black">{n}</span>
      </span>
      <span className="min-w-0 pt-0.5 text-xs leading-snug text-primary-gold/75">{children}</span>
    </li>
  );
}

/**
 * O jogo procurado e o caminho até ele, em passos que funcionam no salão de
 * verdade: o armário (e onde fica), a prateleira com a plaquinha e a posição
 * na fileira.
 */
export default function FoundCard({
  game,
  places,
  idx,
  hint,
  onPick,
  onClose,
}: {
  game?: CatalogGame;
  places: GameLocation[];
  idx: number;
  hint: FindHint | null;
  onPick: (i: number) => void;
  onClose: () => void;
}) {
  return (
    <div role="status" className="flex items-start gap-3 rounded-2xl border border-primary-gold/30 bg-secondary-black/85 p-3">
      {game?.image ? (
        <img src={game.image} alt="" className="h-[72px] w-14 shrink-0 rounded-md object-cover shadow-card" />
      ) : (
        <span className="flex h-[72px] w-14 shrink-0 items-center justify-center rounded-md bg-[#3a2a1e] text-primary-gold/60">
          <LuMapPin size={18} />
        </span>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <span className="truncate text-sm font-bold text-primary-gold">{game?.name ?? "Jogo não encontrado"}</span>
        {!game ? (
          <span className="text-xs text-primary-gold/60">Esse jogo não está no acervo agora.</span>
        ) : !hint ? (
          <span className="text-xs leading-snug text-primary-gold/60">Ainda não marcamos o lugar dele no mapa. É só pedir para alguém da equipe!</span>
        ) : (
          <>
            <ol className="flex flex-col gap-1.5">
              <Step n={1} icon={<LuMapPin size={12} />}>
                Vá até o <strong className="text-primary-gold">{hint.shelfName}</strong>
                {hint.where && <> · {hint.where}</>}
              </Step>
            </ol>
            {places.length > 1 && (
              <span className="flex flex-wrap items-center gap-1">
                <span className="text-[11px] text-primary-gold/50">Tem em {places.length} lugares:</span>
                {places.map((p, i) => (
                  <button
                    key={`${p.shelfId}/${p.slotId}`}
                    type="button"
                    onClick={() => onPick(i)}
                    aria-pressed={i === idx}
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                      i === idx ? "border-primary-gold/60 bg-primary-gold/15 text-primary-gold" : "border-primary-gold/20 text-primary-gold/70 hover:border-primary-gold/50"
                    }`}
                  >
                    {p.shelfName} · {p.slotName}
                  </button>
                ))}
              </span>
            )}
          </>
        )}
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label="Fechar a busca"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-primary-gold/20 text-primary-gold/60 transition-colors hover:text-primary-gold"
      >
        <LuX size={15} />
      </button>
    </div>
  );
}
