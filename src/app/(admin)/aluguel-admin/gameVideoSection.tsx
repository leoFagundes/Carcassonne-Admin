"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { LuChevronDown, LuChevronUp, LuImage, LuImageOff, LuLibrary, LuLink2Off, LuUpload, LuX } from "react-icons/lu";
import RentalGameRepository from "@/services/repositories/RentalGameRepository";
import { rentalApi } from "@/services/rentalApi";
import { useAlert } from "@/contexts/alertProvider";
import type { RentalVideoPack } from "@/types";
import { formatBytes, titleFromFile, videoFileProblem } from "@/rental/videos";
import {
  UploadProgress,
  VideoPicker,
  VideoThumb,
  clearVideoThumbnail,
  formatDuration,
  probeVideo,
  setVideoThumbnail,
  thumbnailProblem,
  uploadVideo,
  useVideoLibraryState,
  videosOfGame,
  type LibraryVideo,
} from "./videoLibrary";
import VideoPackPrice from "./videoPackPrice";

/** Escolhas feitas num jogo novo (aplicadas quando o jogo é salvo). */
export type PendingVideo = { kind: "file"; file: File; thumbnail?: File } | { kind: "library"; video: LibraryVideo };

/** Progresso de um envio de vários vídeos. */
export type VideoUploadProgress = {
  percent: number;
  index: number;
  total: number;
  name: string;
};

/** Envia vários arquivos para um jogo, um depois do outro. Devolve o erro, ou null. */
async function sendFiles(
  gameId: string,
  items: { file: File; thumbnail?: File }[],
  onProgress: (progress: VideoUploadProgress) => void,
): Promise<string | null> {
  for (const [i, item] of items.entries()) {
    const result = await uploadVideo(
      item.file,
      (p) =>
        onProgress({
          percent: Math.round(((i + p / 100) / items.length) * 100),
          index: i + 1,
          total: items.length,
          name: item.file.name,
        }),
      { gameId, ...(item.thumbnail ? { thumbnail: item.thumbnail } : {}) },
    );
    if (!result.ok) return `${item.file.name}: ${result.message}`;
  }
  return null;
}

/** Aplica as escolhas de um jogo novo depois de salvo, na ordem da lista. Devolve o erro, ou null. */
export async function applyPendingVideos(
  gameId: string,
  pending: PendingVideo[],
  onProgress: (progress: VideoUploadProgress) => void,
): Promise<string | null> {
  const files = pending.filter((p): p is Extract<PendingVideo, { kind: "file" }> => p.kind === "file");
  let sent = 0;
  for (const item of pending) {
    const error =
      item.kind === "library"
        ? (await rentalApi.moveVideo(item.video.id, gameId)).ok
          ? null
          : `“${item.video.title}” não entrou no jogo.`
        : await sendFiles(gameId, [item], (p) =>
            onProgress({
              ...p,
              percent: Math.round(((sent + p.percent / 100) / files.length) * 100),
              index: sent + 1,
              total: files.length,
            }),
          );
    if (error) return error;
    if (item.kind === "file") sent++;
  }
  return null;
}

const iconBtn =
  "flex h-7 w-7 items-center justify-center rounded-lg text-primary-gold/55 hover:bg-primary-gold/10 hover:text-primary-gold disabled:opacity-25 disabled:pointer-events-none cursor-pointer";
const linkBtn =
  "flex items-center gap-1 text-[11px] text-primary-gold/60 underline-offset-2 hover:text-primary-gold hover:underline disabled:opacity-40 cursor-pointer";
export const VIDEO_ACCEPT = "video/mp4,video/webm,video/quicktime,.mp4,.mov,.webm";

/** Prévia local (imagem do vídeo e duração) de um arquivo ainda não enviado. */
export function useLocalPreviews(files: File[]) {
  const [map, setMap] = useState<Map<File, { url?: string; durationSec?: number }>>(() => new Map());
  useEffect(() => {
    let alive = true;
    for (const file of files) {
      if (map.has(file)) continue;
      setMap((prev) => new Map(prev).set(file, {}));
      void probeVideo(file).then((info) => {
        if (!alive) return;
        setMap((prev) =>
          new Map(prev).set(file, {
            url: info.frame ? URL.createObjectURL(info.frame) : undefined,
            durationSec: info.durationSec,
          }),
        );
      });
    }
    return () => {
      alive = false;
    };
  }, [files]);
  return map;
}

/** Imagem de um arquivo de miniatura escolhido (antes de enviar). */
function useObjectUrl(file?: File) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!file) return setUrl(undefined);
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return url;
}

/**
 * Linha da miniatura: diz qual imagem o cliente vê (a escolhida à mão ou a do
 * próprio vídeo) e deixa escolher, trocar ou voltar para a do vídeo.
 */
function CoverControls({
  custom,
  resetLabel = "Usar a do vídeo",
  disabled,
  onPick,
  onReset,
}: {
  custom: boolean;
  resetLabel?: string;
  disabled?: boolean;
  onPick: (file: File) => void;
  onReset: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-primary-gold/10 pt-1.5 pl-6">
      <span className={`text-[11px] ${custom ? "text-primary-gold/75" : "text-primary-gold/45"}`}>
        Miniatura: {custom ? "imagem escolhida" : "imagem do próprio vídeo"}
      </span>
      <button type="button" className={linkBtn} disabled={disabled} onClick={() => input.current?.click()}>
        <LuImage size={11} /> {custom ? "Trocar" : "Escolher imagem"}
      </button>
      {custom && (
        <button type="button" className={linkBtn} disabled={disabled} onClick={onReset}>
          <LuImageOff size={11} /> {resetLabel}
        </button>
      )}
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onPick(file);
          event.target.value = "";
        }}
      />
    </div>
  );
}

function PendingRow({
  item,
  index,
  total,
  preview,
  onThumbnail,
  onMove,
  onRemove,
}: {
  item: PendingVideo;
  index: number;
  total: number;
  preview?: { url?: string; durationSec?: number };
  onThumbnail: (file: File | undefined) => void;
  onMove: (delta: number) => void;
  onRemove: () => void;
}) {
  const custom = useObjectUrl(item.kind === "file" ? item.thumbnail : undefined);
  const video =
    item.kind === "library"
      ? item.video
      : {
          title: titleFromFile(item.file.name),
          thumbnailUrl: custom,
          frameUrl: preview?.url,
          durationSec: preview?.durationSec,
        };
  return (
    <li className="flex flex-col gap-1.5 rounded-lg border border-primary-gold/10 bg-primary-black/30 p-2">
      <div className="flex items-center gap-2.5">
        <span className="w-4 shrink-0 text-center text-[11px] tabular-nums text-primary-gold/40">{index + 1}</span>
        <VideoThumb video={video} className="!w-20 shrink-0 sm:!w-24" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-sm text-primary-gold/90">{video.title}</span>
          <span className="text-[11px] text-primary-gold/45">
            {item.kind === "file" ? `${formatBytes(item.file.size)} · entra ao salvar` : "da Galeria · entra ao salvar"}
          </span>
        </span>
        <span className="flex shrink-0 items-center">
          <button type="button" onClick={() => onMove(-1)} disabled={index === 0} aria-label="Subir" className={iconBtn}>
            <LuChevronUp size={15} />
          </button>
          <button type="button" onClick={() => onMove(1)} disabled={index === total - 1} aria-label="Descer" className={iconBtn}>
            <LuChevronDown size={15} />
          </button>
          <button type="button" onClick={onRemove} aria-label="Tirar da lista" title="Tirar da lista" className={iconBtn}>
            <LuX size={15} />
          </button>
        </span>
      </div>
      {item.kind === "file" && <CoverControls custom={!!item.thumbnail} onPick={onThumbnail} onReset={() => onThumbnail(undefined)} />}
    </li>
  );
}

function SavedRow({
  video,
  index,
  total,
  busy,
  playing,
  onPlay,
  onMove,
  onDetach,
  onThumbnail,
  onResetThumbnail,
}: {
  video: LibraryVideo;
  index: number;
  total: number;
  busy: boolean;
  playing: string | null;
  onPlay: () => void;
  onMove: (delta: number) => void;
  onDetach: () => void;
  onThumbnail: (file: File) => void;
  onResetThumbnail: () => void;
}) {
  return (
    <li className="flex flex-col gap-1.5 rounded-lg border border-primary-gold/10 bg-primary-black/30 p-2">
      <div className="flex items-center gap-2.5">
        <span className="w-4 shrink-0 text-center text-[11px] tabular-nums text-primary-gold/40">{index + 1}</span>
        <button
          type="button"
          onClick={onPlay}
          className="w-20 shrink-0 cursor-pointer sm:w-24"
          aria-label={`Assistir ${video.title}`}
          title="Assistir"
        >
          <VideoThumb video={video} />
        </button>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-sm text-primary-gold/90">{video.title}</span>
          <span className="text-[11px] text-primary-gold/45">
            {[video.durationSec ? formatDuration(video.durationSec) : "", formatBytes(video.size), `${video.views ?? 0} visualizações`]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </span>
        <span className="flex shrink-0 items-center">
          <button type="button" onClick={() => onMove(-1)} disabled={busy || index === 0} aria-label="Subir" className={iconBtn}>
            <LuChevronUp size={15} />
          </button>
          <button type="button" onClick={() => onMove(1)} disabled={busy || index === total - 1} aria-label="Descer" className={iconBtn}>
            <LuChevronDown size={15} />
          </button>
          <button
            type="button"
            onClick={onDetach}
            disabled={busy}
            aria-label="Tirar do jogo (fica na Galeria)"
            title="Tirar do jogo (fica na Galeria)"
            className={iconBtn}
          >
            <LuLink2Off size={14} />
          </button>
        </span>
      </div>
      <CoverControls
        custom={!!video.thumbnailUrl}
        resetLabel={video.frameUrl ? "Usar a do vídeo" : "Tirar miniatura"}
        disabled={busy}
        onPick={onThumbnail}
        onReset={onResetThumbnail}
      />
      {playing && (
        <div className="relative">
          <video src={playing} controls autoPlay playsInline className="aspect-video w-full rounded-lg bg-black" />
          <button
            type="button"
            onClick={onPlay}
            aria-label="Fechar o vídeo"
            className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/70 text-white/80 hover:text-white cursor-pointer"
          >
            <LuX size={14} />
          </button>
        </div>
      )}
    </li>
  );
}

/**
 * Aba "Vídeos" do cadastro do jogo: enviar (vários de uma vez), escolher da
 * Galeria, ordem, miniatura opcional e o preço do pacote. Editando, os vídeos
 * valem na hora (o preço vai com o "Salvar"); num jogo novo, ao salvar.
 */
export default function GameVideoSection({
  gameId,
  pack,
  onPack,
  defaultPrice,
  pending,
  onPending,
  savingProgress,
  onCount,
  expectedCount,
}: {
  /** Sem id = jogo novo (ainda não salvo). */
  gameId?: string;
  pack: RentalVideoPack | undefined;
  onPack: (next: RentalVideoPack) => void;
  /** Preço padrão de Regras → Vídeos (centavos). */
  defaultPrice: number;
  pending: PendingVideo[];
  onPending: (next: PendingVideo[]) => void;
  /** Progresso do envio feito ao salvar um jogo novo (null = parado). */
  savingProgress: VideoUploadProgress | null;
  /** Quantos vídeos o jogo tem (para o selo da aba). */
  onCount?: (count: number) => void;
  /** Quantos vídeos o servidor diz que o jogo tem (para notar quando a lista não chegou). */
  expectedCount?: number;
}) {
  const { addAlert } = useAlert();
  const inputRef = useRef<HTMLInputElement>(null);
  const { videos: library, error: libraryError, offline } = useVideoLibraryState();
  // O cache responde na hora; só avisa "sem conexão" se o banco não responder em alguns segundos
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!offline) return setSlow(false);
    const timer = window.setTimeout(() => setSlow(true), 5000);
    return () => window.clearTimeout(timer);
  }, [offline]);
  const videos = useMemo(() => (gameId && library ? videosOfGame(library, gameId) : []), [library, gameId]);
  const [progress, setProgress] = useState<VideoUploadProgress | null>(null);
  const [preview, setPreview] = useState<{ id: string; url: string } | null>(null);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);

  const [games, setGames] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => RentalGameRepository.subscribeToAll((list) => setGames(list.map((g) => ({ id: g.id, name: g.name })))), []);
  const gameNames = useMemo(() => new Map(games.map((g) => [g.id, g.name])), [games]);

  const pendingFiles = useMemo(() => pending.flatMap((p) => (p.kind === "file" ? [p.file] : [])), [pending]);
  const localPreviews = useLocalPreviews(pendingFiles);

  const count = gameId ? videos.length : pending.length;
  useEffect(() => onCount?.(count), [count, onCount]);

  const pickFiles = async (files: FileList | File[] | null) => {
    const list = Array.from(files ?? []);
    if (!list.length) return;
    const bad = list.map((file) => videoFileProblem(file) && `${file.name}: ${videoFileProblem(file)}`).find(Boolean);
    if (bad) return addAlert(bad);
    if (!gameId) return onPending([...pending, ...list.map((file) => ({ kind: "file" as const, file }))]);
    setProgress({
      percent: 0,
      index: 1,
      total: list.length,
      name: list[0].name,
    });
    const error = await sendFiles(
      gameId,
      list.map((file) => ({ file })),
      setProgress,
    );
    setProgress(null);
    addAlert(error ?? (list.length > 1 ? `${list.length} vídeos enviados!` : "Vídeo enviado!"));
  };

  const pickFromLibrary = async (chosen: LibraryVideo) => {
    setPicking(false);
    if (!gameId) return onPending([...pending, { kind: "library", video: chosen }]);
    setBusy(true);
    const result = await rentalApi.moveVideo(chosen.id, gameId);
    setBusy(false);
    addAlert(result.ok ? `“${chosen.title}” entrou neste jogo.` : result.message);
  };

  const moveSaved = async (index: number, delta: number) => {
    if (!gameId) return;
    const ids = videos.map((v) => v.id);
    const [id] = ids.splice(index, 1);
    ids.splice(index + delta, 0, id);
    setBusy(true);
    const result = await rentalApi.reorderVideos(gameId, ids);
    setBusy(false);
    if (!result.ok) addAlert(result.message);
  };

  const movePending = (index: number, delta: number) => {
    const next = [...pending];
    const [item] = next.splice(index, 1);
    next.splice(index + delta, 0, item);
    onPending(next);
  };

  const togglePreview = async (video: LibraryVideo) => {
    if (preview?.id === video.id) return setPreview(null);
    setBusy(true);
    const result = await rentalApi.previewVideo(video.id);
    setBusy(false);
    if (!result.ok) return addAlert(result.message);
    setPreview({ id: video.id, url: result.data.url });
  };

  const detach = async (video: LibraryVideo) => {
    setBusy(true);
    const result = await rentalApi.moveVideo(video.id, null);
    setBusy(false);
    if (preview?.id === video.id) setPreview(null);
    addAlert(result.ok ? `“${video.title}” saiu do jogo e continua na Galeria.` : result.message);
  };

  const run = async (task: () => Promise<{ ok: true } | { ok: false; message: string }>, done: string) => {
    setBusy(true);
    const result = await task();
    setBusy(false);
    addAlert(result.ok ? done : result.message);
  };

  const uploading = progress ?? savingProgress;
  const excluded = new Set([...videos.map((v) => v.id), ...pending.flatMap((p) => (p.kind === "library" ? [p.video.id] : []))]);
  const blocked = busy || uploading !== null;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs leading-relaxed text-primary-gold/55">
        Opcional. O cliente recebe todos os vídeos do jogo juntos, nesta ordem, e assiste enquanto estiver com o jogo. Os vídeos também
        ficam em Configurações → Galeria → Vídeos.
      </p>

      <input
        ref={inputRef}
        type="file"
        multiple
        accept={VIDEO_ACCEPT}
        className="hidden"
        onChange={(event) => {
          void pickFiles(event.target.files);
          event.target.value = "";
        }}
      />

      {/* Lista na ordem do cliente */}
      {libraryError ? (
        <p role="alert" className="rounded-lg border border-orange-400/40 bg-orange-500/10 px-3 py-2 text-xs text-orange-100">
          Não deu para carregar a lista de vídeos ({libraryError}). Os envios continuam valendo; recarregue a página para ver.
        </p>
      ) : gameId && slow && videos.length < (expectedCount ?? 0) ? (
        <p role="alert" className="rounded-lg border border-orange-400/40 bg-orange-500/10 px-3 py-2 text-xs text-orange-100">
          O banco não está respondendo nesta aba: o jogo tem {expectedCount} {expectedCount === 1 ? "vídeo" : "vídeos"}, mas a lista não
          chegou. Recarregue a página (Ctrl+Shift+R). Se continuar, feche as outras abas do admin.
        </p>
      ) : null}

      {gameId && library === null ? (
        <span className="text-xs text-primary-gold/45">Carregando os vídeos…</span>
      ) : gameId && videos.length > 0 ? (
        <ol className="flex flex-col gap-2">
          {videos.map((video, index) => (
            <SavedRow
              key={video.id}
              video={video}
              index={index}
              total={videos.length}
              busy={busy}
              playing={preview?.id === video.id ? preview.url : null}
              onPlay={() => void togglePreview(video)}
              onMove={(delta) => void moveSaved(index, delta)}
              onDetach={() => void detach(video)}
              onThumbnail={(file) => void run(() => setVideoThumbnail(video.id, file), "Miniatura escolhida!")}
              onResetThumbnail={() =>
                void run(() => clearVideoThumbnail(video.id), video.frameUrl ? "Voltou a imagem do próprio vídeo." : "Miniatura tirada.")
              }
            />
          ))}
        </ol>
      ) : !gameId && pending.length > 0 ? (
        <ol className="flex flex-col gap-2">
          {pending.map((item, index) => (
            <PendingRow
              key={item.kind === "file" ? `${item.file.name}-${item.file.size}-${item.file.lastModified}` : item.video.id}
              item={item}
              index={index}
              total={pending.length}
              preview={item.kind === "file" ? localPreviews.get(item.file) : undefined}
              onThumbnail={(file) => {
                if (file && thumbnailProblem(file)) return addAlert(thumbnailProblem(file)!);
                onPending(pending.map((p, i) => (i === index && p.kind === "file" ? { ...p, thumbnail: file } : p)));
              }}
              onMove={(delta) => movePending(index, delta)}
              onRemove={() => onPending(pending.filter((_, i) => i !== index))}
            />
          ))}
        </ol>
      ) : null}

      {uploading !== null && (
        <UploadProgress
          percent={uploading.percent}
          label={
            uploading.total > 1
              ? `Enviando ${uploading.index} de ${uploading.total} (${uploading.name})… não feche esta tela`
              : "Enviando o vídeo… não feche esta tela"
          }
        />
      )}

      {/* Adicionar: clique ou arraste vários arquivos */}
      {picking ? (
        <VideoPicker exclude={excluded} gameNames={gameNames} onPick={(v) => void pickFromLibrary(v)} onClose={() => setPicking(false)} />
      ) : (
        <div
          onDragOver={(event) => {
            if (blocked) return;
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            if (!blocked) void pickFiles(event.dataTransfer.files);
          }}
          className={`flex flex-col items-center gap-3 rounded-xl border border-dashed px-4 py-5 text-center transition-colors ${
            dragging ? "border-primary-gold/70 bg-primary-gold/[0.07]" : "border-primary-gold/25"
          }`}
        >
          <span className="flex flex-col gap-0.5">
            <span className="text-sm font-semibold text-primary-gold">{count ? "Adicionar mais vídeos" : "Adicionar vídeos"}</span>
            <span className="text-[11px] text-primary-gold/50">
              Pode escolher vários de uma vez (ou arrastar para cá) · MP4, MOV ou WebM, até 500 MB cada
            </span>
          </span>
          <span className="flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={blocked}
              className="flex items-center gap-1.5 rounded-lg bg-primary-gold px-3.5 py-2 text-xs font-semibold text-primary-black hover:brightness-110 disabled:opacity-50 cursor-pointer"
            >
              <LuUpload size={14} /> Enviar vídeos
            </button>
            <button
              type="button"
              onClick={() => setPicking(true)}
              disabled={blocked}
              className="flex items-center gap-1.5 rounded-lg border border-primary-gold/25 px-3.5 py-2 text-xs text-primary-gold/85 hover:border-primary-gold/50 hover:text-primary-gold disabled:opacity-50 cursor-pointer"
            >
              <LuLibrary size={14} /> Escolher da Galeria
            </button>
          </span>
          <span className="text-[11px] text-primary-gold/40">Miniatura é opcional: sem escolher uma, vale a imagem do próprio vídeo.</span>
        </div>
      )}

      {/* Preço: só faz sentido com vídeos */}
      {count > 0 ? (
        <div className="flex flex-col gap-2 rounded-xl border border-primary-gold/15 bg-primary-black/25 p-3">
          <VideoPackPrice value={pack} onChange={onPack} defaultPrice={defaultPrice} />
        </div>
      ) : (
        <p className="text-[11px] text-primary-gold/40">O preço do pacote aparece aqui quando o jogo tiver vídeos.</p>
      )}
    </div>
  );
}
