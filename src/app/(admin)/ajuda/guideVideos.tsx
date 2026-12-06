"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { LuClapperboard, LuFilm, LuPlay, LuPlus, LuRefreshCw, LuX } from "react-icons/lu";
import { useAlert } from "@/contexts/alertProvider";
import { usePermissions } from "@/permissions/PermissionsProvider";
import { rentalApi } from "@/services/rentalApi";
import { HELP_MAIN_VIDEO, type HelpVideo } from "@/help/videos";
import { VideoPicker, VideoThumb, type LibraryVideo } from "../aluguel-admin/videoLibrary";

// Vídeos da Galeria ligados a guias da Ajuda: qualquer admin assiste; quem
// cuida dos vídeos (aluguel.jogos) liga e desliga por aqui ou pela Galeria.

type Ctx = { videos: HelpVideo[] | null; reload: () => void };
const HelpVideosContext = createContext<Ctx>({ videos: null, reload: () => {} });

export function HelpVideosProvider({ children }: { children: ReactNode }) {
  const [videos, setVideos] = useState<HelpVideo[] | null>(null);
  const load = useCallback(() => {
    void rentalApi.helpVideos().then((result) => setVideos(result.ok ? result.data.videos : []));
  }, []);
  useEffect(load, [load]);
  const value = useMemo(() => ({ videos, reload: load }), [videos, load]);
  return <HelpVideosContext.Provider value={value}>{children}</HelpVideosContext.Provider>;
}

/** Quantos vídeos o guia tem (para o selo nas listas). */
export function useGuideVideoCount(guideId: string): number {
  const { videos } = useContext(HelpVideosContext);
  return (videos ?? []).filter((v) => v.guides.includes(guideId)).length;
}

/** Selo pequeno de "tem vídeo" nas linhas de guia. */
export function GuideVideoBadge({ guideId }: { guideId: string }) {
  const count = useGuideVideoCount(guideId);
  if (!count) return null;
  return (
    <span
      title={count === 1 ? "Este guia tem vídeo" : `Este guia tem ${count} vídeos`}
      className="flex shrink-0 items-center gap-1 rounded-full border border-primary-gold/25 px-1.5 py-0.5 text-[10px] text-primary-gold/70"
    >
      <LuFilm size={11} /> {count > 1 ? count : "vídeo"}
    </span>
  );
}

/** Bloco "Vídeos" dentro de um guia. */
export function GuideVideos({ guideId }: { guideId: string }) {
  const { addAlert } = useAlert();
  const { can } = usePermissions();
  const manage = can("aluguel.jogos");
  const { videos, reload } = useContext(HelpVideosContext);
  const list = (videos ?? []).filter((v) => v.guides.includes(guideId));
  const [playing, setPlaying] = useState<{ id: string; url: string } | null>(null);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);

  const play = async (video: HelpVideo) => {
    if (playing?.id === video.id) return setPlaying(null);
    setBusy(true);
    const result = await rentalApi.watchHelpVideo(video.id);
    setBusy(false);
    if (result.ok) setPlaying({ id: video.id, url: result.data.url });
    else addAlert(result.message);
  };

  const link = async (video: LibraryVideo) => {
    setPicking(false);
    setBusy(true);
    const result = await rentalApi.updateVideo(video.id, { helpGuides: [...(video.helpGuides ?? []), guideId] });
    setBusy(false);
    addAlert(result.ok ? `“${video.title}” ligado a este guia.` : result.message);
    if (result.ok) reload();
  };

  const unlink = async (video: HelpVideo) => {
    setBusy(true);
    const result = await rentalApi.updateVideo(video.id, { helpGuides: video.guides.filter((g) => g !== guideId) });
    setBusy(false);
    addAlert(result.ok ? `“${video.title}” saiu deste guia.` : result.message);
    if (result.ok) {
      if (playing?.id === video.id) setPlaying(null);
      reload();
    }
  };

  if (!list.length && !manage) return null;

  return (
    <section className="flex flex-col gap-2.5">
      {list.length > 0 && (
        <ul className={`grid gap-2.5 ${list.length > 1 ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1"}`}>
          {list.map((video) => (
            <li key={video.id} className="flex flex-col gap-1.5 rounded-2xl border border-primary-gold/15 bg-secondary-black/50 p-2.5">
              <div className="relative">
                {playing?.id === video.id ? (
                  <video src={playing.url} controls autoPlay playsInline className="aspect-video w-full rounded-lg bg-black" />
                ) : (
                  <button
                    type="button"
                    onClick={() => void play(video)}
                    disabled={busy}
                    aria-label={`Assistir ${video.title}`}
                    className="group relative block w-full cursor-pointer"
                  >
                    <VideoThumb video={{ title: video.title, durationSec: video.durationSec, thumbnailUrl: video.cover }} />
                    <span className="absolute inset-0 flex items-center justify-center rounded-lg bg-black/0 transition-colors group-hover:bg-black/30">
                      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-black/65 text-white transition-transform group-hover:scale-105">
                        <LuPlay size={20} />
                      </span>
                    </span>
                  </button>
                )}
                {manage && (
                  <button
                    type="button"
                    onClick={() => void unlink(video)}
                    disabled={busy}
                    title="Tirar deste guia"
                    aria-label={`Tirar ${video.title} deste guia`}
                    className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/70 text-white/75 hover:text-white cursor-pointer disabled:opacity-40"
                  >
                    <LuX size={13} />
                  </button>
                )}
              </div>
              <span className="flex items-center gap-1.5 px-0.5 text-sm font-medium text-primary-gold/90">
                <LuFilm size={13} className="shrink-0 text-primary-gold/55" />
                <span className="truncate">{video.title}</span>
              </span>
            </li>
          ))}
        </ul>
      )}

      {manage &&
        (picking ? (
          <VideoPicker
            exclude={new Set(list.map((v) => v.id))}
            gameNames={new Map()}
            onPick={(video) => void link(video)}
            onClose={() => setPicking(false)}
            describe={(video) =>
              video.helpGuides?.length
                ? `Em ${video.helpGuides.length} ${video.helpGuides.length === 1 ? "guia" : "guias"} da Ajuda`
                : video.gameId
                  ? "Vídeo de jogo"
                  : (video.category ?? "Sem categoria")
            }
          />
        ) : (
          <button
            type="button"
            onClick={() => setPicking(true)}
            disabled={busy || videos === null}
            className="flex w-fit items-center gap-1.5 rounded-lg border border-dashed border-primary-gold/30 px-3 py-1.5 text-xs text-primary-gold/60 transition-colors hover:border-primary-gold/60 hover:text-primary-gold disabled:opacity-40 cursor-pointer"
          >
            <LuPlus size={13} /> {list.length ? "Ligar outro vídeo da Galeria" : "Ligar um vídeo da Galeria a este guia"}
          </button>
        ))}
    </section>
  );
}

/**
 * Vídeo principal da Ajuda, logo abaixo da busca: o que ensina o básico.
 * Todo admin assiste; quem cuida dos vídeos (aluguel.jogos) escolhe, troca ou
 * tira. Sem vídeo, quem cuida vê um espaço para escolher um da Galeria.
 */
export function MainHelpVideo() {
  const { addAlert } = useAlert();
  const { can } = usePermissions();
  const manage = can("aluguel.jogos");
  const { videos, reload } = useContext(HelpVideosContext);
  const main = (videos ?? []).find((v) => v.guides.includes(HELP_MAIN_VIDEO)) ?? null;
  const [url, setUrl] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);

  if (videos === null || (!main && !manage)) return null;

  const play = async () => {
    if (!main) return;
    setBusy(true);
    const result = await rentalApi.watchHelpVideo(main.id);
    setBusy(false);
    if (result.ok) setUrl(result.data.url);
    else addAlert(result.message);
  };

  /** Tira a marca de vídeo principal (sem mexer nos guias do vídeo). */
  const clear = async (video: HelpVideo) => {
    const result = await rentalApi.updateVideo(video.id, { helpGuides: video.guides.filter((g) => g !== HELP_MAIN_VIDEO) });
    if (!result.ok) addAlert(result.message);
    return result.ok;
  };

  const choose = async (video: LibraryVideo) => {
    setPicking(false);
    setBusy(true);
    if (main && !(await clear(main))) return setBusy(false);
    const result = await rentalApi.updateVideo(video.id, { helpGuides: [...(video.helpGuides ?? []), HELP_MAIN_VIDEO] });
    setBusy(false);
    addAlert(result.ok ? `“${video.title}” agora é o vídeo principal da Ajuda.` : result.message);
    setUrl(null);
    reload();
  };

  const remove = async () => {
    if (!main) return;
    setBusy(true);
    const ok = await clear(main);
    setBusy(false);
    if (!ok) return;
    addAlert("O vídeo saiu do topo da Ajuda (continua na Galeria).");
    setUrl(null);
    reload();
  };

  const picker = picking && (
    <VideoPicker
      exclude={new Set(main ? [main.id] : [])}
      gameNames={new Map()}
      onPick={(video) => void choose(video)}
      onClose={() => setPicking(false)}
      describe={(video) => (video.gameId ? "Vídeo de jogo" : (video.category ?? "Sem categoria"))}
    />
  );

  if (!main)
    return (
      <div className="flex w-full flex-col gap-2 text-left">
        {picker || (
          <button
            type="button"
            onClick={() => setPicking(true)}
            disabled={busy}
            className="group flex w-full cursor-pointer items-center gap-3.5 rounded-2xl border-2 border-dashed border-primary-gold/25 bg-secondary-black/30 px-4 py-5 text-left transition-colors hover:border-primary-gold/55 hover:bg-secondary-black/60 disabled:opacity-40"
          >
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary-gold/10 text-primary-gold/70 ring-1 ring-primary-gold/20 transition-colors group-hover:text-primary-gold">
              <LuClapperboard size={22} />
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="flex items-center gap-1.5 text-sm font-semibold text-primary-gold/85 group-hover:text-primary-gold">
                <LuPlus size={14} /> Adicionar o vídeo principal
              </span>
              <span className="mt-0.5 text-xs leading-snug text-primary-gold/45">
                Escolha um vídeo da Galeria que ensine o básico do admin. Ele aparece aqui, abaixo da busca, para todos.
              </span>
            </span>
          </button>
        )}
      </div>
    );

  return (
    <section className="flex w-full flex-col gap-2 text-left" aria-label="Vídeo principal da Ajuda">
      <div className="overflow-hidden rounded-2xl border border-primary-gold/20 bg-secondary-black/50 p-2.5">
        {url ? (
          <video src={url} controls autoPlay playsInline className="aspect-video w-full rounded-lg bg-black" />
        ) : (
          <button type="button" onClick={() => void play()} disabled={busy} aria-label={`Assistir ${main.title}`} className="group relative block w-full cursor-pointer">
            <VideoThumb video={{ title: main.title, durationSec: main.durationSec, thumbnailUrl: main.cover }} />
            <span className="absolute inset-0 flex items-center justify-center rounded-lg bg-black/10 transition-colors group-hover:bg-black/30">
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-primary-gold text-primary-black shadow-lg transition-transform group-hover:scale-105">
                <LuPlay size={24} className="translate-x-0.5" />
              </span>
            </span>
          </button>
        )}
        <div className="flex flex-wrap items-center gap-2 px-0.5 pt-2">
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-primary-gold/45">Comece por aqui</span>
            <span className="truncate text-sm font-medium text-primary-gold/90">{main.title}</span>
          </span>
          {manage && !picking && (
            <span className="flex shrink-0 gap-1.5">
              <button
                type="button"
                onClick={() => setPicking(true)}
                disabled={busy}
                className="flex items-center gap-1.5 rounded-lg border border-primary-gold/25 px-2.5 py-1.5 text-xs text-primary-gold/65 transition-colors hover:border-primary-gold/60 hover:text-primary-gold disabled:opacity-40 cursor-pointer"
              >
                <LuRefreshCw size={12} /> Trocar
              </button>
              <button
                type="button"
                onClick={() => void remove()}
                disabled={busy}
                className="flex items-center gap-1.5 rounded-lg border border-primary-gold/25 px-2.5 py-1.5 text-xs text-primary-gold/65 transition-colors hover:border-invalid-color/60 hover:text-invalid-color disabled:opacity-40 cursor-pointer"
              >
                <LuX size={12} /> Tirar
              </button>
            </span>
          )}
        </div>
      </div>
      {picker}
    </section>
  );
}
