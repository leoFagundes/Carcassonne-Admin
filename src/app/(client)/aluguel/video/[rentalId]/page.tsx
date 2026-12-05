"use client";

import { Suspense, use, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import { LuCalendarCheck, LuCirclePlay, LuLock, LuRotateCcw, LuVideoOff } from "react-icons/lu";
import { auth } from "@/services/firebaseConfig";
import { rentalApi } from "@/services/rentalApi";
import { formatDateBR } from "@/rental/dates";
import { useRentalCart } from "../../useRentalCart";
import RentalPageShell from "../../rentalPageShell";
import HelpWhatsapp from "../../helpWhatsapp";

type Loaded =
  | { state: "loading" }
  | { state: "ok"; url: string; expiresAt: number; gameName: string; dueDate: string; status: string }
  | { state: "not_yet" | "ended" | "no_video"; gameName: string }
  | { state: "error"; message: string };

const card = "flex flex-col gap-3 rounded-2xl border border-primary-gold/15 bg-secondary-black/60 p-4";

/**
 * Vídeo de como jogar de um aluguel. Abre pelo link do e-mail (sem login) ou
 * por Minha conta. Só funciona enquanto o jogo está alugado: devolvido, o
 * acesso acaba e a página explica.
 */
function VideoPage({ rentalId }: { rentalId: string }) {
  const token = useSearchParams().get("t") ?? undefined;
  const cart = useRentalCart();
  const [data, setData] = useState<Loaded>({ state: "loading" });
  const [authReady, setAuthReady] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  // Espera saber se há alguém logado (a conta dona também entra sem o código)
  useEffect(() => onAuthStateChanged(auth, () => setAuthReady(true)), []);

  const load = useCallback(
    async (refresh = false) => {
      const result = await rentalApi.watchVideo(rentalId, token, refresh);
      if (!result.ok) return setData({ state: "error", message: result.message });
      setData(result.data);
    },
    [rentalId, token],
  );

  useEffect(() => {
    if (authReady) void load();
  }, [authReady, load]);

  // O link do arquivo expira: perto do fim (ou se der erro), pega outro sem perder o ponto do vídeo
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
    const wait = Math.max(30_000, data.expiresAt - Date.now() - 5 * 60_000);
    const timer = window.setTimeout(() => void renew(), wait);
    return () => window.clearTimeout(timer);
  }, [data, renew]);

  return (
    <RentalPageShell title="Como jogar" cartCount={cart.gameIds.length} back={{ href: "/aluguel/minha-conta", label: "Minha conta" }}>
      {data.state === "loading" && (
        <div className={card}>
          <div className="aspect-video w-full animate-pulse rounded-xl bg-primary-gold/[0.06]" />
          <span className="text-sm text-primary-gold/55">Carregando o vídeo…</span>
        </div>
      )}

      {data.state === "ok" && (
        <div className={card}>
          <div className="flex flex-col gap-0.5">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-primary-gold/55">
              <LuCirclePlay size={13} /> Vídeo de como jogar
            </span>
            <h2 className="text-lg font-semibold leading-snug text-primary-gold">{data.gameName}</h2>
          </div>
          <video
            ref={videoRef}
            key={data.url}
            src={data.url}
            controls
            playsInline
            preload="metadata"
            controlsList="nodownload"
            disablePictureInPicture={false}
            onContextMenu={(event) => event.preventDefault()}
            onError={() => void renew()}
            className="aspect-video w-full rounded-xl bg-black"
          />
          <p className="flex items-start gap-2 rounded-xl bg-primary-gold/[0.05] px-3 py-2.5 text-xs leading-relaxed text-primary-gold/70">
            <LuCalendarCheck size={15} className="mt-0.5 shrink-0 text-primary-gold/60" />
            <span>
              O vídeo fica liberado enquanto o jogo estiver com você
              {data.status === "picked_up" ? `: até a devolução (${formatDateBR(data.dueDate)})` : ", do pedido confirmado até a devolução"}. Pode
              assistir quantas vezes quiser.
            </span>
          </p>
        </div>
      )}

      {(data.state === "ended" || data.state === "not_yet" || data.state === "no_video" || data.state === "error") && (
        <div className={`${card} items-center py-8 text-center`}>
          <span className="flex h-12 w-12 items-center justify-center rounded-full border border-primary-gold/20 bg-primary-gold/[0.06] text-primary-gold/70">
            {data.state === "no_video" ? <LuVideoOff size={22} /> : data.state === "ended" ? <LuLock size={22} /> : <LuCirclePlay size={22} />}
          </span>
          <h2 className="text-base font-semibold text-primary-gold">
            {data.state === "ended"
              ? "Acesso encerrado"
              : data.state === "not_yet"
                ? "Falta confirmar o pagamento"
                : data.state === "no_video"
                  ? "Este jogo não tem vídeo"
                  : "Não deu para abrir o vídeo"}
          </h2>
          <p className="max-w-sm text-sm leading-relaxed text-primary-gold/60">
            {data.state === "ended"
              ? `O vídeo de ${data.gameName} fica liberado só enquanto o jogo está alugado. Ele já foi devolvido (ou o aluguel foi cancelado).`
              : data.state === "not_yet"
                ? `O vídeo de ${data.gameName} libera assim que o pagamento do pedido for confirmado.`
                : data.state === "no_video"
                  ? `${data.gameName} está sem vídeo de como jogar no momento.`
                  : "message" in data
                    ? data.message
                    : ""}
          </p>
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            {data.state === "ended" && (
              <Link
                href="/aluguel"
                className="flex items-center gap-1.5 rounded-xl bg-primary-gold px-4 py-2 text-sm font-semibold text-primary-black hover:brightness-110"
              >
                <LuRotateCcw size={15} /> Alugar de novo
              </Link>
            )}
            {data.state === "error" && (
              <button
                type="button"
                onClick={() => {
                  setData({ state: "loading" });
                  void load();
                }}
                className="rounded-xl border border-primary-gold/30 px-4 py-2 text-sm font-semibold text-primary-gold hover:bg-primary-gold/5 cursor-pointer"
              >
                Tentar de novo
              </button>
            )}
            <Link
              href="/aluguel/minha-conta"
              className="rounded-xl border border-primary-gold/25 px-4 py-2 text-sm text-primary-gold/80 hover:border-primary-gold/50 hover:text-primary-gold"
            >
              Ver meus aluguéis
            </Link>
          </div>
        </div>
      )}

      <HelpWhatsapp />
    </RentalPageShell>
  );
}

export default function Page({ params }: { params: Promise<{ rentalId: string }> }) {
  const { rentalId } = use(params);
  return (
    <Suspense fallback={null}>
      <VideoPage rentalId={rentalId} />
    </Suspense>
  );
}
