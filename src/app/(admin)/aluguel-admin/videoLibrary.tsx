"use client";

import { useEffect, useMemo, useState } from "react";
import { collection, onSnapshot } from "firebase/firestore";
import { getDownloadURL, ref, uploadBytes, uploadBytesResumable } from "firebase/storage";
import { v4 as uuidv4 } from "uuid";
import { LuCheck, LuFilm, LuSearch, LuX } from "react-icons/lu";
import { db, storage } from "@/services/firebaseConfig";
import { rentalApi } from "@/services/rentalApi";
import type { RentalVideo } from "@/types";
import { formatBytes, newVideoId, titleFromFile, videoCover, videoFileProblem, videoPath } from "@/rental/videos";

// Peças da Galeria de vídeos usadas no cadastro do jogo e em Configurações → Galeria.

export type LibraryVideo = RentalVideo & { id: string };

/** "4:32" / "1:02:10" */
export function formatDuration(sec?: number): string {
  if (!sec) return "";
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}

/**
 * Lê a duração e tira um quadro do vídeo para a miniatura (em ~10% do vídeo,
 * no máximo aos 5 s). Navegador que não abre o formato (ex.: alguns MOV): sem
 * miniatura nem duração, e tudo segue.
 */
export async function probeVideo(file: File): Promise<{ durationSec?: number; frame?: Blob }> {
  const url = URL.createObjectURL(file);
  try {
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.src = url;
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error("formato"));
      setTimeout(() => reject(new Error("tempo")), 15_000);
    });
    const durationSec = Number.isFinite(video.duration) ? Math.round(video.duration) : undefined;
    video.currentTime = Math.min(5, (video.duration || 10) * 0.1);
    await new Promise<void>((resolve, reject) => {
      video.onseeked = () => resolve();
      setTimeout(() => reject(new Error("tempo")), 10_000);
    });
    const width = 640;
    const height = Math.round((video.videoHeight / Math.max(1, video.videoWidth)) * width) || 360;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d")?.drawImage(video, 0, 0, width, height);
    const frame = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
    return { durationSec, ...(frame ? { frame } : {}) };
  } catch {
    return {};
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Envia uma imagem (pública) para a pasta de imagens do vídeo. */
async function uploadVideoImage(videoId: string, image: Blob, prefix: string): Promise<{ url: string; path: string }> {
  const ext = image.type === "image/png" ? "png" : image.type === "image/webp" ? "webp" : "jpg";
  const path = `rental-video-thumbs/${videoId}/${prefix}${uuidv4()}.${ext}`;
  const snap = await uploadBytes(ref(storage, path), image, { contentType: image.type || "image/jpeg" });
  return { url: await getDownloadURL(snap.ref), path };
}

/** Miniatura escolhida à mão (substitui a imagem padrão do vídeo). */
export async function uploadThumbnail(videoId: string, image: Blob): Promise<{ thumbnailUrl: string; thumbnailPath: string }> {
  const { url, path } = await uploadVideoImage(videoId, image, "");
  return { thumbnailUrl: url, thumbnailPath: path };
}

/** "Escolha uma imagem…" quando o arquivo não serve para miniatura. */
export const thumbnailProblem = (file: File) =>
  file.type.startsWith("image/") ? null : "Escolha uma imagem (JPG, PNG ou WebP) para a miniatura.";

/** Troca a miniatura de um vídeo já na Galeria. */
export async function setVideoThumbnail(videoId: string, file: File): Promise<{ ok: true } | { ok: false; message: string }> {
  const problem = thumbnailProblem(file);
  if (problem) return { ok: false, message: problem };
  try {
    const result = await rentalApi.updateVideo(videoId, await uploadThumbnail(videoId, file));
    return result.ok ? { ok: true } : { ok: false, message: result.message };
  } catch {
    return { ok: false, message: "Não foi possível enviar a imagem. Tente outra." };
  }
}

/** Tira a miniatura escolhida: volta a valer a imagem do próprio vídeo. */
export async function clearVideoThumbnail(videoId: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const result = await rentalApi.updateVideo(videoId, { thumbnailPath: null });
  return result.ok ? { ok: true } : { ok: false, message: result.message };
}

/**
 * Envia o vídeo direto para o Storage (com progresso) e registra na Galeria —
 * no fim da lista do jogo, se vier `gameId`. Sempre guarda um quadro do
 * próprio vídeo (a imagem padrão); a miniatura só entra se vier `thumbnail`.
 */
export async function uploadVideo(
  file: File,
  onProgress: (percent: number) => void,
  options: { title?: string; gameId?: string; thumbnail?: File; category?: string } = {},
): Promise<{ ok: true; videoId: string } | { ok: false; message: string }> {
  const problem = videoFileProblem(file);
  if (problem) return { ok: false, message: problem };
  const videoId = newVideoId();
  const path = videoPath(videoId, file.name);
  const contentType = file.type || (/\.mov$/i.test(file.name) ? "video/quicktime" : "video/mp4");
  const info = await probeVideo(file);
  try {
    await new Promise<void>((resolve, reject) => {
      const task = uploadBytesResumable(ref(storage, path), file, { contentType });
      task.on("state_changed", (snap) => onProgress(Math.min(97, Math.round((snap.bytesTransferred / Math.max(1, snap.totalBytes)) * 100))), reject, () => resolve());
    });
  } catch (error) {
    console.error("Erro ao enviar o vídeo:", error);
    return { ok: false, message: "Não foi possível enviar o vídeo. Confira a internet e tente de novo." };
  }
  const frame = info.frame ? await uploadVideoImage(videoId, info.frame, "frame-").catch(() => null) : null;
  const thumb = options.thumbnail ? await uploadThumbnail(videoId, options.thumbnail).catch(() => null) : null;
  onProgress(100);
  const result = await rentalApi.createVideo({
    videoId,
    storagePath: path,
    fileName: file.name,
    title: options.title?.trim() || titleFromFile(file.name),
    ...(options.gameId ? { gameId: options.gameId } : {}),
    ...(!options.gameId && options.category?.trim() ? { category: options.category.trim() } : {}),
    ...(info.durationSec ? { durationSec: info.durationSec } : {}),
    ...(frame ? { frameUrl: frame.url, framePath: frame.path } : {}),
    ...(thumb ?? {}),
  });
  return result.ok ? { ok: true, videoId } : { ok: false, message: result.message };
}

export type LibraryState = {
  videos: LibraryVideo[] | null;
  /** Erro ao ler a Galeria (ex.: "permission-denied: …"). */
  error: string | null;
  /** Só o que está guardado no aparelho: o banco ainda não respondeu. */
  offline: boolean;
};

/** Todos os vídeos da Galeria, ao vivo, com o erro (se houver) e se veio só do cache. */
export function useVideoLibraryState(): LibraryState {
  const [state, setState] = useState<LibraryState>({ videos: null, error: null, offline: false });
  useEffect(
    () =>
      onSnapshot(
        collection(db, "rentalVideos"),
        { includeMetadataChanges: true },
        (snap) =>
          setState({
            videos: snap.docs.map((doc) => ({ ...(doc.data() as RentalVideo), id: doc.id })),
            error: null,
            offline: snap.metadata.fromCache,
          }),
        (error) => {
          console.error("Erro ao ler a Galeria de vídeos:", error);
          setState({ videos: [], error: `${error.code}: ${error.message}`, offline: false });
        },
      ),
    [],
  );
  return state;
}

/** Todos os vídeos da Galeria, ao vivo. */
export function useVideoLibrary(): LibraryVideo[] | null {
  return useVideoLibraryState().videos;
}

/** Vídeos de um jogo, na ordem em que o cliente vê. */
export const videosOfGame = (videos: LibraryVideo[], gameId: string) =>
  videos
    .filter((video) => video.gameId === gameId)
    .sort((a, b) => (a.position ?? 9999) - (b.position ?? 9999) || a.uploadedAt - b.uploadedAt);

export const formatVideoDay = (ms: number) => new Date(ms).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

/** Miniatura 16:9 com a duração: a escolhida à mão, a imagem do vídeo, ou um fundo neutro. */
export function VideoThumb({
  video,
  className = "",
}: {
  video: Pick<RentalVideo, "thumbnailUrl" | "frameUrl" | "durationSec" | "title">;
  className?: string;
}) {
  const cover = videoCover(video);
  return (
    <span className={`relative block aspect-video w-full overflow-hidden rounded-lg bg-primary-black ${className}`}>
      {cover ? (
         
        <img src={cover} alt="" className="h-full w-full object-cover" />
      ) : (
        <span className="flex h-full w-full items-center justify-center text-primary-gold/30">
          <LuFilm size={22} />
        </span>
      )}
      {video.durationSec ? (
        <span className="absolute bottom-1 right-1 rounded bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-white">
          {formatDuration(video.durationSec)}
        </span>
      ) : null}
    </span>
  );
}

/** Barra de progresso do envio. */
export function UploadProgress({ percent, label = "Enviando o vídeo… não feche esta tela" }: { percent: number; label?: string }) {
  return (
    <div className="flex flex-col gap-1.5" role="status">
      <span className="flex items-center justify-between text-xs text-primary-gold/75">
        <span>{label}</span>
        <span className="tabular-nums">{percent}%</span>
      </span>
      <span className="h-1.5 overflow-hidden rounded-full bg-primary-gold/10">
        <span className="block h-full rounded-full bg-primary-gold transition-[width]" style={{ width: `${percent}%` }} />
      </span>
    </div>
  );
}

/**
 * Escolher vídeos que já estão na Galeria (os de outro jogo mudam de jogo).
 * `exclude`: os que já estão neste jogo.
 */
export function VideoPicker({
  exclude,
  gameNames,
  onPick,
  onClose,
  describe,
}: {
  exclude: Set<string>;
  gameNames: Map<string, string>;
  onPick: (video: LibraryVideo) => void;
  onClose: () => void;
  /** Linha abaixo do título (padrão: tamanho e jogo). */
  describe?: (video: LibraryVideo) => string;
}) {
  const videos = useVideoLibrary();
  const [query, setQuery] = useState("");
  const list = useMemo(() => {
    const words = query.toLowerCase().trim();
    return (videos ?? [])
      .filter((video) => !exclude.has(video.id))
      .filter((video) => !words || `${video.title} ${video.fileName}`.toLowerCase().includes(words))
      .sort((a, b) => Number(!!a.gameId) - Number(!!b.gameId) || b.uploadedAt - a.uploadedAt);
  }, [videos, query, exclude]);

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-primary-gold/25 bg-primary-black/60 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-primary-gold">Escolher da Galeria</span>
        <button type="button" onClick={onClose} aria-label="Fechar" className="flex h-7 w-7 items-center justify-center rounded-lg text-primary-gold/55 hover:bg-primary-gold/10 hover:text-primary-gold cursor-pointer">
          <LuX size={14} />
        </button>
      </div>
      <div className="relative">
        <LuSearch size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-primary-gold/40" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar pelo título"
          aria-label="Buscar vídeo"
          className="h-9 w-full rounded-lg border border-primary-gold/20 bg-primary-black pl-8 pr-2.5 text-sm text-primary-gold outline-none placeholder:text-primary-gold/30 focus:border-primary-gold/50"
        />
      </div>
      {videos === null ? (
        <span className="text-xs text-primary-gold/45">Carregando…</span>
      ) : list.length === 0 ? (
        <span className="text-xs text-primary-gold/45">{videos.length ? "Nenhum outro vídeo com esse título." : "A Galeria ainda não tem vídeos."}</span>
      ) : (
        <ul className="flex max-h-72 flex-col overflow-y-auto rounded-lg border border-primary-gold/10">
          {list.map((video) => (
            <li key={video.id} className="border-b border-primary-gold/10 last:border-b-0">
              <button type="button" onClick={() => onPick(video)} className="flex w-full items-center gap-2.5 px-2.5 py-2 text-left hover:bg-primary-gold/5 cursor-pointer">
                <VideoThumb video={video} className="!w-20 shrink-0" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm text-primary-gold/90">{video.title}</span>
                  <span className="truncate text-[11px] text-primary-gold/45">
                    {describe
                      ? describe(video)
                      : `${formatBytes(video.size)} · ${video.gameId ? `em ${gameNames.get(video.gameId) ?? "outro jogo"} (muda de jogo)` : "Outros vídeos"}`}
                  </span>
                </span>
                <LuCheck size={14} className="shrink-0 text-primary-gold/30" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
