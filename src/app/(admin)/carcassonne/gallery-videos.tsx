"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { LuCheck, LuCirclePlay, LuEye, LuFilm, LuLink, LuLink2, LuLink2Off, LuPencil, LuSearch, LuTrash2, LuUpload, LuX } from "react-icons/lu";
import VideoShareLinks from "./video-share-links";
import RentalGameRepository from "@/services/repositories/RentalGameRepository";
import { rentalApi } from "@/services/rentalApi";
import { useAlert } from "@/contexts/alertProvider";
import { formatBytes, titleFromFile, videoFileProblem } from "@/rental/videos";
import {
  UploadProgress,
  formatVideoDay,
  uploadVideo,
  useVideoLibrary,
  type LibraryVideo,
} from "@/app/(admin)/aluguel-admin/videoLibrary";

type Game = { id: string; name: string; videoId?: string };
type Filter = "all" | "linked" | "loose";

const field =
  "h-9 rounded-lg border border-primary-gold/20 bg-primary-black px-2.5 text-sm text-primary-gold outline-none placeholder:text-primary-gold/30 focus:border-primary-gold/50";
const smallBtn =
  "flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition-colors disabled:opacity-50 cursor-pointer";

function GameSelect({
  games,
  value,
  onChange,
  exceptVideo,
  label,
}: {
  games: Game[];
  value: string;
  onChange: (gameId: string) => void;
  exceptVideo?: string;
  label: string;
}) {
  return (
    <select value={value} onChange={(event) => onChange(event.target.value)} aria-label={label} className={`${field} min-w-0 cursor-pointer`}>
      <option value="" className="bg-primary-black">
        Sem jogo (avulso)
      </option>
      {games.map((game) => (
        <option key={game.id} value={game.id} className="bg-primary-black">
          {game.name}
          {game.videoId && game.videoId !== exceptVideo ? " (troca o vídeo atual)" : ""}
        </option>
      ))}
    </select>
  );
}

function VideoCard({ video, games, gameName }: { video: LibraryVideo; games: Game[]; gameName?: string }) {
  const { addAlert } = useAlert();
  const [preview, setPreview] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(video.title);
  const [linking, setLinking] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [target, setTarget] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  const run = async (action: () => Promise<{ ok: boolean; message?: string }>, success: string) => {
    setBusy(true);
    const result = await action();
    setBusy(false);
    addAlert(result.ok ? success : (result.message ?? "Não foi possível concluir. Tente novamente."));
    return result.ok;
  };

  return (
    <li className="flex flex-col gap-2.5 rounded-xl border border-primary-gold/15 bg-primary-black/30 p-3">
      <div className="flex items-start gap-2.5">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary-gold/[0.08] text-primary-gold/70">
          <LuFilm size={15} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          {editing ? (
            <form
              className="flex items-center gap-1.5"
              onSubmit={async (event) => {
                event.preventDefault();
                if (await run(() => rentalApi.renameVideo(video.id, title), "Título salvo.")) setEditing(false);
              }}
            >
              <input value={title} maxLength={80} onChange={(event) => setTitle(event.target.value)} aria-label="Título do vídeo" autoFocus className={`${field} min-w-0 flex-1`} />
              <button type="submit" disabled={busy} aria-label="Salvar título" className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary-gold text-primary-black disabled:opacity-50 cursor-pointer">
                <LuCheck size={15} />
              </button>
              <button type="button" onClick={() => (setEditing(false), setTitle(video.title))} aria-label="Cancelar" className="flex h-9 w-9 items-center justify-center rounded-lg text-primary-gold/55 hover:text-primary-gold cursor-pointer">
                <LuX size={15} />
              </button>
            </form>
          ) : (
            <span className="flex items-center gap-1.5">
              <span className="truncate text-sm font-semibold text-primary-gold">{video.title}</span>
              <button type="button" onClick={() => setEditing(true)} aria-label="Renomear" className="shrink-0 text-primary-gold/40 hover:text-primary-gold cursor-pointer">
                <LuPencil size={12} />
              </button>
            </span>
          )}
          <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-primary-gold/50">
            <span>{formatBytes(video.size)}</span>
            <span>{formatVideoDay(video.uploadedAt)}</span>
            <span className="flex items-center gap-1">
              <LuEye size={12} /> {video.views ?? 0}
            </span>
          </span>
          <span
            className={`w-fit rounded-full border px-2 py-0.5 text-[10.5px] font-semibold ${
              video.gameId ? "border-emerald-400/40 text-emerald-300" : "border-primary-gold/20 text-primary-gold/50"
            }`}
          >
            {video.gameId ? `Em: ${gameName ?? "jogo removido"}` : "Avulso (sem jogo)"}
          </span>
        </div>
      </div>

      {preview && (
        <div className="relative">
          <video src={preview} controls playsInline className="aspect-video w-full rounded-lg bg-black" />
          <button type="button" onClick={() => setPreview(null)} aria-label="Fechar a prévia" className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/70 text-white/80 hover:text-white cursor-pointer">
            <LuX size={14} />
          </button>
        </div>
      )}

      {sharing && <VideoShareLinks videoId={video.id} title={video.title} onClose={() => setSharing(false)} />}

      {linking && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg bg-primary-gold/[0.05] p-2">
          <GameSelect games={games} value={target} onChange={setTarget} exceptVideo={video.id} label="Ligar a qual jogo" />
          <button
            type="button"
            disabled={busy || !target}
            onClick={async () => {
              if (await run(() => rentalApi.linkVideo(video.id, target), "Vídeo ligado ao jogo.")) setLinking(false);
            }}
            className={`${smallBtn} border-primary-gold bg-primary-gold font-semibold text-primary-black`}
          >
            Ligar
          </button>
          <button type="button" onClick={() => setLinking(false)} className="px-1 text-xs text-primary-gold/55 hover:text-primary-gold cursor-pointer">
            Cancelar
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {!preview && (
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const result = await rentalApi.previewVideo(video.id);
              setBusy(false);
              if (result.ok) setPreview(result.data.url);
              else addAlert(result.message);
            }}
            className={`${smallBtn} border-primary-gold/30 font-semibold text-primary-gold hover:bg-primary-gold/5`}
          >
            <LuCirclePlay size={14} /> Assistir
          </button>
        )}
        {!sharing && (
          <button type="button" disabled={busy} onClick={() => setSharing(true)} className={`${smallBtn} border-primary-gold/20 text-primary-gold/80 hover:border-primary-gold/45 hover:text-primary-gold`}>
            <LuLink size={13} /> Link especial
          </button>
        )}
        {!linking && (
          <button type="button" disabled={busy} onClick={() => setLinking(true)} className={`${smallBtn} border-primary-gold/20 text-primary-gold/80 hover:border-primary-gold/45 hover:text-primary-gold`}>
            <LuLink2 size={13} /> {video.gameId ? "Trocar de jogo" : "Ligar a um jogo"}
          </button>
        )}
        {video.gameId && (
          <button type="button" disabled={busy} onClick={() => void run(() => rentalApi.unlinkVideo(video.id), "Vídeo desvinculado (continua aqui).")} className={`${smallBtn} border-transparent text-primary-gold/55 hover:text-primary-gold`}>
            <LuLink2Off size={13} /> Desvincular
          </button>
        )}
        {confirmDelete ? (
          <span className="flex flex-wrap items-center gap-2 text-xs text-primary-gold/70">
            {video.gameId ? `Apagar? ${gameName ?? "O jogo"} fica sem vídeo.` : "Apagar de vez?"}
            <button type="button" disabled={busy} onClick={() => void run(() => rentalApi.deleteVideo(video.id), "Vídeo apagado.")} className="rounded-lg bg-invalid-color/90 px-3 py-1.5 font-semibold text-primary-white hover:bg-invalid-color disabled:opacity-50 cursor-pointer">
              Apagar
            </button>
            <button type="button" onClick={() => setConfirmDelete(false)} className="px-1 hover:text-primary-gold cursor-pointer">
              Não
            </button>
          </span>
        ) : (
          <button type="button" disabled={busy} onClick={() => setConfirmDelete(true)} className={`${smallBtn} ml-auto border-transparent text-primary-gold/45 hover:text-invalid-color`}>
            <LuTrash2 size={13} /> Apagar
          </button>
        )}
      </div>
    </li>
  );
}

/** Configurações → Galeria → Vídeos: todos os vídeos de como jogar, ligados a jogos ou avulsos. */
export default function GalleryVideos() {
  const { addAlert } = useAlert();
  const videos = useVideoLibrary();
  const [games, setGames] = useState<Game[]>([]);
  useEffect(
    () =>
      RentalGameRepository.subscribeToAll((list) =>
        setGames(list.map((g) => ({ id: g.id, name: g.name, videoId: g.videoId })).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))),
      ),
    [],
  );
  const gameNames = useMemo(() => new Map(games.map((g) => [g.id, g.name])), [games]);

  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [gameId, setGameId] = useState("");
  const [progress, setProgress] = useState<number | null>(null);

  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const list = (videos ?? []).filter((video) => {
    if (filter === "linked" && !video.gameId) return false;
    if (filter === "loose" && video.gameId) return false;
    const words = query.toLowerCase().trim();
    return !words || `${video.title} ${gameNames.get(video.gameId ?? "") ?? ""}`.toLowerCase().includes(words);
  });

  const send = async () => {
    if (!file) return;
    setProgress(0);
    const result = await uploadVideo(file, setProgress, { title, ...(gameId ? { gameId } : {}) });
    setProgress(null);
    if (!result.ok) return addAlert(result.message);
    addAlert(gameId ? `Vídeo enviado e ligado a ${gameNames.get(gameId) ?? "o jogo"}.` : "Vídeo enviado para a Galeria.");
    setFile(null);
    setTitle("");
    setGameId("");
  };

  const counts = {
    all: videos?.length ?? 0,
    linked: (videos ?? []).filter((v) => v.gameId).length,
    loose: (videos ?? []).filter((v) => !v.gameId).length,
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs leading-relaxed text-primary-gold/55">
        Vídeos de como jogar do aluguel. Ligado a um jogo, só quem está com aquele jogo alugado assiste (da reserva
        confirmada até a devolução). Avulso, fica guardado aqui até você ligar a um jogo. Cada jogo tem no máximo um vídeo.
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
              <span className="font-medium text-primary-gold/90">{file.name}</span> · {formatBytes(file.size)}
            </span>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="flex flex-col gap-1">
                <span className="text-[10.5px] uppercase tracking-wider text-primary-gold/45">Título</span>
                <input value={title} maxLength={80} onChange={(event) => setTitle(event.target.value)} className={field} />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-[10.5px] uppercase tracking-wider text-primary-gold/45">Ligar a um jogo (opcional)</span>
                <GameSelect games={games} value={gameId} onChange={setGameId} label="Ligar a um jogo" />
              </label>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button type="button" onClick={() => setFile(null)} className="px-3 py-2 text-xs text-primary-gold/60 hover:text-primary-gold cursor-pointer">
                Cancelar
              </button>
              <button type="button" onClick={send} className="flex items-center gap-1.5 rounded-lg bg-primary-gold px-4 py-2 text-xs font-semibold text-primary-black hover:brightness-110 cursor-pointer">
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

      {/* Lista */}
      <div className="flex flex-wrap items-center gap-2">
        <div role="radiogroup" aria-label="Filtrar vídeos" className="flex gap-1">
          {(
            [
              ["all", "Todos"],
              ["linked", "Em jogos"],
              ["loose", "Avulsos"],
            ] as const
          ).map(([value, label]) => (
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
              {label} <span className="opacity-60">{counts[value]}</span>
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
      ) : list.length === 0 ? (
        <p className="rounded-xl border border-dashed border-primary-gold/15 px-3 py-6 text-center text-xs text-primary-gold/45">
          {videos.length === 0 ? "Nenhum vídeo ainda. Envie o primeiro aqui em cima ou pelo cadastro de um jogo." : "Nenhum vídeo com esse filtro."}
        </p>
      ) : (
        <ul className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
          {list.map((video) => (
            <VideoCard key={video.id} video={video} games={games} gameName={video.gameId ? gameNames.get(video.gameId) : undefined} />
          ))}
        </ul>
      )}
    </div>
  );
}
