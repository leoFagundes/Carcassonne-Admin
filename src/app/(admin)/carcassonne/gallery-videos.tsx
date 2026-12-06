"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  LuChevronDown,
  LuChevronUp,
  LuEllipsisVertical,
  LuEye,
  LuFilm,
  LuImage,
  LuImageOff,
  LuLink,
  LuLink2Off,
  LuPencil,
  LuPlay,
  LuSearch,
  LuShuffle,
  LuTag,
  LuTrash2,
  LuUpload,
  LuX,
} from "react-icons/lu";
import RentalGameRepository from "@/services/repositories/RentalGameRepository";
import RentalConfigRepository from "@/services/repositories/RentalConfigRepository";
import { rentalApi } from "@/services/rentalApi";
import { useAlert } from "@/contexts/alertProvider";
import type { RentalVideoPack } from "@/types";
import { formatBytes, titleFromFile, videoFileProblem } from "@/rental/videos";
import { sanitizeVideoPack, sanitizeVideoSettings } from "@/rental/videoPack";
import {
  UploadProgress,
  VideoThumb,
  formatDuration,
  formatVideoDay,
  setVideoThumbnail,
  clearVideoThumbnail,
  uploadVideo,
  useVideoLibrary,
  videosOfGame,
  type LibraryVideo,
} from "@/app/(admin)/aluguel-admin/videoLibrary";
import VideoPackPrice, { packBadgeText } from "@/app/(admin)/aluguel-admin/videoPackPrice";
import VideoShareLinks from "./video-share-links";

type Game = { id: string; name: string; image?: string; videoPack?: RentalVideoPack };
type Filter = "all" | "games" | "loose";

const field =
  "h-9 rounded-lg border border-primary-gold/20 bg-primary-black px-2.5 text-sm text-primary-gold outline-none placeholder:text-primary-gold/30 focus:border-primary-gold/50";
const menuItem = "flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-primary-gold/85 hover:bg-primary-gold/10 cursor-pointer disabled:opacity-40";

function GameSelect({ games, value, onChange, label }: { games: Game[]; value: string; onChange: (gameId: string) => void; label: string }) {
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

/** Um vídeo: miniatura que toca ao clicar, dados e o menu de ações. */
function VideoCard({
  video,
  index,
  total,
  games,
  onMove,
}: {
  video: LibraryVideo;
  /** Posição no jogo (0 = primeiro); undefined fora de jogo. */
  index?: number;
  total: number;
  games: Game[];
  onMove?: (delta: number) => void;
}) {
  const { addAlert } = useAlert();
  const [playing, setPlaying] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [mode, setMode] = useState<"rename" | "move" | "share" | "delete" | null>(null);
  const [title, setTitle] = useState(video.title);
  const [target, setTarget] = useState(video.gameId ?? "");
  const [busy, setBusy] = useState(false);
  const thumbInput = useRef<HTMLInputElement>(null);

  const run = async (action: () => Promise<{ ok: boolean; message?: string }>, success: string) => {
    setBusy(true);
    const result = await action();
    setBusy(false);
    addAlert(result.ok ? success : (result.message ?? "Não foi possível concluir. Tente novamente."));
    return result.ok;
  };

  const play = async () => {
    if (playing) return setPlaying(null);
    setBusy(true);
    const result = await rentalApi.previewVideo(video.id);
    setBusy(false);
    if (result.ok) setPlaying(result.data.url);
    else addAlert(result.message);
  };

  const changeThumb = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    const result = await setVideoThumbnail(video.id, file);
    setBusy(false);
    addAlert(result.ok ? "Miniatura trocada!" : result.message);
  };

  const resetThumb = async () => {
    setMenu(false);
    setBusy(true);
    const result = await clearVideoThumbnail(video.id);
    setBusy(false);
    addAlert(result.ok ? (video.frameUrl ? "Voltou a imagem do próprio vídeo." : "Miniatura tirada.") : result.message);
  };

  const pick = (next: typeof mode) => {
    setMenu(false);
    setMode(next);
  };

  return (
    <li className="flex flex-col gap-2 rounded-xl border border-primary-gold/15 bg-primary-black/30 p-2.5">
      <div className="relative">
        {playing ? (
          <div className="relative">
            <video src={playing} controls autoPlay playsInline className="aspect-video w-full rounded-lg bg-black" />
            <button type="button" onClick={() => setPlaying(null)} aria-label="Fechar o vídeo" className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/70 text-white/80 hover:text-white cursor-pointer">
              <LuX size={14} />
            </button>
          </div>
        ) : (
          <button type="button" onClick={() => void play()} disabled={busy} aria-label={`Assistir ${video.title}`} className="group relative block w-full cursor-pointer">
            <VideoThumb video={video} />
            <span className="absolute inset-0 flex items-center justify-center rounded-lg bg-black/0 transition-colors group-hover:bg-black/35">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-black/60 text-white opacity-80 transition-opacity group-hover:opacity-100">
                <LuPlay size={18} />
              </span>
            </span>
            {index !== undefined && (
              <span className="absolute left-1.5 top-1.5 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-bold text-primary-gold">{index + 1}</span>
            )}
          </button>
        )}
      </div>

      <div className="flex items-start gap-1.5">
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-semibold text-primary-gold" title={video.title}>
            {video.title}
          </span>
          <span className="flex flex-wrap items-center gap-x-2 text-[11px] text-primary-gold/45">
            {video.durationSec ? <span>{formatDuration(video.durationSec)}</span> : null}
            <span>{formatBytes(video.size)}</span>
            <span className="flex items-center gap-0.5">
              <LuEye size={11} /> {video.views ?? 0}
            </span>
            <span>{formatVideoDay(video.uploadedAt)}</span>
          </span>
        </span>
        {onMove && (
          <span className="flex shrink-0">
            <button type="button" onClick={() => onMove(-1)} disabled={busy || index === 0} aria-label="Subir na ordem" className="flex h-7 w-6 items-center justify-center text-primary-gold/50 hover:text-primary-gold disabled:opacity-25 cursor-pointer">
              <LuChevronUp size={15} />
            </button>
            <button type="button" onClick={() => onMove(1)} disabled={busy || index === total - 1} aria-label="Descer na ordem" className="flex h-7 w-6 items-center justify-center text-primary-gold/50 hover:text-primary-gold disabled:opacity-25 cursor-pointer">
              <LuChevronDown size={15} />
            </button>
          </span>
        )}
        <span className="relative shrink-0">
          <button type="button" onClick={() => setMenu((v) => !v)} aria-label="Mais ações" aria-expanded={menu} className="flex h-7 w-7 items-center justify-center rounded-lg text-primary-gold/60 hover:bg-primary-gold/10 hover:text-primary-gold cursor-pointer">
            <LuEllipsisVertical size={15} />
          </button>
          {menu && (
            <>
              <button type="button" aria-label="Fechar o menu" className="fixed inset-0 z-10 cursor-default" onClick={() => setMenu(false)} />
              <div role="menu" className="absolute right-0 top-8 z-20 w-52 overflow-hidden rounded-xl border border-primary-gold/20 bg-[#1b1916] py-1 shadow-[0_12px_30px_rgba(0,0,0,0.6)]">
                <button type="button" role="menuitem" className={menuItem} onClick={() => pick("rename")}>
                  <LuPencil size={13} /> Renomear
                </button>
                <button type="button" role="menuitem" className={menuItem} onClick={() => (setMenu(false), thumbInput.current?.click())}>
                  <LuImage size={13} /> {video.thumbnailUrl ? "Trocar miniatura" : "Escolher miniatura"}
                </button>
                {video.thumbnailUrl && (
                  <button type="button" role="menuitem" className={menuItem} onClick={() => void resetThumb()}>
                    <LuImageOff size={13} /> {video.frameUrl ? "Usar a imagem do vídeo" : "Tirar miniatura"}
                  </button>
                )}
                <button type="button" role="menuitem" className={menuItem} onClick={() => pick("move")}>
                  <LuShuffle size={13} /> {video.gameId ? "Mudar de jogo" : "Pôr num jogo"}
                </button>
                {video.gameId && (
                  <button type="button" role="menuitem" className={menuItem} onClick={() => (setMenu(false), void run(() => rentalApi.moveVideo(video.id, null), "Vídeo foi para Outros vídeos."))}>
                    <LuLink2Off size={13} /> Tirar do jogo
                  </button>
                )}
                <button type="button" role="menuitem" className={menuItem} onClick={() => pick("share")}>
                  <LuLink size={13} /> Link especial (grátis)
                </button>
                <button type="button" role="menuitem" className={`${menuItem} !text-invalid-color/90`} onClick={() => pick("delete")}>
                  <LuTrash2 size={13} /> Apagar
                </button>
              </div>
            </>
          )}
        </span>
      </div>

      <input
        ref={thumbInput}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => {
          void changeThumb(event.target.files?.[0]);
          event.target.value = "";
        }}
      />

      {mode === "rename" && (
        <form
          className="flex items-center gap-1.5"
          onSubmit={async (event) => {
            event.preventDefault();
            if (await run(() => rentalApi.updateVideo(video.id, { title }), "Título salvo.")) setMode(null);
          }}
        >
          <input value={title} maxLength={80} onChange={(event) => setTitle(event.target.value)} aria-label="Título do vídeo" autoFocus className={`${field} min-w-0 flex-1`} />
          <button type="submit" disabled={busy} className="h-9 rounded-lg bg-primary-gold px-3 text-xs font-semibold text-primary-black disabled:opacity-50 cursor-pointer">
            Salvar
          </button>
          <button type="button" onClick={() => (setMode(null), setTitle(video.title))} aria-label="Cancelar" className="flex h-9 w-9 items-center justify-center text-primary-gold/55 hover:text-primary-gold cursor-pointer">
            <LuX size={15} />
          </button>
        </form>
      )}
      {mode === "move" && (
        <div className="flex flex-wrap items-center gap-1.5">
          <GameSelect games={games} value={target} onChange={setTarget} label="Para qual jogo" />
          <button
            type="button"
            disabled={busy || target === (video.gameId ?? "")}
            onClick={async () => {
              if (await run(() => rentalApi.moveVideo(video.id, target || null), target ? "Vídeo mudou de jogo." : "Vídeo foi para Outros vídeos.")) setMode(null);
            }}
            className="h-9 rounded-lg bg-primary-gold px-3 text-xs font-semibold text-primary-black disabled:opacity-50 cursor-pointer"
          >
            Mover
          </button>
          <button type="button" onClick={() => setMode(null)} className="px-1 text-xs text-primary-gold/55 hover:text-primary-gold cursor-pointer">
            Cancelar
          </button>
        </div>
      )}
      {mode === "share" && <VideoShareLinks videoId={video.id} title={video.title} onClose={() => setMode(null)} />}
      {mode === "delete" && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-invalid-color/10 p-2 text-xs text-primary-gold/80">
          Apagar de vez “{video.title}”?{video.gameId ? " O jogo fica sem ele." : ""}
          <button type="button" disabled={busy} onClick={() => void run(() => rentalApi.deleteVideo(video.id), "Vídeo apagado.")} className="rounded-lg bg-invalid-color/90 px-3 py-1.5 font-semibold text-primary-white hover:bg-invalid-color disabled:opacity-50 cursor-pointer">
            Apagar
          </button>
          <button type="button" onClick={() => setMode(null)} className="px-1 hover:text-primary-gold cursor-pointer">
            Não
          </button>
        </div>
      )}
    </li>
  );
}

/** Bloco de um jogo: nome, preço do pacote (com ajuste) e os vídeos em ordem. */
function GameGroup({ game, videos, games, defaultPrice }: { game: Game; videos: LibraryVideo[]; games: Game[]; defaultPrice: number }) {
  const { addAlert } = useAlert();
  const [editingPrice, setEditingPrice] = useState(false);
  const [pack, setPack] = useState<RentalVideoPack>(() => sanitizeVideoPack(game.videoPack));

  const move = async (index: number, delta: number) => {
    const ids = videos.map((v) => v.id);
    const [id] = ids.splice(index, 1);
    ids.splice(index + delta, 0, id);
    const result = await rentalApi.reorderVideos(game.id, ids);
    if (!result.ok) addAlert(result.message);
  };

  const savePrice = async () => {
    const ok = await RentalGameRepository.update(game.id, { videoPack: sanitizeVideoPack(pack) });
    addAlert(ok ? "Preço do pacote salvo." : "Não foi possível salvar o preço. Tente novamente.");
    if (ok) setEditingPrice(false);
  };

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-primary-gold/15 bg-secondary-black/40 p-3.5">
      <header className="flex flex-wrap items-center gap-2.5">
        {game.image ? (
           
          <img src={game.image} alt="" className="h-9 w-9 shrink-0 rounded-lg object-cover" />
        ) : (
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-gold/10 text-primary-gold/60">
            <LuFilm size={16} />
          </span>
        )}
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-semibold text-primary-gold">{game.name}</span>
          <span className="text-[11px] text-primary-gold/50">
            {videos.length === 1 ? "1 vídeo" : `${videos.length} vídeos`} · o cliente vê nesta ordem
          </span>
        </span>
        <button
          type="button"
          onClick={() => setEditingPrice((v) => !v)}
          title="Preço do pacote de vídeos deste jogo"
          className="flex items-center gap-1.5 rounded-full border border-primary-gold/30 px-3 py-1 text-[11px] font-semibold text-primary-gold hover:bg-primary-gold/10 cursor-pointer"
        >
          <LuTag size={12} /> {packBadgeText(game.videoPack, defaultPrice)}
        </button>
      </header>

      {editingPrice && (
        <div className="flex flex-col gap-2 rounded-xl bg-primary-black/40 p-3">
          <VideoPackPrice value={pack} onChange={setPack} defaultPrice={defaultPrice} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => (setEditingPrice(false), setPack(sanitizeVideoPack(game.videoPack)))} className="px-3 text-xs text-primary-gold/60 hover:text-primary-gold cursor-pointer">
              Cancelar
            </button>
            <button type="button" onClick={() => void savePrice()} className="h-8 rounded-lg bg-primary-gold px-3 text-xs font-semibold text-primary-black cursor-pointer">
              Salvar preço
            </button>
          </div>
        </div>
      )}

      <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
        {videos.map((video, index) => (
          <VideoCard key={video.id} video={video} index={index} total={videos.length} games={games} onMove={(delta) => void move(index, delta)} />
        ))}
      </ul>
    </section>
  );
}

/**
 * Configurações → Galeria → Vídeos: vídeos de como jogar agrupados por jogo
 * (com o preço do pacote) e "Outros vídeos", sem jogo (ex.: explicação do sistema).
 */
export default function GalleryVideos() {
  const { addAlert } = useAlert();
  const videos = useVideoLibrary();
  const [games, setGames] = useState<Game[]>([]);
  const [defaultPrice, setDefaultPrice] = useState(0);
  useEffect(
    () =>
      RentalGameRepository.subscribeToAll((list) =>
        setGames(list.map((g) => ({ id: g.id, name: g.name, image: g.image, videoPack: g.videoPack })).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))),
      ),
    [],
  );
  useEffect(() => RentalConfigRepository.subscribeSettings((s) => setDefaultPrice(sanitizeVideoSettings(s.videos).defaultPrice)), []);

  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [gameId, setGameId] = useState("");
  const [progress, setProgress] = useState<number | null>(null);

  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const words = query.toLowerCase().trim();
  const matches = (video: LibraryVideo, gameName = "") => !words || `${video.title} ${gameName}`.toLowerCase().includes(words);

  const groups = useMemo(() => {
    const all = videos ?? [];
    return games
      .map((game) => ({ game, videos: videosOfGame(all, game.id) }))
      .filter((group) => group.videos.length > 0)
      .map((group) => ({ ...group, shown: group.videos.filter((v) => matches(v, group.game.name)) }))
      .filter((group) => group.shown.length > 0);
     
  }, [videos, games, words]);
  const knownGames = new Set(games.map((g) => g.id));
  const loose = (videos ?? [])
    .filter((video) => !video.gameId || !knownGames.has(video.gameId))
    .filter((video) => matches(video))
    .sort((a, b) => b.uploadedAt - a.uploadedAt);

  const send = async () => {
    if (!file) return;
    setProgress(0);
    const result = await uploadVideo(file, setProgress, { title, ...(gameId ? { gameId } : {}) });
    setProgress(null);
    if (!result.ok) return addAlert(result.message);
    addAlert(gameId ? `Vídeo enviado para ${games.find((g) => g.id === gameId)?.name ?? "o jogo"}.` : "Vídeo enviado para Outros vídeos.");
    setFile(null);
    setTitle("");
    setGameId("");
  };

  const total = videos?.length ?? 0;
  const inGames = (videos ?? []).filter((v) => v.gameId && knownGames.has(v.gameId)).length;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs leading-relaxed text-primary-gold/55">
        Vídeos de como jogar, agrupados por jogo. O cliente recebe todos os vídeos de um jogo juntos (grátis ou pelo preço do
        pacote, no selo ao lado do nome) e assiste enquanto o jogo estiver com ele. Em <strong>Outros vídeos</strong> ficam
        os que não são de um jogo (ex.: explicação do sistema), para mandar por link especial.
      </p>

      {/* Enviar */}
      <div className="flex flex-col gap-3 rounded-xl border border-primary-gold/20 bg-secondary-black/40 p-3.5">
        <input
          ref={inputRef}
          type="file"
          accept="video/mp4,video/webm,video/quicktime,.mp4,.mov,.webm"
          className="hidden"
          onChange={(event) => {
            const chosen = event.target.files?.[0];
            event.target.value = "";
            if (!chosen) return;
            const problem = videoFileProblem(chosen);
            if (problem) return addAlert(problem);
            setFile(chosen);
            setTitle(titleFromFile(chosen.name));
          }}
        />
        {progress !== null ? (
          <UploadProgress percent={progress} />
        ) : file ? (
          <div className="flex flex-col gap-2.5">
            <span className="text-xs text-primary-gold/60">
              <span className="font-medium text-primary-gold/90">{file.name}</span> · {formatBytes(file.size)} · a miniatura sai de um quadro do vídeo (dá para trocar depois)
            </span>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="flex flex-col gap-1">
                <span className="text-[10.5px] uppercase tracking-wider text-primary-gold/45">Título</span>
                <input value={title} maxLength={80} onChange={(event) => setTitle(event.target.value)} className={field} />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[10.5px] uppercase tracking-wider text-primary-gold/45">Jogo</span>
                <GameSelect games={games} value={gameId} onChange={setGameId} label="Jogo do vídeo" />
              </label>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button type="button" onClick={() => setFile(null)} className="px-3 py-2 text-xs text-primary-gold/60 hover:text-primary-gold cursor-pointer">
                Cancelar
              </button>
              <button type="button" onClick={() => void send()} className="flex items-center gap-1.5 rounded-lg bg-primary-gold px-4 py-2 text-xs font-semibold text-primary-black hover:brightness-110 cursor-pointer">
                <LuUpload size={14} /> Enviar vídeo
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="flex h-16 flex-col items-center justify-center gap-0.5 rounded-lg border border-dashed border-primary-gold/30 text-primary-gold/75 transition-colors hover:border-primary-gold/60 hover:bg-primary-gold/[0.04] hover:text-primary-gold cursor-pointer"
          >
            <span className="flex items-center gap-1.5 text-sm font-semibold">
              <LuUpload size={15} /> Enviar vídeo
            </span>
            <span className="text-[10.5px] text-primary-gold/45">MP4 (ou MOV/WebM), até 500 MB. Dica: 720p deixa leve no celular.</span>
          </button>
        )}
      </div>

      {/* Filtros */}
      <div className="flex flex-wrap items-center gap-2">
        <div role="radiogroup" aria-label="Mostrar" className="flex gap-1">
          {(
            [
              ["all", "Todos", total],
              ["games", "Por jogo", inGames],
              ["loose", "Outros vídeos", total - inGames],
            ] as const
          ).map(([value, label, count]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={filter === value}
              onClick={() => setFilter(value)}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                filter === value ? "border-primary-gold bg-primary-gold text-primary-black" : "border-primary-gold/20 text-primary-gold/60 hover:text-primary-gold"
              }`}
            >
              {label} <span className="opacity-60">{count}</span>
            </button>
          ))}
        </div>
        <div className="relative min-w-[160px] flex-1">
          <LuSearch size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-primary-gold/40" />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar por título ou jogo" aria-label="Buscar vídeo" className={`${field} w-full pl-8`} />
        </div>
      </div>

      {videos === null ? (
        <span className="text-xs text-primary-gold/45">Carregando os vídeos…</span>
      ) : total === 0 ? (
        <p className="rounded-xl border border-dashed border-primary-gold/15 px-3 py-6 text-center text-xs text-primary-gold/45">
          Nenhum vídeo ainda. Envie o primeiro aqui em cima ou pelo cadastro de um jogo.
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {filter !== "loose" &&
            groups.map(({ game, videos: list, shown }) => (
              <GameGroup key={game.id} game={game} videos={words ? shown : list} games={games} defaultPrice={defaultPrice} />
            ))}
          {filter !== "games" && loose.length > 0 && (
            <section className="flex flex-col gap-3 rounded-2xl border border-dashed border-primary-gold/20 bg-secondary-black/30 p-3.5">
              <header className="flex flex-col">
                <span className="text-sm font-semibold text-primary-gold">Outros vídeos (sem jogo)</span>
                <span className="text-[11px] text-primary-gold/50">Não aparecem para quem aluga. Mande por link especial ou ponha num jogo pelo menu ⋮.</span>
              </header>
              <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
                {loose.map((video) => (
                  <VideoCard key={video.id} video={video} total={loose.length} games={games} />
                ))}
              </ul>
            </section>
          )}
          {((filter === "games" && groups.length === 0) || (filter === "loose" && loose.length === 0) || (filter === "all" && groups.length === 0 && loose.length === 0)) && (
            <p className="text-center text-xs text-primary-gold/45">Nenhum vídeo com esse filtro.</p>
          )}
        </div>
      )}
    </div>
  );
}
