"use client";

import { Suspense, use, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import { LuCalendarCheck, LuCheck, LuCirclePlay, LuClock, LuCreditCard, LuFilm, LuLock, LuQrCode, LuRotateCcw, LuVideoOff } from "react-icons/lu";
import { auth } from "@/services/firebaseConfig";
import { rentalApi } from "@/services/rentalApi";
import { formatDateBR } from "@/rental/dates";
import { formatBRL } from "@/rental/money";
import { useRentalCart } from "../../useRentalCart";
import RentalPageShell from "../../rentalPageShell";
import HelpWhatsapp from "../../helpWhatsapp";
import PixPayBox from "../../pixPayBox";

type Video = { id: string; title: string; durationSec?: number; thumbnailUrl?: string; url?: string };
type Data = {
  state: "watch" | "buy" | "locked" | "pending" | "ended" | "no_video";
  gameName: string;
  dueDate: string;
  rentalStatus: string;
  videos: Video[];
  price?: number;
  expiresAt?: number;
  pendingPurchaseId?: string;
};
type Loaded = { state: "loading" } | { state: "error"; message: string } | Data;

const card = "flex flex-col gap-3 rounded-2xl border border-primary-gold/15 bg-secondary-black/60 p-4";
const duration = (sec?: number) => (sec ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}` : "");
const WATCHED_KEY = "carcassonne-videos-watched";

function readWatched(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(WATCHED_KEY) || "[]");
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

/** Situação dos vídeos em uma linha, sempre no topo (o cliente nunca fica em dúvida). */
function StatusBar({ data }: { data: Data }) {
  const due = formatDateBR(data.dueDate);
  const map: Record<Data["state"], { tone: string; icon: React.ReactNode; text: string }> = {
    watch: {
      tone: "border-emerald-400/30 bg-emerald-400/[0.07] text-emerald-200",
      icon: <LuCheck size={15} />,
      text: data.rentalStatus === "picked_up" ? `Liberados até a devolução do jogo (${due})` : "Liberados até a devolução do jogo",
    },
    buy: { tone: "border-primary-gold/30 bg-primary-gold/[0.06] text-primary-gold/90", icon: <LuLock size={15} />, text: "Vídeos não comprados neste aluguel" },
    locked: { tone: "border-primary-gold/20 bg-primary-black/40 text-primary-gold/70", icon: <LuLock size={15} />, text: "Vídeos não comprados neste aluguel" },
    pending: { tone: "border-primary-gold/20 bg-primary-black/40 text-primary-gold/75", icon: <LuClock size={15} />, text: "Liberam assim que o pagamento do pedido for confirmado" },
    ended: { tone: "border-primary-gold/15 bg-primary-black/40 text-primary-gold/60", icon: <LuLock size={15} />, text: "Acesso encerrado: o jogo foi devolvido (ou o aluguel foi cancelado)" },
    no_video: { tone: "border-primary-gold/15 bg-primary-black/40 text-primary-gold/60", icon: <LuVideoOff size={15} />, text: "Este jogo está sem vídeos no momento" },
  };
  const s = map[data.state];
  return (
    <p className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-medium ${s.tone}`}>
      {s.icon}
      {s.text}
    </p>
  );
}

/**
 * Vídeos de como jogar de um aluguel. Abre pelo link do e-mail (sem login) ou
 * por Minha conta. Com os vídeos liberados, lista para assistir; sem, mostra o
 * que vem no pacote e (se ligado) a compra; devolvido, explica que acabou.
 */
function VideoPage({ rentalId }: { rentalId: string }) {
  const params = useSearchParams();
  const token = params.get("t") ?? undefined;
  const returnedPurchase = params.get("compra");
  const cart = useRentalCart();
  const [data, setData] = useState<Loaded>({ state: "loading" });
  const [authReady, setAuthReady] = useState(false);
  const [loggedIn, setLoggedIn] = useState(false);
  const [current, setCurrent] = useState(0);
  const [watched, setWatched] = useState<string[]>([]);
  const videoRef = useRef<HTMLVideoElement>(null);
  // Erro no arquivo: renova o link no máximo uma vez por minuto (sem laço)
  const lastErrorRenew = useRef(0);
  // Compra (Pix na tela ou cartão)
  const [buying, setBuying] = useState<null | { purchaseId: string; pixCode?: string; amount: number }>(null);
  const [buyBusy, setBuyBusy] = useState(false);
  const [buyError, setBuyError] = useState<string | null>(null);

  useEffect(
    () =>
      onAuthStateChanged(auth, (user) => {
        setLoggedIn(!!user);
        setAuthReady(true);
      }),
    [],
  );
  useEffect(() => setWatched(readWatched()), []);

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

  // Links do arquivo expiram: renova sem perder o ponto do vídeo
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
    if (data.state !== "watch" || !("expiresAt" in data) || !data.expiresAt) return;
    const wait = Math.max(30_000, data.expiresAt - Date.now() - 5 * 60_000);
    const timer = window.setTimeout(() => void renew(), wait);
    return () => window.clearTimeout(timer);
  }, [data, renew]);

  // Compra em andamento (Pix na tela, ou voltou do cartão): confere até liberar
  const purchaseId = buying?.purchaseId ?? returnedPurchase ?? ("pendingPurchaseId" in data ? data.pendingPurchaseId : undefined);
  useEffect(() => {
    if (!purchaseId || !loggedIn || data.state === "watch") return;
    let stop = false;
    const tick = async () => {
      const result = await rentalApi.videoPurchaseStatus(purchaseId);
      if (stop) return;
      if (result.ok && result.data.status === "approved") {
        setBuying(null);
        await load();
      }
    };
    void tick();
    const timer = window.setInterval(() => void tick(), 4000);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, [purchaseId, loggedIn, data.state, load]);

  const startBuy = async (channel: "pix" | "checkout") => {
    setBuyBusy(true);
    setBuyError(null);
    const result = await rentalApi.buyVideos(rentalId, channel);
    setBuyBusy(false);
    if (!result.ok) return setBuyError(result.message);
    if (result.data.checkoutUrl) return window.location.assign(result.data.checkoutUrl);
    setBuying({ purchaseId: result.data.purchaseId, pixCode: result.data.pixCode, amount: result.data.amount });
  };

  const choose = (index: number, autoplay = true) => {
    setCurrent(index);
    if (data.state !== "watch" || !("videos" in data)) return;
    const video = data.videos[index];
    if (!video) return;
    void rentalApi.countVideoView(rentalId, token, video.id);
    requestAnimationFrame(() => {
      if (autoplay) void videoRef.current?.play().catch(() => undefined);
    });
  };

  const markWatched = (id: string) => {
    if (watched.includes(id)) return;
    const next = [...watched, id];
    setWatched(next);
    try {
      localStorage.setItem(WATCHED_KEY, JSON.stringify(next));
    } catch {
      // segue sem guardar
    }
  };

  const backHref = "/aluguel/minha-conta";

  return (
    <RentalPageShell title="Como jogar" cartCount={cart.gameIds.length} back={{ href: backHref, label: "Minha conta" }}>
      {data.state === "loading" && (
        <div className={card}>
          <div className="aspect-video w-full animate-pulse rounded-xl bg-primary-gold/[0.06]" />
          <span className="text-sm text-primary-gold/55">Carregando os vídeos…</span>
        </div>
      )}

      {data.state === "error" && (
        <div className={`${card} items-center py-8 text-center`}>
          <LuVideoOff size={26} className="text-primary-gold/60" />
          <h2 className="text-base font-semibold text-primary-gold">Não deu para abrir os vídeos</h2>
          <p className="max-w-sm text-sm text-primary-gold/60">{data.message}</p>
          <div className="flex flex-wrap justify-center gap-2">
            <button type="button" onClick={() => (setData({ state: "loading" }), void load())} className="rounded-xl border border-primary-gold/30 px-4 py-2 text-sm font-semibold text-primary-gold hover:bg-primary-gold/5 cursor-pointer">
              Tentar de novo
            </button>
            <Link href={backHref} className="rounded-xl border border-primary-gold/25 px-4 py-2 text-sm text-primary-gold/80 hover:text-primary-gold">
              Ver meus aluguéis
            </Link>
          </div>
        </div>
      )}

      {data.state !== "loading" && data.state !== "error" && (
        <>
          <div className="flex flex-col gap-1">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-primary-gold/55">
              <LuCirclePlay size={13} /> Vídeos de como jogar
            </span>
            <h2 className="text-xl font-semibold leading-snug text-primary-gold">{data.gameName}</h2>
          </div>
          <StatusBar data={data} />

          {/* Assistir */}
          {data.state === "watch" && data.videos[current]?.url && (
            <div className={card}>
              <video
                ref={videoRef}
                key={data.videos[current].url}
                src={data.videos[current].url}
                controls
                playsInline
                preload="metadata"
                controlsList="nodownload"
                onContextMenu={(event) => event.preventDefault()}
                onError={() => {
                  if (Date.now() - lastErrorRenew.current < 60_000) return;
                  lastErrorRenew.current = Date.now();
                  void renew();
                }}
                onEnded={() => {
                  markWatched(data.videos[current].id);
                  if (current < data.videos.length - 1) choose(current + 1);
                }}
                onTimeUpdate={(event) => {
                  const v = event.currentTarget;
                  if (v.duration && v.currentTime / v.duration > 0.9) markWatched(data.videos[current].id);
                }}
                className="aspect-video w-full rounded-xl bg-black"
              />
              <span className="text-sm font-semibold text-primary-gold">
                {data.videos.length > 1 ? `${current + 1}. ` : ""}
                {data.videos[current].title}
              </span>
            </div>
          )}

          {/* Lista do pacote */}
          {data.videos.length > 0 && (data.state === "watch" ? data.videos.length > 1 : true) && (
            <ol className="flex flex-col gap-2">
              {data.videos.map((video, index) => {
                const locked = data.state !== "watch";
                const active = !locked && index === current;
                return (
                  <li key={video.id}>
                    <button
                      type="button"
                      disabled={locked}
                      onClick={() => choose(index)}
                      className={`flex w-full items-center gap-3 rounded-xl border p-2 text-left transition-colors ${
                        active ? "border-primary-gold/60 bg-primary-gold/[0.08]" : "border-primary-gold/12 bg-secondary-black/40"
                      } ${locked ? "cursor-default" : "hover:border-primary-gold/40 cursor-pointer"}`}
                    >
                      <span className="relative block aspect-video w-28 shrink-0 overflow-hidden rounded-lg bg-primary-black">
                        {video.thumbnailUrl ? (
                           
                          <img src={video.thumbnailUrl} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <span className="flex h-full items-center justify-center text-primary-gold/30">
                            <LuFilm size={18} />
                          </span>
                        )}
                        {locked && <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-white/90"><LuLock size={16} /></span>}
                        {video.durationSec ? (
                          <span className="absolute bottom-1 right-1 rounded bg-black/75 px-1 text-[10px] tabular-nums text-white">{duration(video.durationSec)}</span>
                        ) : null}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-sm text-primary-gold/90">
                          {index + 1}. {video.title}
                        </span>
                        <span className="text-[11px] text-primary-gold/45">
                          {active ? "Tocando agora" : watched.includes(video.id) && !locked ? "✓ Assistido" : locked ? "Bloqueado" : "Toque para assistir"}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          )}

          {/* Comprar depois */}
          {data.state === "buy" && data.price !== undefined && (
            <div className={card}>
              <span className="text-base font-semibold text-primary-gold">
                Liberar {data.videos.length === 1 ? "o vídeo" : `os ${data.videos.length} vídeos`} por {formatBRL(data.price)}
              </span>
              <span className="-mt-1 text-xs leading-relaxed text-primary-gold/60">
                Um pagamento libera todos os vídeos deste jogo, que ficam disponíveis até você devolver o jogo. Se o aluguel for
                cancelado, o valor volta junto.
              </span>
              {buying?.pixCode ? (
                <div className="flex flex-col gap-2">
                  <PixPayBox code={buying.pixCode} amount={buying.amount} />
                  <span className="flex items-center gap-1.5 text-xs text-primary-gold/60">
                    <LuClock size={13} /> Esperando o pagamento… a página libera os vídeos sozinha.
                  </span>
                </div>
              ) : purchaseId && returnedPurchase ? (
                <span className="flex items-center gap-1.5 text-xs text-primary-gold/70">
                  <LuClock size={13} /> Confirmando o pagamento… isso leva alguns segundos.
                </span>
              ) : !loggedIn ? (
                <span className="text-xs text-primary-gold/70">
                  Para comprar,{" "}
                  <Link href={`/aluguel/entrar?next=${encodeURIComponent(`/aluguel/video/${rentalId}${token ? `?t=${token}` : ""}`)}`} className="font-semibold text-primary-gold underline underline-offset-2">
                    entre na sua conta
                  </Link>
                  .
                </span>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button type="button" disabled={buyBusy} onClick={() => void startBuy("pix")} className="flex items-center justify-center gap-2 rounded-xl bg-primary-gold px-4 py-2.5 text-sm font-semibold text-primary-black hover:brightness-110 disabled:opacity-50 cursor-pointer">
                    <LuQrCode size={16} /> Pagar com Pix
                  </button>
                  <button type="button" disabled={buyBusy} onClick={() => void startBuy("checkout")} className="flex items-center justify-center gap-2 rounded-xl border border-primary-gold/30 px-4 py-2.5 text-sm font-semibold text-primary-gold hover:bg-primary-gold/5 disabled:opacity-50 cursor-pointer">
                    <LuCreditCard size={16} /> Cartão (Mercado Pago)
                  </button>
                </div>
              )}
              {buyError && <span className="text-xs text-orange-300">{buyError}</span>}
            </div>
          )}

          {data.state === "locked" && (
            <p className="text-sm leading-relaxed text-primary-gold/60">
              {data.rentalStatus === "awaiting_payment"
                ? "Os vídeos não foram incluídos no pedido. Depois que o pagamento confirmar, volte aqui: se a compra avulsa estiver disponível, ela aparece nesta página."
                : "Os vídeos deste jogo não foram incluídos no pedido. Fale com a equipe do Carcassonne se quiser assistir."}
            </p>
          )}

          {data.state === "ended" && (
            <div className="flex flex-wrap gap-2">
              <Link href="/aluguel" className="flex items-center gap-1.5 rounded-xl bg-primary-gold px-4 py-2 text-sm font-semibold text-primary-black hover:brightness-110">
                <LuRotateCcw size={15} /> Alugar de novo
              </Link>
            </div>
          )}

          {data.state === "watch" && (
            <p className="flex items-start gap-2 text-xs leading-relaxed text-primary-gold/55">
              <LuCalendarCheck size={15} className="mt-0.5 shrink-0" />
              Pode assistir quantas vezes quiser até devolver o jogo. Este link é do seu aluguel: quem alugar o jogo depois recebe outro.
            </p>
          )}
        </>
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
