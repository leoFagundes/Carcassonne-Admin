"use client";

import { useMemo, useRef, useState } from "react";
import { LuCloudUpload, LuFilm, LuUpload, LuX } from "react-icons/lu";
import { useAlert } from "@/contexts/alertProvider";
import { formatBytes, titleFromFile, videoFileProblem } from "@/rental/videos";
import { UploadProgress, formatDuration, uploadVideo } from "@/app/(admin)/aluguel-admin/videoLibrary";
import { VIDEO_ACCEPT, useLocalPreviews, type VideoUploadProgress } from "@/app/(admin)/aluguel-admin/gameVideoSection";
import { CategoryInput, GameSelect, field, type GalleryGame } from "./gallery-video-parts";

type Item = { file: File; title: string };

const sameFile = (a: File, b: File) => a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;

/** Envio de vídeos para a Galeria: vários de uma vez, cada um com título, para um jogo ou uma categoria. */
export default function GalleryVideoUpload({ games, categories }: { games: GalleryGame[]; categories: string[] }) {
  const { addAlert } = useAlert();
  const inputRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [gameId, setGameId] = useState("");
  const [category, setCategory] = useState("");
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState<VideoUploadProgress | null>(null);
  const files = useMemo(() => items.map((i) => i.file), [items]);
  const previews = useLocalPreviews(files);
  const uploading = progress !== null;

  const add = (list: FileList | null) => {
    const chosen = [...(list ?? [])];
    if (!chosen.length) return;
    const bad = chosen.map((file) => videoFileProblem(file) && `${file.name}: ${videoFileProblem(file)}`).find(Boolean);
    if (bad) addAlert(bad);
    const ok = chosen.filter((file) => !videoFileProblem(file));
    setItems((cur) => [...cur, ...ok.filter((file) => !cur.some((i) => sameFile(i.file, file))).map((file) => ({ file, title: titleFromFile(file.name) }))]);
  };

  const send = async () => {
    const queue = [...items];
    const target = gameId ? (games.find((g) => g.id === gameId)?.name ?? "o jogo") : category.trim() || "Outros vídeos";
    let sent = 0;
    for (const [i, item] of queue.entries()) {
      const result = await uploadVideo(
        item.file,
        (p) => setProgress({ percent: Math.round(((i + p / 100) / queue.length) * 100), index: i + 1, total: queue.length, name: item.file.name }),
        { title: item.title, ...(gameId ? { gameId } : { category }) },
      );
      if (!result.ok) {
        setProgress(null);
        setItems(queue.slice(i));
        addAlert(`${item.file.name}: ${result.message}${sent ? ` (${sent} já enviados)` : ""}`);
        return;
      }
      sent++;
    }
    setProgress(null);
    setItems([]);
    addAlert(sent > 1 ? `${sent} vídeos enviados para ${target}.` : `Vídeo enviado para ${target}.`);
  };

  return (
    <section
      onDragOver={(event) => {
        if (uploading) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        if (!uploading) add(event.dataTransfer.files);
      }}
      className={`flex flex-col gap-3 rounded-2xl border p-3.5 transition-colors ${
        dragging ? "border-primary-gold/70 bg-primary-gold/[0.06]" : "border-primary-gold/20 bg-secondary-black/40"
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={VIDEO_ACCEPT}
        className="hidden"
        onChange={(event) => {
          add(event.target.files);
          event.target.value = "";
        }}
      />

      <header className="flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary-gold/25 bg-gradient-to-br from-primary-gold/15 to-primary-gold/[0.03] text-primary-gold">
          <LuCloudUpload size={19} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-sm font-semibold text-primary-gold">Enviar vídeos</span>
          <span className="text-[11px] leading-snug text-primary-gold/50">
            Vários de uma vez · MP4, MOV ou WebM, até 500 MB cada · em 720p o vídeo fica leve no celular
          </span>
        </span>
        {items.length > 0 && !uploading && (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="hidden shrink-0 items-center gap-1.5 rounded-lg border border-primary-gold/25 px-3 py-1.5 text-xs text-primary-gold/80 hover:border-primary-gold/50 hover:text-primary-gold sm:flex cursor-pointer"
          >
            <LuUpload size={13} /> Adicionar mais
          </button>
        )}
      </header>

      {uploading ? (
        <UploadProgress
          percent={progress.percent}
          label={
            progress.total > 1
              ? `Enviando ${progress.index} de ${progress.total} (${progress.name})… não feche esta tela`
              : "Enviando o vídeo… não feche esta tela"
          }
        />
      ) : items.length === 0 ? (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className={`group flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-7 text-center transition-colors cursor-pointer ${
            dragging ? "border-primary-gold/70" : "border-primary-gold/25 hover:border-primary-gold/55 hover:bg-primary-gold/[0.03]"
          }`}
        >
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-primary-gold/10 text-primary-gold/80 transition-transform group-hover:-translate-y-0.5">
            <LuUpload size={19} />
          </span>
          <span className="text-sm font-medium text-primary-gold/90">Arraste os vídeos para cá</span>
          <span className="rounded-lg bg-primary-gold px-3.5 py-1.5 text-xs font-semibold text-primary-black">Escolher arquivos</span>
        </button>
      ) : (
        <>
          <ul className="flex flex-col gap-2">
            {items.map((item, index) => {
              const preview = previews.get(item.file);
              return (
                <li key={`${item.file.name}-${item.file.size}-${item.file.lastModified}`} className="flex items-center gap-2.5 rounded-xl border border-primary-gold/10 bg-primary-black/40 p-2">
                  <span className="relative block aspect-video w-24 shrink-0 overflow-hidden rounded-lg bg-primary-black">
                    {preview?.url ? (
                      <img src={preview.url} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <span className="flex h-full w-full items-center justify-center text-primary-gold/30">
                        <LuFilm size={18} />
                      </span>
                    )}
                    {preview?.durationSec ? (
                      <span className="absolute bottom-0.5 right-0.5 rounded bg-black/75 px-1 text-[9px] font-semibold tabular-nums text-white">
                        {formatDuration(preview.durationSec)}
                      </span>
                    ) : null}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <input
                      value={item.title}
                      maxLength={80}
                      onChange={(event) => setItems((cur) => cur.map((it, i) => (i === index ? { ...it, title: event.target.value } : it)))}
                      aria-label={`Título de ${item.file.name}`}
                      className={`${field} w-full`}
                    />
                    <span className="truncate text-[10.5px] text-primary-gold/40">
                      {item.file.name} · {formatBytes(item.file.size)}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setItems((cur) => cur.filter((_, i) => i !== index))}
                    aria-label={`Tirar ${item.file.name}`}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-primary-gold/45 hover:bg-primary-gold/10 hover:text-invalid-color cursor-pointer"
                  >
                    <LuX size={15} />
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="grid grid-cols-1 gap-2.5 rounded-xl bg-primary-black/30 p-2.5 sm:grid-cols-2">
            <label className="flex min-w-0 flex-col gap-1">
              <span className="text-[10.5px] uppercase tracking-wider text-primary-gold/45">Jogo</span>
              <GameSelect games={games} value={gameId} onChange={setGameId} label="Jogo dos vídeos" />
            </label>
            {gameId ? (
              <span className="flex items-end pb-2 text-[11px] leading-snug text-primary-gold/45">
                Entram no fim da lista do jogo, nesta ordem.
              </span>
            ) : (
              <label className="flex min-w-0 flex-col gap-1">
                <span className="text-[10.5px] uppercase tracking-wider text-primary-gold/45">Categoria</span>
                <CategoryInput id="upload-category" value={category} onChange={setCategory} categories={categories} />
              </label>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="mr-auto flex items-center gap-1.5 text-xs text-primary-gold/60 hover:text-primary-gold sm:hidden cursor-pointer"
            >
              <LuUpload size={13} /> Adicionar mais
            </button>
            <button type="button" onClick={() => setItems([])} className="px-3 py-2 text-xs text-primary-gold/60 hover:text-primary-gold cursor-pointer">
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => void send()}
              disabled={items.some((i) => !i.title.trim())}
              className="flex items-center gap-1.5 rounded-lg bg-primary-gold px-4 py-2 text-xs font-semibold text-primary-black hover:brightness-110 disabled:opacity-50 cursor-pointer"
            >
              <LuUpload size={14} /> {items.length > 1 ? `Enviar ${items.length} vídeos` : "Enviar vídeo"}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
