"use client";

import { useEffect, useMemo, useState } from "react";
import { collection, onSnapshot } from "firebase/firestore";
import { ref, uploadBytesResumable } from "firebase/storage";
import { LuCheck, LuFilm, LuSearch, LuX } from "react-icons/lu";
import { db, storage } from "@/services/firebaseConfig";
import { rentalApi } from "@/services/rentalApi";
import type { RentalVideo } from "@/types";
import { formatBytes, newVideoId, titleFromFile, videoFileProblem, videoPath } from "@/rental/videos";

// Peças da Galeria de vídeos usadas no cadastro do jogo e em Configurações → Galeria.

export type LibraryVideo = RentalVideo & { id: string };

/**
 * Envia o vídeo direto para o Storage (com progresso) e registra na Galeria
 * pelo servidor — ligado ao jogo, se vier `gameId`. Devolve o erro, ou o id.
 */
export async function uploadVideo(
  file: File,
  onProgress: (percent: number) => void,
  options: { title?: string; gameId?: string } = {},
): Promise<{ ok: true; videoId: string } | { ok: false; message: string }> {
  const problem = videoFileProblem(file);
  if (problem) return { ok: false, message: problem };
  const videoId = newVideoId();
  const path = videoPath(videoId, file.name);
  const contentType = file.type || (/\.mov$/i.test(file.name) ? "video/quicktime" : "video/mp4");
  try {
    await new Promise<void>((resolve, reject) => {
      const task = uploadBytesResumable(ref(storage, path), file, { contentType });
      task.on("state_changed", (snap) => onProgress(Math.round((snap.bytesTransferred / Math.max(1, snap.totalBytes)) * 100)), reject, () => resolve());
    });
  } catch (error) {
    console.error("Erro ao enviar o vídeo:", error);
    return { ok: false, message: "Não foi possível enviar o vídeo. Confira a internet e tente de novo." };
  }
  const result = await rentalApi.createVideo({
    videoId,
    storagePath: path,
    fileName: file.name,
    title: options.title?.trim() || titleFromFile(file.name),
    ...(options.gameId ? { gameId: options.gameId } : {}),
  });
  return result.ok ? { ok: true, videoId } : { ok: false, message: result.message };
}

/** Todos os vídeos da Galeria, ao vivo (mais novos primeiro). */
export function useVideoLibrary(): LibraryVideo[] | null {
  const [videos, setVideos] = useState<LibraryVideo[] | null>(null);
  useEffect(
    () =>
      onSnapshot(
        collection(db, "rentalVideos"),
        (snap) =>
          setVideos(
            snap.docs
              .map((doc) => ({ ...(doc.data() as RentalVideo), id: doc.id }))
              .sort((a, b) => b.uploadedAt - a.uploadedAt),
          ),
        () => setVideos([]),
      ),
    [],
  );
  return videos;
}

export const formatVideoDay = (ms: number) => new Date(ms).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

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
 * Escolher um vídeo que já está na Galeria. Os ligados a outro jogo aparecem
 * avisando que saem de lá (um vídeo fica em um jogo só).
 */
export function VideoPicker({
  currentGameId,
  gameNames,
  onPick,
  onClose,
}: {
  currentGameId?: string;
  gameNames: Map<string, string>;
  onPick: (video: LibraryVideo) => void;
  onClose: () => void;
}) {
  const videos = useVideoLibrary();
  const [query, setQuery] = useState("");
  const list = useMemo(() => {
    const words = query.toLowerCase().trim();
    return (videos ?? [])
      .filter((video) => !currentGameId || video.gameId !== currentGameId)
      .filter((video) => !words || `${video.title} ${video.fileName}`.toLowerCase().includes(words))
      .sort((a, b) => Number(!!a.gameId) - Number(!!b.gameId) || b.uploadedAt - a.uploadedAt);
  }, [videos, query, currentGameId]);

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
        <span className="text-xs text-primary-gold/45">
          {videos.length ? "Nenhum vídeo com esse título." : "A Galeria ainda não tem vídeos. Envie um aqui ou em Configurações → Galeria."}
        </span>
      ) : (
        <ul className="flex max-h-64 flex-col overflow-y-auto rounded-lg border border-primary-gold/10">
          {list.map((video) => (
            <li key={video.id} className="border-b border-primary-gold/10 last:border-b-0">
              <button type="button" onClick={() => onPick(video)} className="flex w-full items-center gap-2.5 px-3 py-2 text-left hover:bg-primary-gold/5 cursor-pointer">
                <LuFilm size={15} className="shrink-0 text-primary-gold/55" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm text-primary-gold/90">{video.title}</span>
                  <span className="truncate text-[11px] text-primary-gold/45">
                    {formatBytes(video.size)} · {formatVideoDay(video.uploadedAt)} ·{" "}
                    {video.gameId ? `em ${gameNames.get(video.gameId) ?? "outro jogo"} (sai de lá)` : "avulso"}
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
