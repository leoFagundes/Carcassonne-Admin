"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAlert } from "@/contexts/alertProvider";
import { FiCalendar, FiCheckCircle, FiTrash2 } from "react-icons/fi";
import { LuBookOpen, LuCheck, LuScrollText, LuShoppingBag } from "react-icons/lu";
import ShowcaseImage from "@/components/showcase/showcaseImage";
import { BOARDGAME_PLACEHOLDER } from "@/app/(client)/clientCollection/collectionUtils";
import type {
  RentalGameType,
  RentalRulesType,
  RentalSettingsType,
} from "@/types";
import RentalGameRepository from "@/services/repositories/RentalGameRepository";
import RentalConfigRepository from "@/services/repositories/RentalConfigRepository";
import { accountApi, rentalApi } from "@/services/rentalApi";
import {
  allowsAfter,
  availabilityFor,
  availabilityOptions,
  blockReason,
  dueDateFor,
  gapDaysOf,
  isExtraOpenDay,
  type BlockReason,
} from "@/rental/availability";
import { withLiveBookings } from "@/rental/payments";
import { addDays, diffDays, formatDateBR, todaySP, weekdayOf } from "@/rental/dates";

const FULL_WEEKDAYS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
import { formatBRL } from "@/rental/money";
import {
  isProfileComplete,
  ORDER_ERROR_MESSAGES,
  type OrderErrorCode,
} from "@/rental/orders";
import { withNext } from "@/rental/navigation";
import {
  clearPendingOrder,
  rememberPendingOrder,
  takePendingOrder,
} from "@/rental/pendingOrder";
import { useRentalCart } from "../useRentalCart";
import { useIsRentalAdmin, visibleToViewer } from "../useIsRentalAdmin";
import { useRentalCustomer } from "../useRentalCustomer";
import RentalPageShell from "../rentalPageShell";
import HelpWhatsapp from "../helpWhatsapp";
import RentalSteps from "../rentalSteps";
import { CopyCode, NextSteps, dayLabel } from "../orderBits";
import { RulesLink } from "../rulesSheet";
import { formatRulesVersion } from "@/rental/rulesVersion";
import {
  maxPeriodsFor,
  periodLabel,
  periodPricing,
  stretched,
} from "@/rental/extension";
import { PriceTag } from "../priceTag";
import PeriodPicker from "../periodPicker";
import { VideoAddon, VideoOfferDialog } from "../videoAddon";
import { gameHasVideos, packPrice, sanitizeVideoSettings } from "@/rental/videoPack";

type Game = RentalGameType & { id: string };

const WEEKDAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const card =
  "bg-secondary-black/60 border border-primary-gold/15 rounded-xl p-4 flex flex-col gap-3";
const heading =
  "text-[11px] font-semibold uppercase tracking-widest text-primary-gold/60";
const smallBtn =
  "h-8 px-3 rounded-full border border-primary-gold/40 text-xs text-primary-gold hover:bg-primary-gold/10 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed";
const mainBtn =
  "h-11 px-4 rounded-xl bg-primary-gold text-primary-black text-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center";
const ghostBtn =
  "h-11 px-4 rounded-xl border border-primary-gold/40 text-primary-gold text-sm font-semibold hover:bg-primary-gold/10 transition-colors inline-flex items-center justify-center";

/** Por que o jogo não sai nessa data, em palavras do cliente. */
function reasonText(r: BlockReason, gapDays: number): string {
  if (r.kind === "no_copies")
    return "Este jogo está sem cópias disponíveis no momento.";
  const all =
    r.copies > 1 ? `As ${r.copies} cópias estão ocupadas nessa data. ` : "";
  const gap =
    gapDays > 1
      ? ` O pub deixa ${gapDays} dias de folga entre um aluguel e outro.`
      : "";
  if (r.kind === "with_customer")
    return `${all}Está com outro cliente até ${formatDateBR(r.until)}.${gap}`;
  if (r.kind === "reserved") {
    return `${all}Já reservado por outro cliente de ${formatDateBR(r.from)} a ${formatDateBR(r.to)}.${gap}`;
  }
  if (r.kind === "ahead") {
    return `${all}Outro cliente já reservou a partir de ${formatDateBR(r.from)}, e o pub só libera novas reservas para depois dele.`;
  }
  return `${all}Já reservado de ${formatDateBR(r.from)} a ${formatDateBR(r.to)}, e o pub não permite reservar para depois de outro cliente.`;
}

/** Checkout do aluguel: revisão do carrinho, data de retirada e confirmação. */
export default function PedidoPage() {
  const router = useRouter();
  const cart = useRentalCart();
  const isAdmin = useIsRentalAdmin();
  const { user, customer, loading, emailVerified, reloadUser } =
    useRentalCustomer();
  const [games, setGames] = useState<Game[] | null>(null);
  const [settings, setSettings] = useState<RentalSettingsType | null>(null);
  const [rules, setRules] = useState<RentalRulesType | null>(null);
  const [today, setToday] = useState(() => todaySP());
  const [chosenDate, setChosenDate] = useState<string | null>(null);
  // Calendário completo (com o período do aluguel): recolhido, abre por um toque
  const [accepted, setAccepted] = useState(false);
  // Tentou seguir sem aceitar as regras: aviso + destaque na caixa
  const { addAlert } = useAlert();
  const acceptRef = useRef<HTMLDivElement>(null);
  const [acceptNudge, setAcceptNudge] = useState(false);
  useEffect(() => {
    if (!acceptNudge) return;
    const timer = window.setTimeout(() => setAcceptNudge(false), 2400);
    return () => window.clearTimeout(timer);
  }, [acceptNudge]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [flaggedId, setFlaggedId] = useState<string | null>(null);
  const [verifyMsg, setVerifyMsg] = useState<string | null>(null);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const [createdOrderId, setCreatedOrderId] = useState<string | null>(null);
  const [channel, setChannel] = useState<"pix" | "checkout">("pix");
  const [done, setDone] = useState<{
    code: string;
    startDate: string;
    dueDate?: string;
    total: number;
  } | null>(null);

  // Voltou do Mercado Pago (botão voltar, página recarregada ou restaurada do cache):
  // o pedido já existe, então a tela certa é a página dele, não um checkout travado.
  useEffect(() => {
    const pending = takePendingOrder();
    if (pending)
      router.replace(`/aluguel/pedido/${encodeURIComponent(pending)}`);
  }, [router]);
  useEffect(() => {
    if (!createdOrderId) return;
    const onShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      clearPendingOrder();
      setRedirecting(false);
      router.replace(`/aluguel/pedido/${encodeURIComponent(createdOrderId)}`);
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, [createdOrderId, router]);

  useEffect(() => RentalGameRepository.subscribeToAll(setGames), []);
  useEffect(() => RentalConfigRepository.subscribeSettings(setSettings), []);
  useEffect(() => RentalConfigRepository.subscribeRules(setRules), []);
  useEffect(() => {
    const id = setInterval(() => setToday(todaySP()), 60_000);
    return () => clearInterval(id);
  }, []);

  // Dias fechados do pub (Configurações → Geral): sem retirada, com o motivo no calendário
  const closedReason = useMemo(
    () => new Map((settings?.closedDays ?? []).map((day) => [day.date, day.reason ?? ""])),
    [settings],
  );
  const dates = useMemo(() => {
    if (!settings) return [];
    return Array.from({ length: settings.maxAdvanceDays + 1 }, (_, i) => {
      const date = addDays(today, i);
      return {
        date,
        // Dia da semana com retirada, ou data aberta à parte (Configurações → Geral); dia fechado vale mais
        enabled: (settings.pickupWeekdays.includes(weekdayOf(date)) || isExtraOpenDay(date, settings)) && !closedReason.has(date),
      };
    });
  }, [settings, today, closedReason]);

  const startDate = useMemo(() => {
    const chosen = dates.find((d) => d.date === chosenDate && d.enabled);
    return chosen?.date ?? dates.find((d) => d.enabled)?.date ?? null;
  }, [dates, chosenDate]);

  const items = useMemo(
    () =>
      cart.gameIds.map((id) => {
        const game = games?.find((g) => g.id === id);
        // Jogo de teste só vale para admin (para o cliente é como se tivesse saído)
        return { id, game: game && visibleToViewer(game, isAdmin) ? game : null };
      }),
    [cart.gameIds, games, isAdmin],
  );

  const validGames = items.flatMap((i) => (i.game ? [i.game] : []));
  const hasInvalid = items.some((i) => !i.game);
  const tooMany = !!settings && cart.gameIds.length > settings.maxGamesPerOrder;
  // Mais tempo: os períodos escolhidos (limitados ao que o jogo aceita hoje)
  const periodsFor = (g: Game) =>
    Math.min(cart.periodsOf(g.id), maxPeriodsFor(g, settings));
  /** O jogo com o prazo do tempo escolhido (disponibilidade, devolução e calendário). */
  const timed = (g: Game) => stretched(g, periodsFor(g));
  // Mesmo cálculo do servidor: a promoção que valer hoje (do jogo ou de todos) e os períodos a mais
  const pricingOf = (g: Game) =>
    periodPricing(g, settings, today, periodsFor(g));
  // Vídeos de como jogar: pacote pago marcado (os grátis vêm sempre, sem custo)
  const paidPack = (g: Game) => (gameHasVideos(g) ? packPrice(g, settings) : 0);
  const videoPriceOf = (g: Game) => (paidPack(g) > 0 && cart.hasVideo(g.id) ? paidPack(g) : 0);
  const chosenVideos = validGames.filter((g) => videoPriceOf(g) > 0).map((g) => g.id);
  const total = validGames.reduce((sum, g) => sum + pricingOf(g).price + videoPriceOf(g), 0);
  const fullTotal = validGames.reduce(
    (sum, g) => sum + (pricingOf(g).listPrice ?? pricingOf(g).price) + videoPriceOf(g),
    0,
  );
  // Aviso antes de pagar: uma vez por pedido (volta se o pedido mudar)
  const [videoOffer, setVideoOffer] = useState(false);
  const [offerDoneFor, setOfferDoneFor] = useState("");
  const offerKey = `${cart.gameIds.join(",")}|${chosenVideos.join(",")}`;
  const notChosenPaid = validGames.filter((g) => paidPack(g) > 0 && !cart.hasVideo(g.id));
  const chosenPeriods = Object.fromEntries(
    validGames
      .filter((g) => periodsFor(g) > 1)
      .map((g) => [g.id, periodsFor(g)]),
  );

  function changeDate(date: string) {
    setChosenDate(date);
    setError(null);
    setFlaggedId(null);
  }

  async function resend() {
    setVerifyBusy(true);
    const result = await accountApi.sendVerification("aluguel");
    setVerifyMsg(result.ok ? "E-mail de confirmação enviado." : result.message);
    setVerifyBusy(false);
  }

  async function confirmedEmail() {
    setVerifyBusy(true);
    try {
      await reloadUser();
      setVerifyMsg(null);
    } catch {
      setVerifyMsg("Não foi possível verificar agora. Tente novamente.");
    }
    setVerifyBusy(false);
  }

  const online = settings?.onlinePayment?.enabled === true;
  // "Pix aqui na tela" (QR na hora) além do Mercado Pago; o admin pode desligar.
  const pixDirect = online && settings?.onlinePayment?.pixDirect !== false;
  const payChannel = pixDirect ? channel : "checkout";

  async function submit(addedVideos?: string[]) {
    if (!settings || !rules || !startDate || sending) return;
    if (!user) {
      router.push("/aluguel/entrar?next=/aluguel/pedido");
      return;
    }
    if (!isProfileComplete(customer, settings.requireCpf)) {
      router.push(withNext("/aluguel/minha-conta", "/aluguel/pedido"));
      return;
    }
    if (!emailVerified) return;
    if (!accepted) {
      addAlert("Para continuar, marque que leu e aceita as regras do aluguel.");
      acceptRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      setAcceptNudge(true);
      return;
    }
    // Vídeos pagos não marcados: oferece antes de pagar (se ligado em Regras)
    if (
      addedVideos === undefined &&
      sanitizeVideoSettings(settings.videos).askBeforePayment &&
      notChosenPaid.length > 0 &&
      offerDoneFor !== offerKey
    ) {
      setVideoOffer(true);
      return;
    }
    const videosToSend = [...new Set([...chosenVideos, ...(addedVideos ?? [])])];
    setSending(true);
    setError(null);
    setFlaggedId(null);
    const result = await rentalApi.createOrder({
      gameIds: cart.gameIds,
      startDate,
      rulesVersion: rules.version,
      ...(Object.keys(chosenPeriods).length ? { periods: chosenPeriods } : {}),
      ...(videosToSend.length ? { videos: videosToSend } : {}),
      ...(online ? { paymentChannel: payChannel } : {}),
    });
    if (!result.ok || !online) setSending(false);
    if (result.ok) {
      cart.clear();
      if (online) {
        rememberPendingOrder(result.data.orderId);
        setCreatedOrderId(result.data.orderId);
        setRedirecting(true);
        if (result.data.pixCode) {
          // Pix na tela: o QR aparece na página do pedido e atualiza sozinho.
          router.push(
            `/aluguel/pedido/${encodeURIComponent(result.data.orderId)}`,
          );
        } else if (result.data.checkoutUrl) {
          // Segue para o Mercado Pago na mesma aba.
          window.location.assign(result.data.checkoutUrl);
        } else {
          // Pedido criado, mas sem link de pagamento: a página do pedido reabre o checkout.
          router.push(
            `/aluguel/pedido/${encodeURIComponent(result.data.orderId)}`,
          );
        }
        return;
      }
      const dues = validGames
        .map((g) =>
          dueDateFor(
            startDate,
            timed(g).rentalDays,
            availabilityOptions(settings),
          ),
        )
        .sort();
      setDone({ code: result.data.code, startDate, dueDate: dues[0], total });
      return;
    }
    const known = ORDER_ERROR_MESSAGES[result.code as OrderErrorCode];
    setError(result.message || known || "Erro inesperado. Tente novamente.");
    setFlaggedId(result.gameId ?? null);
  }

  const dataReady = games !== null && settings !== null && rules !== null;
  const needsLogin = !loading && !user;
  const needsProfile =
    !loading &&
    !!user &&
    !!settings &&
    !isProfileComplete(customer, settings.requireCpf);
  const needsVerify = !loading && !!user && !emailVerified && !needsProfile;
  const blocked =
    !dataReady ||
    loading ||
    sending ||
    cart.gameIds.length === 0 ||
    hasInvalid ||
    tooMany ||
    !startDate ||
    settings?.isEnabled === false ||
    // Sem aceitar as regras o botão continua ativo: o clique avisa o que falta
    (!needsLogin && !needsProfile && needsVerify);

  let buttonLabel = online
    ? payChannel === "pix"
      ? "Gerar o Pix"
      : "Ir para o pagamento"
    : "Confirmar aluguel";
  if (sending)
    buttonLabel = online
      ? payChannel === "pix"
        ? "Gerando o Pix..."
        : "Abrindo o pagamento..."
      : "Enviando...";
  else if (needsLogin) buttonLabel = "Entrar ou criar conta";
  else if (needsProfile) buttonLabel = "Completar cadastro";

  const avOpts = availabilityOptions(settings);
  const liveGames = validGames.map((g) =>
    withLiveBookings(timed(g), Date.now()),
  );
  /** Primeira/última data liberada para retirada em que o jogo está livre (para sugerir). */
  const okOn = (game: Game, date: string) =>
    availabilityFor(
      withLiveBookings(timed(game), Date.now()),
      date,
      today,
      avOpts,
    ).ok;
  /** Com n períodos, a cópia está livre na data escolhida? */
  const freeFor = (game: Game, n: number) =>
    !!startDate &&
    availabilityFor(
      withLiveBookings(stretched(game, n), Date.now()),
      startDate,
      today,
      avOpts,
    ).ok;
  const busyDates = new Set(
    dates
      .filter(
        (d) =>
          d.enabled &&
          liveGames.some((g) => !availabilityFor(g, d.date, today, avOpts).ok),
      )
      .map((d) => d.date),
  );
  const returnDates = startDate
    ? validGames.map((g) => dueDateFor(startDate, timed(g).rentalDays, avOpts))
    : [];
  const firstReturn = returnDates.length
    ? [...returnDates].sort()[0]
    : undefined;
  // Período do aluguel no calendário: da retirada até a última devolução.
  const lastReturn = returnDates.length
    ? [...returnDates].sort().at(-1)
    : undefined;
  const returnSet = new Set(returnDates);
  // Passou da antecedência máxima: mais dias, sem clique, só para mostrar o período.
  const extraDates: string[] = [];
  if (lastReturn && dates.length) {
    for (
      let d = addDays(dates[dates.length - 1].date, 1);
      d <= lastReturn;
      d = addDays(d, 1)
    ) {
      extraDates.push(d);
    }
  }
  const showSteps =
    !redirecting && !done && dataReady && cart.gameIds.length > 0;

  return (
    <RentalPageShell
      title={done ? "Aluguel confirmado" : "Seu pedido"}
      cartCount={cart.gameIds.length}
      top={
        done ? (
          <RentalSteps current="retirada" online={false} />
        ) : showSteps ? (
          <RentalSteps current="pedido" online={online} />
        ) : null
      }
    >
      {redirecting ? (
        <section
          className={`${card} items-center text-center py-8`}
          role="status"
        >
          <span
            aria-hidden="true"
            className="w-10 h-10 rounded-full border-2 border-primary-gold/25 border-t-primary-gold animate-spin"
          />
          <h2 className="font-cinzel text-lg">Levando você ao pagamento…</h2>
          <p className="text-sm text-primary-gold/70">
            Suas cópias já estão reservadas. Não feche esta página.
          </p>
        </section>
      ) : done ? (
        <>
          <section className={`${card} items-center text-center py-6`}>
            <FiCheckCircle size={44} className="text-emerald-400" />
            <h2 className="font-cinzel text-xl">Tudo certo!</h2>
            <p className="text-sm text-primary-gold/75 max-w-sm">
              Seus jogos estão reservados. Mandamos os detalhes para o seu
              e-mail.
            </p>
            <CopyCode code={done.code} />
          </section>
          <NextSteps
            mode="pickup"
            startDate={done.startDate}
            dueDate={done.dueDate}
            code={done.code}
            payAtCounter={done.total}
          />
          <div className="flex flex-col sm:flex-row gap-2">
            <Link href="/aluguel/minha-conta" className={`${mainBtn} flex-1`}>
              Ver meus aluguéis
            </Link>
            <Link href="/aluguel" className={`${ghostBtn} flex-1`}>
              Continuar vendo jogos
            </Link>
          </div>
        </>
      ) : !games || !settings || !rules ? (
        <p className="text-sm text-primary-gold/55 text-center">
          Carregando...
        </p>
      ) : cart.gameIds.length === 0 ? (
        <section className={`${card} items-center text-center py-8`}>
          <LuShoppingBag size={36} className="text-primary-gold/50" />
          <h2 className="font-cinzel text-lg">Seu pedido está vazio</h2>
          <p className="text-sm text-primary-gold/70">
            Escolha os jogos que quer levar para casa.
          </p>
          <Link href="/aluguel" className={mainBtn}>
            Escolher jogos
          </Link>
        </section>
      ) : (
        <>
          {settings.isEnabled === false && (
            <p
              role="alert"
              className="px-3 py-2 rounded-xl border border-orange-400/40 bg-orange-500/10 text-xs text-orange-200"
            >
              {ORDER_ERROR_MESSAGES.service_disabled}
            </p>
          )}

          {/* 1. Jogos */}
          <section className={card}>
            <div className="flex items-center justify-between gap-2">
              <h2 className={heading}>
                1. Jogos{" "}
                <span className="text-primary-gold/40">
                  ({cart.gameIds.length})
                </span>
              </h2>
              <Link
                href="/aluguel"
                className="text-xs text-primary-gold/60 underline underline-offset-2 hover:text-primary-gold"
              >
                + Adicionar mais
              </Link>
            </div>
            <ul className="flex flex-col gap-2">
              {items.map(({ id, game }) => {
                const periods = game ? periodsFor(game) : 1;
                const days = game ? timed(game).rentalDays : 0;
                const av =
                  game && startDate
                    ? availabilityFor(
                        withLiveBookings(timed(game), Date.now()),
                        startDate,
                        today,
                        availabilityOptions(settings),
                      )
                    : null;
                const reason =
                  game && startDate && av && !av.ok
                    ? blockReason(
                        withLiveBookings(timed(game), Date.now()),
                        startDate,
                        today,
                        avOpts,
                      )
                    : null;
                // Com mais tempo não cabe, mas com menos cabe: o seletor resolve (sem mandar trocar a data)
                const shorterFits =
                  !!game &&
                  periods > 1 &&
                  av !== null &&
                  !av.ok &&
                  freeFor(game, 1);
                // Datas liberadas mais próximas, antes e depois, em que este jogo sai.
                const open =
                  game && av && !av.ok && startDate
                    ? dates.filter((d) => d.enabled && okOn(game, d.date))
                    : [];
                const before = startDate
                  ? [...open].reverse().find((d) => d.date < startDate)?.date
                  : undefined;
                const after = startDate
                  ? open.find((d) => d.date > startDate)?.date
                  : undefined;
                const flagged =
                  flaggedId === id || (av !== null && !av.ok) || !game;
                return (
                  <li
                    key={id}
                    className={`flex flex-wrap gap-x-3 gap-y-2.5 p-2.5 rounded-lg border ${
                      flagged
                        ? "border-orange-400/50 bg-orange-500/10"
                        : "border-primary-gold/10 bg-primary-black/30"
                    }`}
                  >
                    <ShowcaseImage
                      src={game?.image ?? ""}
                      placeholder={BOARDGAME_PLACEHOLDER}
                      className="w-14 h-14 rounded-lg shrink-0"
                    />
                    <div className="flex flex-col gap-1 flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <span
                          className={`text-sm font-medium min-w-0 break-words ${game ? "" : "line-through text-primary-gold/50"}`}
                        >
                          {game ? game.name : "Jogo removido"}
                        </span>
                        {game && (
                          <PriceTag
                            pricing={pricingOf(game)}
                            variant="inline"
                          />
                        )}
                      </div>
                      {!game ? (
                        <span className="text-xs text-orange-200">
                          Não está mais disponível — remova para continuar.
                        </span>
                      ) : shorterFits ? (
                        <span className="text-xs text-orange-200">
                          Com {periodLabel(days)}, não sai em{" "}
                          {formatDateBR(startDate!)}: a cópia já tem outra
                          reserva logo depois. Escolha menos tempo ou outra
                          data.
                        </span>
                      ) : av && !av.ok ? (
                        <div className="flex flex-col gap-1 text-xs text-orange-200">
                          <span className="font-semibold">
                            Não sai em {formatDateBR(startDate!)}.
                          </span>
                          {reason && (
                            <span className="text-orange-100/85">
                              {reasonText(reason, gapDaysOf(avOpts))}
                            </span>
                          )}
                          {!allowsAfter(avOpts) &&
                            !after &&
                            reason &&
                            reason.kind !== "no_copies" && (
                              <span className="text-orange-100/85">
                                Depois disso, o pub só libera novas reservas
                                quando a cópia voltar.
                              </span>
                            )}
                          <span className="text-orange-100/85">
                            {before || after
                              ? "Escolha uma destas datas para retirar:"
                              : `Nenhuma data livre nos próximos ${settings.maxAdvanceDays} dias. Remova o jogo para seguir com os outros.`}
                          </span>
                        </div>
                      ) : (
                        startDate && (
                          <span className="text-xs text-primary-gold/55">
                            Aluguel de {periodLabel(days)} · devolução até{" "}
                            <strong className="font-semibold text-primary-gold/80">
                              {formatDateBR(
                                dueDateFor(startDate, days, avOpts),
                              )}
                            </strong>
                            {dueDateFor(startDate, days, avOpts) !==
                              addDays(startDate, days) &&
                              ` (o pub não abre em ${formatDateBR(addDays(startDate, days))}, então vai para o próximo dia aberto)`}
                          </span>
                        )
                      )}
                    </div>
                    {game && (shorterFits || !av || av.ok) && (
                      <div className="basis-full">
                        <PeriodPicker
                          game={game}
                          settings={settings}
                          today={today}
                          value={periods}
                          onChange={(n) => {
                            cart.setPeriods(game.id, n);
                            setError(null);
                            setFlaggedId(null);
                          }}
                          isFree={
                            startDate ? (n) => freeFor(game, n) : undefined
                          }
                        />
                      </div>
                    )}
                    {game && gameHasVideos(game) && (
                      <div className="basis-full">
                        <VideoAddon
                          game={game}
                          settings={settings}
                          chosen={cart.hasVideo(game.id)}
                          onToggle={(on) => cart.setVideo(game.id, on)}
                        />
                      </div>
                    )}
                    <div className="basis-full flex flex-wrap items-center gap-2">
                      {!shorterFits &&
                        [before, after]
                          .filter((d): d is string => !!d)
                          .map((d) => (
                            <button
                              key={d}
                              type="button"
                              className={smallBtn}
                              onClick={() => changeDate(d)}
                            >
                              Retirar {dayLabel(d)}
                            </button>
                          ))}
                      <button
                        type="button"
                        onClick={() => cart.remove(id)}
                        className="flex items-center gap-1 text-[11px] text-primary-gold/50 hover:text-red-300 cursor-pointer"
                      >
                        <FiTrash2 size={12} /> Remover
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
            {tooMany && (
              <p role="alert" className="text-xs text-orange-200">
                Você pode alugar no máximo {settings.maxGamesPerOrder} jogos por
                pedido. Remova {cart.gameIds.length - settings.maxGamesPerOrder}{" "}
                para continuar.
              </p>
            )}
          </section>

          {/* 2. Retirada */}
          <section className={card}>
            <h2 className={heading}>2. Quando você vai retirar?</h2>
            {startDate === null ? (
              <p className="text-sm text-orange-200">
                Não há datas de retirada disponíveis no momento.
              </p>
            ) : (
              <>
                {/* Calendário: datas de retirada e o período do aluguel */}
                    <div
                      className="grid grid-cols-4 sm:grid-cols-5 gap-2"
                      role="radiogroup"
                      aria-label="Data de retirada"
                    >
                      {[
                        ...dates.map((d) => ({ ...d, extra: false })),
                        ...extraDates.map((date) => ({
                          date,
                          enabled: false,
                          extra: true,
                        })),
                      ].map(({ date, enabled, extra }) => {
                        const selected = date === startDate;
                        const busy = enabled && busyDates.has(date);
                        const isReturn = returnSet.has(date);
                        // Com você: depois da retirada até a última devolução.
                        const withYou =
                          !!startDate &&
                          !!lastReturn &&
                          date > startDate &&
                          date <= lastReturn;
                        // Dia em que a loja não abre: apagado e com o motivo, mesmo dentro do período
                        const closed = (!enabled && !extra) || closedReason.has(date);
                        const holiday = closedReason.get(date);
                        const tag = selected
                          ? "retira"
                          : isReturn
                            ? "devolve"
                            : closed
                              ? holiday
                                ? holiday.slice(0, 12)
                                : "fechado"
                              : withYou
                                ? "alugado"
                                : null;
                        return (
                          <button
                            key={date}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            disabled={!enabled}
                            onClick={() => changeDate(date)}
                            title={
                              extra
                                ? "Fora do período de retirada: mostra até onde vai o aluguel"
                                : holiday !== undefined
                                  ? `Pub fechado${holiday ? ` (${holiday})` : ""}: ${withYou ? "jogo ainda alugado" : "sem retirada"}`
                                  : !enabled
                                  ? withYou
                                    ? "A loja não abre neste dia (jogo ainda alugado)"
                                    : "A loja não abre neste dia: sem retirada"
                                  : busy
                                    ? "Algum jogo do pedido já está reservado nesse período"
                                    : undefined
                            }
                            className={`relative flex flex-col items-center py-2 rounded-lg border text-xs transition-colors ${
                              extra ? "border-dashed" : ""
                            } ${
                              selected
                                ? "border-primary-gold bg-primary-gold text-primary-black"
                                : isReturn
                                  ? `border-primary-gold bg-primary-gold/30 text-primary-gold ring-1 ring-primary-gold shadow-[0_0_14px_rgba(230,197,107,0.25)] ${enabled ? "hover:bg-primary-gold/40 cursor-pointer" : "cursor-default"}`
                                  : closed
                                    ? `cursor-not-allowed ${withYou ? "border-primary-gold/10 bg-primary-gold/[0.04] text-primary-gold/30" : "border-primary-gold/5 text-primary-gold/20"}`
                                    : withYou
                                      ? `border-primary-gold/25 bg-primary-gold/[0.08] text-primary-gold/80 ${enabled ? "hover:border-primary-gold/50 cursor-pointer" : "cursor-default"}`
                                      : enabled
                                        ? "border-primary-gold/20 text-primary-gold/80 hover:border-primary-gold/50 cursor-pointer"
                                        : "border-primary-gold/5 text-primary-gold/20 cursor-not-allowed"
                            }`}
                          >
                            <span className="uppercase text-[10px]">
                              {date === today
                                ? "hoje"
                                : WEEKDAYS[weekdayOf(date)]}
                            </span>
                            <span
                              className={`text-sm font-semibold ${busy && !selected ? "line-through decoration-orange-300/70" : ""}`}
                            >
                              {formatDateBR(date)}
                            </span>
                            {tag && (
                              <span
                                className={`mt-0.5 text-[9px] font-semibold uppercase tracking-wide leading-none ${
                                  selected
                                    ? "text-primary-black/70"
                                    : isReturn
                                      ? "text-primary-gold font-bold"
                                      : closed
                                        ? "text-primary-gold/35"
                                        : "text-primary-gold/55"
                                }`}
                              >
                                {tag}
                              </span>
                            )}
                            {busy && (
                              <span
                                aria-label="Ocupado para algum jogo do pedido"
                                className={`absolute top-1 right-1 h-1.5 w-1.5 rounded-full ${selected ? "bg-primary-black" : "bg-orange-400"}`}
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-primary-gold/55">
                      <span className="flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-sm border border-primary-gold/25 bg-primary-gold/[0.08]" />
                        Com você
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-sm border border-primary-gold bg-primary-gold/30 ring-1 ring-primary-gold" />
                        Dia de devolver
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-sm border border-primary-gold/10 bg-primary-gold/[0.04]" />
                        Fechado (sem retirada)
                      </span>
                      {extraDates.length > 0 && (
                        <span className="flex items-center gap-1.5">
                          <span className="h-2.5 w-2.5 shrink-0 rounded-sm border border-dashed border-primary-gold/40" />
                          Só para mostrar o período (sem retirada)
                        </span>
                      )}
                    </div>
                {busyDates.size > 0 && (
                  <p className="flex items-center gap-1.5 text-[11px] text-primary-gold/55">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-orange-400" />{" "}
                    Datas riscadas: algum jogo do seu pedido não está livre
                    nesse dia.
                  </p>
                )}
                {/* Resumo: retirada → devolução, com os dias de aluguel */}
                <div className="flex flex-col gap-2 rounded-xl border border-primary-gold/20 bg-primary-black/30 p-3">
                  <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
                    <div className="flex min-w-0 flex-col">
                      <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-primary-gold/50">
                        <FiCalendar size={11} /> Retirada
                      </span>
                      <strong className="text-xl leading-tight text-primary-gold">{formatDateBR(startDate)}</strong>
                      <span className="truncate text-[11px] text-primary-gold/55">
                        {startDate === today ? "hoje" : FULL_WEEKDAYS[weekdayOf(startDate)]}
                      </span>
                    </div>
                    <div className="flex flex-col items-center gap-1 px-1">
                      {firstReturn && (
                        <span className="whitespace-nowrap rounded-full border border-primary-gold/25 bg-primary-gold/[0.07] px-2 py-0.5 text-[11px] font-semibold text-primary-gold/85">
                          {diffDays(startDate, lastReturn ?? firstReturn)} dias
                        </span>
                      )}
                      <span aria-hidden="true" className="flex w-14 items-center text-primary-gold/40">
                        <span className="h-px flex-1 bg-primary-gold/30" />
                        <span className="-ml-1 text-xs leading-none">▸</span>
                      </span>
                      <span className="text-[10px] text-primary-gold/40">aluguel</span>
                    </div>
                    {firstReturn ? (
                      <div className="flex min-w-0 flex-col items-end text-right">
                        <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-primary-gold/50">
                          Devolução <FiCalendar size={11} />
                        </span>
                        <strong className="text-xl leading-tight text-primary-gold">{formatDateBR(lastReturn ?? firstReturn)}</strong>
                        <span className="truncate text-[11px] text-primary-gold/55">
                          até {FULL_WEEKDAYS[weekdayOf(lastReturn ?? firstReturn)]}
                        </span>
                      </div>
                    ) : (
                      <span />
                    )}
                  </div>
                  {/* Mais tempo em algum jogo: as devoluções caem em dias diferentes */}
                  {lastReturn && firstReturn && lastReturn !== firstReturn && (
                    <p className="border-t border-primary-gold/10 pt-2 text-[11px] leading-relaxed text-primary-gold/60">
                      Os jogos voltam em datas diferentes: o primeiro em{" "}
                      <strong className="text-primary-gold/85">{formatDateBR(firstReturn)}</strong> e o último em{" "}
                      <strong className="text-primary-gold/85">{formatDateBR(lastReturn)}</strong> (veja em cada jogo acima).
                    </p>
                  )}
                </div>
              </>
            )}
          </section>

          {/* 3. Confirmar: o que falta para concluir */}
          <section className={card}>
            <h2 className={heading}>3. Confirmar</h2>
            {needsLogin ? (
              <div className="flex flex-col gap-2">
                <p className="text-sm text-primary-gold/80">
                  Para confirmar, entre na sua conta ou crie uma — leva um
                  minuto.
                </p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <Link
                    href={withNext("/aluguel/cadastro", "/aluguel/pedido")}
                    className={`${mainBtn} flex-1 py-2`}
                  >
                    Criar conta
                  </Link>
                  <span className="sm:hidden flex w-full justify-center">
                    ou
                  </span>
                  <Link
                    href={withNext("/aluguel/entrar", "/aluguel/pedido")}
                    className={`${ghostBtn} flex-1 py-2`}
                  >
                    Já tenho uma conta
                  </Link>
                </div>
              </div>
            ) : needsProfile ? (
              <div className="flex flex-col gap-2">
                <p className="text-sm text-primary-gold/80">
                  Falta completar seu cadastro (nome, WhatsApp e CPF).
                </p>
                <Link
                  href={withNext("/aluguel/minha-conta", "/aluguel/pedido")}
                  className={mainBtn}
                >
                  Completar cadastro
                </Link>
              </div>
            ) : (
              <>
                {needsVerify && (
                  <div
                    role="status"
                    className="flex flex-col gap-2 px-3 py-2.5 rounded-xl border border-orange-400/40 bg-orange-500/10 text-xs text-orange-200"
                  >
                    <p className="break-words">
                      Confirme seu e-mail para alugar. Enviamos um link para{" "}
                      {user?.email}.
                    </p>
                    {verifyMsg && <p>{verifyMsg}</p>}
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={verifyBusy}
                        onClick={resend}
                        className={smallBtn}
                      >
                        Reenviar
                      </button>
                      <button
                        type="button"
                        disabled={verifyBusy}
                        onClick={confirmedEmail}
                        className={smallBtn}
                      >
                        Já confirmei
                      </button>
                    </div>
                  </div>
                )}
                {/* Regras do aluguel: bloco próprio, com leitura e aceite */}
                <div
                  ref={acceptRef}
                  className={`flex flex-col overflow-hidden rounded-xl border transition-[border-color,box-shadow] ${
                    acceptNudge
                      ? "border-orange-400 shadow-[0_0_0_3px_rgba(251,146,60,0.25)]"
                      : accepted
                        ? "border-primary-gold/45"
                        : "border-primary-gold/20"
                  }`}
                >
                  <div className="flex items-start gap-3 p-3.5">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-primary-gold/25 bg-primary-gold/[0.06] text-primary-gold/80">
                      <LuScrollText size={17} />
                    </span>
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="flex flex-wrap items-baseline gap-x-2">
                        <span className="text-sm font-semibold text-primary-gold">Regras do aluguel</span>
                        <span className="text-[11px] text-primary-gold/45">versão {formatRulesVersion(rules.version)}</span>
                      </span>
                      <span className="text-xs leading-relaxed text-primary-gold/55">
                        Prazos, devolução, atraso e cuidado com as peças. Leia antes de confirmar.
                      </span>
                      <RulesLink className="mt-1 flex w-fit items-center gap-1.5 rounded-lg border border-primary-gold/30 px-3 py-1.5 text-xs font-semibold text-primary-gold transition-colors hover:border-primary-gold/60 hover:bg-primary-gold/5 cursor-pointer">
                        <LuBookOpen size={13} /> Ler as regras
                      </RulesLink>
                    </div>
                  </div>
                  <label
                    className={`flex items-center gap-3 border-t px-3.5 py-3 text-sm transition-colors cursor-pointer ${
                      accepted
                        ? "border-primary-gold/25 bg-primary-gold/[0.09] text-primary-gold"
                        : "border-primary-gold/15 bg-primary-black/30 text-primary-gold/85 hover:bg-primary-gold/[0.04]"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={accepted}
                      onChange={(e) => setAccepted(e.target.checked)}
                      className="peer sr-only"
                    />
                    <span
                      aria-hidden="true"
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2 transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-primary-gold/60 ${
                        accepted ? "border-primary-gold bg-primary-gold text-primary-black" : "border-primary-gold/45"
                      }`}
                    >
                      {accepted && <LuCheck size={13} strokeWidth={3} />}
                    </span>
                    <span className="font-medium">
                      {accepted ? "Regras aceitas" : "Li e aceito as regras do aluguel"}
                    </span>
                  </label>
                </div>
              </>
            )}
            {pixDirect && (
              <span className="-mb-1 mt-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-primary-gold/50">
                Como pagar
              </span>
            )}
            {pixDirect && (
              <div
                role="radiogroup"
                aria-label="Como pagar"
                className="grid grid-cols-1 gap-2 sm:grid-cols-2"
              >
                {(
                  [
                    {
                      value: "pix",
                      title: "Pix aqui na tela",
                      text: "O QR Code aparece na hora. Pague no app do banco e a confirmação chega sozinha.",
                    },
                    {
                      value: "checkout",
                      title: "Cartão ou Pix",
                      text: "Pagamento seguro pelo Mercado Pago: crédito, débito ou Pix.",
                    },
                  ] as const
                ).map((o) => {
                  const on = channel === o.value;
                  return (
                    <button
                      key={o.value}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => setChannel(o.value)}
                      className={`flex flex-col gap-0.5 rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                        on
                          ? "border-primary-gold/70 bg-primary-gold/[0.08]"
                          : "border-primary-gold/20 hover:border-primary-gold/45"
                      }`}
                    >
                      <span className="flex items-center gap-2 text-sm font-semibold text-primary-gold">
                        <span
                          aria-hidden="true"
                          className={`h-3.5 w-3.5 rounded-full border ${on ? "border-primary-gold bg-primary-gold shadow-[inset_0_0_0_2px_#141414]" : "border-primary-gold/40"}`}
                        />
                        {o.title}
                      </span>
                      <span className="text-xs leading-snug text-primary-gold/55">
                        {o.text}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
            <p className="text-xs text-primary-gold/55">
              {online
                ? `Pagamento online${pixDirect ? "" : ", por Pix ou cartão"}. Suas cópias ficam reservadas por ${
                    payChannel === "pix"
                      ? Math.max(31, settings.onlinePayment.holdMinutes)
                      : settings.onlinePayment.holdMinutes
                  } minutos enquanto você paga.`
                : "Pagamento no balcão, na retirada."}
            </p>
          </section>

          {error && (
            <p
              role="alert"
              className="px-3 py-2 rounded-xl border border-red-400/40 bg-red-500/10 text-sm text-red-200"
            >
              {error}
            </p>
          )}

          {videoOffer && (
            <VideoOfferDialog
              games={notChosenPaid}
              settings={settings}
              onClose={() => setVideoOffer(false)}
              onConfirm={(ids) => {
                setVideoOffer(false);
                setOfferDoneFor(offerKey);
                ids.forEach((id) => cart.setVideo(id, true));
                void submit(ids);
              }}
            />
          )}

          {/* Total e botão sempre à mão (sem conta, o botão leva a entrar/criar) */}
          {
            <div className="sticky bottom-3 z-30 flex items-center gap-3 rounded-2xl border border-primary-gold/30 bg-primary-black/90 backdrop-blur p-3 shadow-[0_10px_30px_rgba(0,0,0,0.5)]">
              <div className="flex flex-col leading-tight">
                <span className="text-[11px] text-primary-gold/55">Total</span>
                <span className="flex items-baseline gap-1.5">
                  {fullTotal > total && (
                    <span className="text-xs text-primary-gold/45 line-through">
                      {formatBRL(fullTotal)}
                    </span>
                  )}
                  <span className="text-lg font-bold">{formatBRL(total)}</span>
                </span>
              </div>
              <button
                type="button"
                onClick={() => void submit()}
                disabled={blocked}
                className={`${mainBtn} flex-1`}
              >
                {buttonLabel}
              </button>
            </div>
          }
          {!needsLogin && !needsProfile && !accepted && (
            <p className="-mt-2 text-center text-[11px] text-primary-gold/45">
              Aceite as regras para continuar.
            </p>
          )}
        </>
      )}
      {!redirecting && (
        <HelpWhatsapp context={done ? `pedido ${done.code}` : undefined} />
      )}
    </RentalPageShell>
  );
}
