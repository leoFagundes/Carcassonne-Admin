"use client";

import { useState } from "react";
import { LuCheck, LuCirclePlay, LuFilm, LuX } from "react-icons/lu";
import { useBackToClose } from "@/components/useBackToClose";
import type { RentalGameType, RentalSettingsType } from "@/types";
import { formatBRL } from "@/rental/money";
import { gameHasVideos, packPrice } from "@/rental/videoPack";

type GamePick = Pick<RentalGameType, "name" | "videoCount" | "hasVideo" | "videoPack" | "videoPreview"> & { id: string };
type Settings = Pick<RentalSettingsType, "videos"> | null | undefined;

const count = (game: GamePick) => game.videoCount ?? game.videoPreview?.length ?? (game.hasVideo ? 1 : 0);
const videosWord = (n: number) => (n === 1 ? "o vídeo" : `os ${n} vídeos`);

/** Miniaturas pequenas dos vídeos do pacote (só imagem: nada toca antes de comprar). */
export function VideoThumbs({ game, max = 3 }: { game: Pick<RentalGameType, "videoPreview">; max?: number }) {
  const list = (game.videoPreview ?? []).slice(0, max);
  if (!list.length) return null;
  return (
    <span className="flex -space-x-2">
      {list.map((video, i) => (
        <span key={i} className="relative block h-8 w-12 overflow-hidden rounded-md border border-primary-black bg-primary-black" title={video.title}>
          {video.thumbnailUrl ? (
             
            <img src={video.thumbnailUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            <span className="flex h-full w-full items-center justify-center text-primary-gold/40">
              <LuFilm size={12} />
            </span>
          )}
        </span>
      ))}
    </span>
  );
}

/**
 * Vídeos de como jogar num jogo do pedido: grátis → "inclusos"; pagos →
 * caixa para marcar (nada vem marcado), com o preço e quando liberam.
 */
export function VideoAddon({
  game,
  settings,
  chosen,
  onToggle,
}: {
  game: GamePick;
  settings: Settings;
  chosen: boolean;
  onToggle: (on: boolean) => void;
}) {
  if (!gameHasVideos(game)) return null;
  const n = count(game);
  const price = packPrice(game, settings);
  const titles = (game.videoPreview ?? []).map((v) => v.title).join(" · ");

  if (price === 0) {
    return (
      <div className="flex items-center gap-2.5 rounded-lg border border-emerald-400/25 bg-emerald-400/[0.06] px-3 py-2">
        <VideoThumbs game={game} />
        <span className="flex min-w-0 flex-col leading-snug">
          <span className="flex items-center gap-1 text-xs font-semibold text-emerald-200">
            <LuCheck size={13} /> {n === 1 ? "Vídeo de como jogar incluso" : `${n} vídeos de como jogar inclusos`}
          </span>
          <span className="truncate text-[11px] text-primary-gold/55">Grátis com o aluguel · até a devolução{titles ? ` · ${titles}` : ""}</span>
        </span>
      </div>
    );
  }

  return (
    <label
      className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 transition-colors ${
        chosen ? "border-primary-gold/60 bg-primary-gold/[0.09]" : "border-primary-gold/20 hover:border-primary-gold/45"
      }`}
    >
      <input type="checkbox" checked={chosen} onChange={(event) => onToggle(event.target.checked)} className="peer sr-only" />
      <span
        aria-hidden="true"
        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 peer-focus-visible:ring-2 peer-focus-visible:ring-primary-gold/60 ${
          chosen ? "border-primary-gold bg-primary-gold text-primary-black" : "border-primary-gold/45"
        }`}
      >
        {chosen && <LuCheck size={13} strokeWidth={3} />}
      </span>
      <span className="flex min-w-0 flex-1 flex-col leading-snug">
        <span className="text-xs font-semibold text-primary-gold">
          Adicionar {videosWord(n)} de como jogar · +{formatBRL(price)}
        </span>
        <span className="truncate text-[11px] text-primary-gold/55">
          Liberados da confirmação até a devolução{titles ? ` · ${titles}` : ""}
        </span>
      </span>
      <VideoThumbs game={game} max={2} />
    </label>
  );
}

/**
 * Aviso antes de pagar: oferece os pacotes pagos que o cliente não marcou.
 * Nada vem marcado; "Continuar sem" segue para o pagamento.
 */
export function VideoOfferDialog({
  games,
  settings,
  onConfirm,
  onClose,
}: {
  games: GamePick[];
  settings: Settings;
  /** Jogos escolhidos no aviso (pode ser vazio = continuar sem). */
  onConfirm: (gameIds: string[]) => void;
  onClose: () => void;
}) {
  useBackToClose(true, onClose);
  const [picked, setPicked] = useState<string[]>([]);
  const sum = games.filter((g) => picked.includes(g.id)).reduce((acc, g) => acc + packPrice(g, settings), 0);
  const toggle = (id: string) => setPicked((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));

  return (
    <div role="dialog" aria-modal="true" aria-label="Vídeos de como jogar" className="fixed inset-0 z-[9990] flex items-end justify-center bg-black/70 p-3 backdrop-blur-sm sm:items-center" onClick={onClose}>
      <div onClick={(event) => event.stopPropagation()} className="flex w-full max-w-md flex-col gap-3 rounded-2xl border border-primary-gold/25 bg-[#1b1916] p-4 shadow-[0_20px_50px_rgba(0,0,0,0.7)]">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-gold/10 text-primary-gold">
            <LuCirclePlay size={20} />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-base font-semibold text-primary-gold">Quer aprender a jogar com vídeo?</span>
            <span className="text-xs leading-relaxed text-primary-gold/60">
              Vídeos feitos pela equipe do Carcassonne explicando o jogo. Ficam liberados da confirmação até a devolução.
            </span>
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-primary-gold/50 hover:text-primary-gold cursor-pointer">
            <LuX size={16} />
          </button>
        </div>

        <ul className="flex flex-col gap-2">
          {games.map((game) => {
            const on = picked.includes(game.id);
            const n = count(game);
            return (
              <li key={game.id}>
                <label className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 ${on ? "border-primary-gold/60 bg-primary-gold/[0.09]" : "border-primary-gold/20"}`}>
                  <input type="checkbox" checked={on} onChange={() => toggle(game.id)} className="peer sr-only" />
                  <span aria-hidden="true" className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 ${on ? "border-primary-gold bg-primary-gold text-primary-black" : "border-primary-gold/45"}`}>
                    {on && <LuCheck size={13} strokeWidth={3} />}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col leading-snug">
                    <span className="truncate text-sm font-medium text-primary-gold">{game.name}</span>
                    <span className="text-[11px] text-primary-gold/55">{n === 1 ? "1 vídeo" : `${n} vídeos`}</span>
                  </span>
                  <VideoThumbs game={game} max={2} />
                  <span className="shrink-0 text-sm font-semibold text-primary-gold">+{formatBRL(packPrice(game, settings))}</span>
                </label>
              </li>
            );
          })}
        </ul>
        {games.length > 1 && (
          <button type="button" onClick={() => setPicked(picked.length === games.length ? [] : games.map((g) => g.id))} className="self-start text-xs text-primary-gold/60 underline underline-offset-2 hover:text-primary-gold cursor-pointer">
            {picked.length === games.length ? "Desmarcar todos" : "Marcar todos"}
          </button>
        )}

        <div className="flex flex-col gap-2 pt-1">
          <button
            type="button"
            disabled={picked.length === 0}
            onClick={() => onConfirm(picked)}
            className="rounded-xl bg-primary-gold px-4 py-2.5 text-sm font-semibold text-primary-black hover:brightness-110 disabled:opacity-40 cursor-pointer"
          >
            {picked.length ? `Adicionar e continuar (+${formatBRL(sum)})` : "Marque os vídeos que quer"}
          </button>
          <button type="button" onClick={() => onConfirm([])} className="rounded-xl border border-primary-gold/25 px-4 py-2.5 text-sm text-primary-gold/80 hover:border-primary-gold/50 hover:text-primary-gold cursor-pointer">
            Continuar sem os vídeos
          </button>
        </div>
      </div>
    </div>
  );
}
