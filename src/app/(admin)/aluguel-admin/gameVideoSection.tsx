"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { LuCirclePlay, LuEye, LuFilm, LuLibrary, LuLink2Off, LuTrash2, LuUpload, LuX } from "react-icons/lu";
import { db } from "@/services/firebaseConfig";
import RentalGameRepository from "@/services/repositories/RentalGameRepository";
import { rentalApi } from "@/services/rentalApi";
import { useAlert } from "@/contexts/alertProvider";
import type { RentalVideo } from "@/types";
import { formatBytes, videoFileProblem } from "@/rental/videos";
import { UploadProgress, VideoPicker, formatVideoDay, uploadVideo, type LibraryVideo } from "./videoLibrary";

/** Escolha feita num jogo novo (aplicada quando o jogo é salvo). */
export type PendingVideo = { kind: "file"; file: File } | { kind: "library"; video: LibraryVideo } | null;

/** Aplica a escolha de um jogo novo depois de salvo. Devolve o erro, ou null. */
export async function applyPendingVideo(gameId: string, pending: PendingVideo, onProgress: (percent: number) => void): Promise<string | null> {
  if (!pending) return null;
  if (pending.kind === "library") {
    const result = await rentalApi.linkVideo(pending.video.id, gameId);
    return result.ok ? null : result.message;
  }
  const result = await uploadVideo(pending.file, onProgress, { gameId });
  return result.ok ? null : result.message;
}

const smallBtn =
  "flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs transition-colors disabled:opacity-50 cursor-pointer";

/**
 * "Vídeo de como jogar (opcional)" no cadastro do jogo. Os vídeos moram na
 * Galeria (Configurações → Galeria → Vídeos); aqui o jogo envia um novo ou
 * escolhe um de lá. Editando, tudo vale na hora; criando, vale ao salvar.
 */
export default function GameVideoSection({
  gameId,
  videoId,
  pending,
  onPending,
  savingProgress,
}: {
  /** Sem id = jogo novo (ainda não salvo). */
  gameId?: string;
  /** Vídeo ligado agora (do jogo ao vivo). */
  videoId?: string;
  pending: PendingVideo;
  onPending: (pending: PendingVideo) => void;
  /** Progresso do envio feito ao salvar um jogo novo (null = parado). */
  savingProgress: number | null;
}) {
  const { addAlert } = useAlert();
  const inputRef = useRef<HTMLInputElement>(null);
  const [video, setVideo] = useState<RentalVideo | null | undefined>(videoId ? undefined : null);
  const [progress, setProgress] = useState<number | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  // Nomes dos jogos (o seletor avisa de qual jogo o vídeo sai)
  const [games, setGames] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => RentalGameRepository.subscribeToAll((list) => setGames(list.map((g) => ({ id: g.id, name: g.name })))), []);
  const gameNames = useMemo(() => new Map(games.map((g) => [g.id, g.name])), [games]);

  useEffect(() => {
    if (!videoId) {
      setVideo(null);
      return;
    }
    setVideo(undefined);
    return onSnapshot(
      doc(db, "rentalVideos", videoId),
      (snap) => setVideo(snap.exists() ? (snap.data() as RentalVideo) : null),
      () => setVideo(null),
    );
  }, [videoId]);

  const pickFile = async (file: File | undefined) => {
    if (!file) return;
    const problem = videoFileProblem(file);
    if (problem) return addAlert(problem);
    if (!gameId) return onPending({ kind: "file", file });
    setProgress(0);
    setPreview(null);
    const result = await uploadVideo(file, setProgress, { gameId });
    setProgress(null);
    addAlert(result.ok ? (video ? "Vídeo trocado! O anterior continua na Galeria." : "Vídeo enviado!") : result.message);
  };

  const pickFromLibrary = async (chosen: LibraryVideo) => {
    setPicking(false);
    if (!gameId) return onPending({ kind: "library", video: chosen });
    setBusy(true);
    const result = await rentalApi.linkVideo(chosen.id, gameId);
    setBusy(false);
    addAlert(result.ok ? `“${chosen.title}” ligado ao jogo.` : result.message);
  };

  const openPreview = async () => {
    if (!videoId) return;
    setBusy(true);
    const result = await rentalApi.previewVideo(videoId);
    setBusy(false);
    if (!result.ok) return addAlert(result.message);
    setPreview(result.data.url);
  };

  const unlink = async () => {
    if (!videoId) return;
    setBusy(true);
    const result = await rentalApi.unlinkVideo(videoId);
    setBusy(false);
    setPreview(null);
    addAlert(result.ok ? "Vídeo desvinculado. Ele continua na Galeria." : result.message);
  };

  const remove = async () => {
    if (!videoId) return;
    setBusy(true);
    const result = await rentalApi.deleteVideo(videoId);
    setBusy(false);
    setConfirmDelete(false);
    setPreview(null);
    addAlert(result.ok ? "Vídeo apagado." : result.message);
  };

  const uploading = progress ?? savingProgress;
  const chooseButtons = (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="flex h-16 flex-col items-center justify-center gap-0.5 rounded-lg border border-dashed border-primary-gold/30 text-primary-gold/75 transition-colors hover:border-primary-gold/60 hover:bg-primary-gold/[0.04] hover:text-primary-gold cursor-pointer"
      >
        <span className="flex items-center gap-1.5 text-sm font-semibold">
          <LuUpload size={15} /> Enviar vídeo
        </span>
        <span className="text-[10.5px] text-primary-gold/45">MP4 (ou MOV/WebM), até 500 MB</span>
      </button>
      <button
        type="button"
        onClick={() => setPicking(true)}
        className="flex h-16 flex-col items-center justify-center gap-0.5 rounded-lg border border-dashed border-primary-gold/30 text-primary-gold/75 transition-colors hover:border-primary-gold/60 hover:bg-primary-gold/[0.04] hover:text-primary-gold cursor-pointer"
      >
        <span className="flex items-center gap-1.5 text-sm font-semibold">
          <LuLibrary size={15} /> Escolher da Galeria
        </span>
        <span className="text-[10.5px] text-primary-gold/45">Um vídeo que já foi enviado</span>
      </button>
    </div>
  );

  return (
    <section className="flex flex-col gap-3 rounded-xl border border-primary-gold/15 bg-primary-black/30 p-3.5">
      <div className="flex items-start gap-2.5">
        <LuFilm size={17} className="mt-0.5 shrink-0 text-primary-gold/70" />
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-sm font-semibold text-primary-gold">
            Vídeo de como jogar <span className="font-normal text-primary-gold/45">(opcional)</span>
          </span>
          <span className="text-xs leading-relaxed text-primary-gold/55">
            Só quem está com o jogo alugado assiste, da reserva confirmada até a devolução. O link vai no e-mail do pedido e
            fica em Minha conta. Todos os vídeos ficam em Configurações → Galeria.
          </span>
        </div>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="video/mp4,video/webm,video/quicktime,.mp4,.mov,.webm"
        className="hidden"
        onChange={(event) => {
          void pickFile(event.target.files?.[0]);
          event.target.value = "";
        }}
      />

      {uploading !== null ? (
        <UploadProgress percent={uploading} />
      ) : picking ? (
        <VideoPicker currentGameId={gameId} gameNames={gameNames} onPick={pickFromLibrary} onClose={() => setPicking(false)} />
      ) : videoId && video === undefined ? (
        <span className="text-xs text-primary-gold/45">Carregando…</span>
      ) : video && videoId ? (
        <div className="flex flex-col gap-2.5">
          <div className="flex flex-col gap-1 rounded-lg bg-primary-gold/[0.05] px-3 py-2">
            <span className="truncate text-sm font-medium text-primary-gold/90">{video.title}</span>
            <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-primary-gold/55">
              <span>{formatBytes(video.size)}</span>
              <span>enviado em {formatVideoDay(video.uploadedAt)}</span>
              <span className="flex items-center gap-1">
                <LuEye size={12} /> {video.views ?? 0} {video.views === 1 ? "visualização" : "visualizações"}
              </span>
            </span>
          </div>
          {preview && (
            <div className="relative">
              <video src={preview} controls playsInline className="aspect-video w-full rounded-lg bg-black" />
              <button
                type="button"
                onClick={() => setPreview(null)}
                aria-label="Fechar a prévia"
                className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/70 text-white/80 hover:text-white cursor-pointer"
              >
                <LuX size={14} />
              </button>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {!preview && (
              <button type="button" onClick={openPreview} disabled={busy} className={`${smallBtn} border-primary-gold/30 font-semibold text-primary-gold hover:bg-primary-gold/5`}>
                <LuCirclePlay size={14} /> Assistir
              </button>
            )}
            <button type="button" onClick={() => inputRef.current?.click()} disabled={busy} className={`${smallBtn} border-primary-gold/20 text-primary-gold/80 hover:border-primary-gold/45 hover:text-primary-gold`}>
              <LuUpload size={13} /> Enviar outro
            </button>
            <button type="button" onClick={() => setPicking(true)} disabled={busy} className={`${smallBtn} border-primary-gold/20 text-primary-gold/80 hover:border-primary-gold/45 hover:text-primary-gold`}>
              <LuLibrary size={13} /> Trocar pela Galeria
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-primary-gold/10 pt-2">
            <button type="button" onClick={unlink} disabled={busy} title="O vídeo sai deste jogo e continua na Galeria" className="flex items-center gap-1.5 text-xs text-primary-gold/55 hover:text-primary-gold disabled:opacity-50 cursor-pointer">
              <LuLink2Off size={13} /> Tirar deste jogo (fica na Galeria)
            </button>
            {confirmDelete ? (
              <span className="flex items-center gap-2 text-xs text-primary-gold/70">
                Apagar de vez?
                <button type="button" onClick={remove} disabled={busy} className="rounded-lg bg-invalid-color/90 px-3 py-1.5 font-semibold text-primary-white hover:bg-invalid-color disabled:opacity-50 cursor-pointer">
                  Apagar
                </button>
                <button type="button" onClick={() => setConfirmDelete(false)} className="px-1 hover:text-primary-gold cursor-pointer">
                  Não
                </button>
              </span>
            ) : (
              <button type="button" onClick={() => setConfirmDelete(true)} disabled={busy} className="flex items-center gap-1.5 text-xs text-primary-gold/45 hover:text-invalid-color disabled:opacity-50 cursor-pointer">
                <LuTrash2 size={13} /> Apagar de vez
              </button>
            )}
          </div>
        </div>
      ) : pending ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-primary-gold/[0.05] px-3 py-2 text-xs text-primary-gold/75">
          <span className="min-w-0">
            <span className="font-medium text-primary-gold/90">
              {pending.kind === "file" ? pending.file.name : pending.video.title}
            </span>
            {pending.kind === "file" ? ` · ${formatBytes(pending.file.size)}` : " · da Galeria"}
            <span className="block text-primary-gold/50">
              {pending.kind === "file" ? "O envio começa quando você salvar o jogo." : "Fica ligado ao jogo quando você salvar."}
            </span>
          </span>
          <button type="button" onClick={() => onPending(null)} className="text-primary-gold/55 underline underline-offset-2 hover:text-primary-gold cursor-pointer">
            Tirar
          </button>
        </div>
      ) : (
        chooseButtons
      )}
    </section>
  );
}
