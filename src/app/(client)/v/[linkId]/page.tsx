"use client";

import { use, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { LuCirclePlay, LuClock, LuLock } from "react-icons/lu";
import { rentalApi } from "@/services/rentalApi";
import { timeLeftLabel } from "@/rental/videos";

type Loaded =
  | { state: "loading" }
  | { state: "ok"; url: string; expiresAt: number; linkExpiresAt: number; title: string }
  | { state: "expired" | "revoked" | "no_video" }
  | { state: "error"; message: string };

const formatWhen = (ms: number) =>
  new Date(ms)
    .toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
    .replace(", ", " às ");

/**
 * Link especial de um vídeo (criado em Configurações → Galeria → Vídeos).
 * Funciona sem login até o prazo do link; depois, explica que expirou.
 */
function SharedVideo({ linkId }: { linkId: string }) {
  const [data, setData] = useState<Loaded>({ state: "loading" });
  const [now, setNow] = useState(() => Date.now());
  const videoRef = useRef<HTMLVideoElement>(null);

  const load = useCallback(
    async (refresh = false) => {
      const result = await rentalApi.watchShared(linkId, refresh);
      if (!result.ok) return setData({ state: "error", message: result.message });
      setData(result.data);
    },
    [linkId],
  );

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  // O link do arquivo vence antes do link especial: renova sem perder o ponto do vídeo
  const renew = useCallback(async () => {
    const video = videoRef.current;
    const at = video?.currentTime ?? 0;
    const playing = video ? !video.paused : false;
    await load(true);
    requestAnimationFrame(() => {
      const next = videoRef.current;
      if (!next) return;
      next.currentTime = at;
      if (playing) void next.play().catch(() => undefined);
    });
  }, [load]);

  useEffect(() => {
    if (data.state !== "ok") return;
    const wait = Math.max(15_000, data.expiresAt - Date.now() - 2 * 60_000);
    const timer = window.setTimeout(() => void renew(), wait);
    return () => window.clearTimeout(timer);
  }, [data, renew]);

  return (
    <main className="relative z-10 mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 pb-14 pt-6 text-primary-gold">
      <div className="flex flex-col items-center gap-1 text-center">
        <span className="text-[11px] font-semibold uppercase tracking-[0.25em] text-primary-gold/55">Carcassonne Pub</span>
        <h1 className="text-3xl text-primary-gold">Vídeo</h1>
      </div>

      {data.state === "loading" && (
        <div className="flex flex-col gap-3 rounded-2xl border border-primary-gold/15 bg-secondary-black/60 p-4">
          <div className="aspect-video w-full animate-pulse rounded-xl bg-primary-gold/[0.06]" />
          <span className="text-sm text-primary-gold/55">Carregando o vídeo…</span>
        </div>
      )}

      {data.state === "ok" && (
        <div className="flex flex-col gap-3 rounded-2xl border border-primary-gold/15 bg-secondary-black/60 p-4">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-primary-gold/55">
            <LuCirclePlay size={13} /> Enviado pela equipe do Carcassonne
          </span>
          <h2 className="-mt-1 text-lg font-semibold leading-snug">{data.title}</h2>
          <video
            ref={videoRef}
            key={data.url}
            src={data.url}
            controls
            playsInline
            preload="metadata"
            controlsList="nodownload"
            onContextMenu={(event) => event.preventDefault()}
            onError={() => void renew()}
            className="aspect-video w-full rounded-xl bg-black"
          />
          <p className="flex items-start gap-2 rounded-xl bg-primary-gold/[0.05] px-3 py-2.5 text-xs leading-relaxed text-primary-gold/70">
            <LuClock size={15} className="mt-0.5 shrink-0 text-primary-gold/60" />
            <span>
              Este link vale até <strong className="text-primary-gold/90">{formatWhen(data.linkExpiresAt)}</strong> (
              {timeLeftLabel(data.linkExpiresAt, now)}). Depois disso, o vídeo deixa de abrir por aqui.
            </span>
          </p>
        </div>
      )}

      {data.state !== "loading" && data.state !== "ok" && (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-primary-gold/15 bg-secondary-black/60 px-4 py-8 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full border border-primary-gold/20 bg-primary-gold/[0.06] text-primary-gold/70">
            <LuLock size={22} />
          </span>
          <h2 className="text-base font-semibold">
            {data.state === "expired" || data.state === "revoked"
              ? "Este link expirou"
              : data.state === "no_video"
                ? "Este vídeo não está mais disponível"
                : "Não deu para abrir o vídeo"}
          </h2>
          <p className="max-w-sm text-sm leading-relaxed text-primary-gold/60">
            {data.state === "expired" || data.state === "revoked"
              ? "O link que você recebeu tinha prazo e não vale mais. Se ainda precisar do vídeo, peça um novo para a equipe do Carcassonne."
              : data.state === "no_video"
                ? "O vídeo foi retirado. Fale com a equipe do Carcassonne se precisar dele."
                : data.state === "error"
                  ? data.message
                  : ""}
          </p>
          <Link href="/" className="rounded-xl border border-primary-gold/25 px-4 py-2 text-sm text-primary-gold/80 hover:border-primary-gold/50 hover:text-primary-gold">
            Ir para o site do Carcassonne
          </Link>
        </div>
      )}
    </main>
  );
}

export default function Page({ params }: { params: Promise<{ linkId: string }> }) {
  const { linkId } = use(params);
  return <SharedVideo linkId={linkId} />;
}
