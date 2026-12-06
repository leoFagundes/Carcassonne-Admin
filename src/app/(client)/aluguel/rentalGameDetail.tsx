"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import type { IconType } from "react-icons";
import {
  LuArrowRight,
  LuCalendarDays,
  LuClock,
  LuCopy,
  LuGauge,
  LuLayers,
  LuCheck,
  LuCirclePlay,
  LuPlus,
  LuShare2,
  LuTag,
  LuUsers,
} from "react-icons/lu";
import DetailSheet from "@/components/showcase/detailSheet";
import { DifficultyMeter } from "@/app/(client)/clientCollection/gameCard";
import {
  BOARDGAME_PLACEHOLDER,
  playTimeLabel,
  playersLabel,
} from "@/app/(client)/clientCollection/collectionUtils";
import type { GameAvailability } from "@/rental/availability";
import { formatDateBR, todaySP } from "@/rental/dates";
import { liveBookings } from "@/rental/payments";
import AvailabilityBadge from "./availabilityBadge";
import type { GamePricing } from "@/rental/discounts";
import { PriceTag, PromoBadge } from "./priceTag";
import { periodLabel } from "@/rental/extension";
import { formatBRL } from "@/rental/money";
import { TestBadge, asBoardgame, type RentalGameWithId } from "./rentalGameCard";

/** Descrição longa recolhida em poucas linhas, com "Ler mais". */
function Description({ text }: { text: string }) {
  const long = text.length > 280;
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col items-start gap-1">
      <p
        className={`text-sm text-primary-gold/85 whitespace-pre-line leading-relaxed ${long && !open ? "line-clamp-5" : ""}`}
      >
        {text}
      </p>
      {long && (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="text-[13px] font-semibold text-primary-gold underline-offset-4 hover:underline cursor-pointer"
        >
          {open ? "Ler menos" : "Ler mais"}
        </button>
      )}
    </div>
  );
}

/** Compartilha o link direto do jogo (no celular, a folha de compartilhar; senão copia). */
function ShareButton({ game }: { game: RentalGameWithId }) {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const url = `${window.location.origin}/aluguel?jogo=${encodeURIComponent(game.id)}`;
    const data = {
      title: `${game.name} · Aluguel de jogos`,
      text: `Olha esse jogo para alugar no Carcassonne: ${game.name}`,
      url,
    };
    try {
      if (
        navigator.share &&
        (!navigator.canShare || navigator.canShare(data))
      ) {
        await navigator.share(data);
        return;
      }
    } catch (error) {
      if ((error as Error)?.name === "AbortError") return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Copie o link do jogo:", url);
    }
  };
  return (
    <button
      type="button"
      onClick={share}
      aria-label={copied ? "Link copiado" : "Compartilhar este jogo"}
      title={copied ? "Link copiado!" : "Compartilhar"}
      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border transition-colors cursor-pointer ${
        copied
          ? "border-emerald-400/60 text-emerald-300"
          : "border-primary-gold/30 text-primary-gold/80 hover:text-primary-gold hover:border-primary-gold/60"
      }`}
    >
      {copied ? <LuCheck size={16} /> : <LuShare2 size={16} />}
    </button>
  );
}

function Stat({
  icon: Icon,
  label,
  children,
}: {
  icon: IconType;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5 rounded-xl border border-primary-gold/15 bg-primary-black/40 px-3 py-2.5 min-w-0">
      <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-widest text-primary-gold/45">
        <Icon size={11} /> {label}
      </span>
      <span className="text-sm font-semibold text-primary-gold leading-tight">
        {children}
      </span>
    </div>
  );
}

/** Detalhe de um jogo para alugar: o do acervo mais preço, prazo e pedido. */
export default function RentalGameDetail({
  game,
  origin,
  availability,
  pricing,
  inCart,
  onAdd,
  onClosed,
  windows = "both",
  maxPeriods = 1,
  videoPrice = 0,
}: {
  /** Preço do pacote de vídeos de como jogar (0 = grátis; só vale se o jogo tem vídeos). */
  videoPrice?: number;
  /** Mais tempo de aluguel: até quantos períodos dá para escolher no pedido (1 = só o prazo normal). */
  maxPeriods?: number;
  /** Onde dá para encaixar um aluguel em volta de uma reserva já marcada. */
  windows?: "before" | "after" | "both";
  game: RentalGameWithId;
  origin: HTMLElement | null;
  availability: GameAvailability;
  /** Preço de hoje (com a promoção que valer). */
  pricing: GamePricing;
  inCart: boolean;
  onAdd: () => void;
  onClosed: () => void;
}) {
  const board = asBoardgame(game);
  const copies = game.units.filter((unit) => unit.status === "active").length;
  // "rented": todas as cópias com alguém e o pub não deixa entrar na fila.
  const unavailable =
    availability.state === "unavailable" || availability.state === "rented";
  // Livre agora, mas já com reserva marcada em todas as cópias: avisa o período.
  const today = todaySP();
  const activeIds = game.units
    .filter((u) => u.status === "active")
    .map((u) => u.id);
  const upcoming = liveBookings(game.bookings, Date.now())
    .filter((b) => activeIds.includes(b.unitId) && b.startDate > today)
    .sort((a, b) => (a.startDate < b.startDate ? -1 : 1));
  const everyCopyBooked =
    activeIds.length > 0 &&
    activeIds.every((id) => upcoming.some((b) => b.unitId === id));
  const upcomingNotice =
    availability.state === "available" && everyCopyBooked
      ? `Já há reserva de ${formatDateBR(upcoming[0].startDate)} a ${formatDateBR(upcoming[0].dueDate)}${
          upcoming.length > 1 ? " (e outras datas)" : ""
        }. ${windows === "both" ? "Dá para alugar antes ou depois desse período" : windows === "after" ? "Dá para alugar só depois desse período" : "Dá para alugar só antes desse período"}: no pedido aparecem as datas livres.`
      : null;

  // Aviso logo acima do botão quando o jogo não está livre agora.
  const notice =
    availability.state === "from"
      ? `Todas as cópias estão alugadas agora. Disponível a partir de ${formatDateBR(availability.start)}${
          availability.daysUntilReturn
            ? ` (em ${availability.daysUntilReturn} ${availability.daysUntilReturn === 1 ? "dia" : "dias"})`
            : ""
        }: você pode adicionar ao pedido e escolher essa data para retirar.`
      : availability.state === "overdue"
        ? "A cópia está com um cliente e a devolução está atrasada, então ainda não sabemos quando volta. Você pode adicionar e ver no pedido as datas livres."
        : availability.state === "rented"
          ? `Todas as cópias estão com clientes agora. Este jogo só pode ser alugado depois que uma delas voltar${
              availability.returnDate
                ? ` (previsão: ${formatDateBR(availability.returnDate)})`
                : ""
            }.`
          : unavailable
            ? "Este jogo está indisponível no momento."
            : upcomingNotice;

  return (
    <DetailSheet
      image={game.image}
      placeholder={BOARDGAME_PLACEHOLDER}
      title={game.name}
      subtitle={
        <span className="flex items-center gap-1.5 text-lg font-bold">
          <LuTag size={15} /> <PriceTag pricing={pricing} variant="large" />
        </span>
      }
      badges={
        <>
          <AvailabilityBadge
            availability={availability}
            className="!text-xs !px-2.5 !py-1"
          />
          <PromoBadge pricing={pricing} className="!text-xs !px-2.5 !py-1" />
          {game.testOnly && <TestBadge className="!text-xs !px-2.5 !py-1" />}
        </>
      }
      origin={origin}
      onClosed={onClosed}
      footer={(close) => (
        <div className="flex flex-col gap-2">
          {notice && (
            <p
              role="status"
              className={`rounded-lg border px-3 py-2 text-xs leading-relaxed ${
                unavailable
                  ? "border-red-400/40 bg-red-500/10 text-red-200"
                  : "border-primary-gold/35 bg-primary-gold/10 text-primary-gold/90"
              }`}
            >
              {notice}
            </p>
          )}
          <div className="flex gap-2 items-center justify-center">
            {inCart ? (
              // Já está no pedido: o próximo passo natural é revisar.
              <Link
                href="/aluguel/pedido"
                className="flex-1 flex flex-wrap items-center justify-center gap-1 px-2 py-2 min-h-10 rounded-lg border bg-primary-black/70 border-emerald-400/60 text-emerald-300 text-sm font-semibold hover:bg-primary-black"
              >
                <span className="text-xs!">Já adicionado!</span>
                <span className="flex items-center gap-1">
                  · Ver pedido <LuArrowRight size={16} />
                </span>
              </Link>
            ) : (
              <button
                type="button"
                disabled={unavailable}
                onClick={onAdd}
                className={`flex-1 flex items-center justify-center gap-2 h-10 rounded-lg border text-sm font-semibold transition-colors ${
                  unavailable
                    ? "border-primary-gold/15 bg-primary-gold/5 text-primary-gold/35 cursor-not-allowed"
                    : "border-primary-gold bg-primary-gold text-primary-black hover:bg-primary-gold/90 cursor-pointer"
                }`}
              >
                <LuPlus size={16} />{" "}
                {unavailable ? "Indisponível" : "Adicionar ao pedido"}
              </button>
            )}
            <ShareButton game={game} />
            <button
              type="button"
              onClick={close}
              className="h-10 px-4 rounded-lg border border-primary-gold/30 text-primary-gold/80 hover:text-primary-gold hover:border-primary-gold/60 text-sm transition-colors cursor-pointer"
            >
              Voltar
            </button>
          </div>
        </div>
      )}
    >
      <div className="grid grid-cols-3 gap-2">
        <Stat icon={LuUsers} label="Jogadores">
          {playersLabel(board)}
        </Stat>
        <Stat icon={LuClock} label="Duração">
          {playTimeLabel(game.playTime)}
        </Stat>
        <Stat icon={LuGauge} label="Dificuldade">
          <span className="flex flex-col gap-1">
            <DifficultyMeter difficulty={game.difficulty} showLabel={false} />
            <span className="text-[11px] font-medium text-primary-gold/70 truncate">
              {game.difficulty}
            </span>
          </span>
        </Stat>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Stat icon={LuCalendarDays} label="Fica com você">
          {game.rentalDays} {game.rentalDays === 1 ? "dia" : "dias"}
          {maxPeriods > 1 && (
            <span className="block text-[11px] font-normal text-primary-gold/55">
              ou até {periodLabel(game.rentalDays * maxPeriods)} (escolha no
              pedido)
            </span>
          )}
        </Stat>
        <Stat icon={LuCopy} label="Cópias">
          {copies}
        </Stat>
      </div>

      {/* Vídeo de como jogar: liberado só para quem aluga */}
      {/* Vídeos de como jogar: o que vem no pacote (só miniaturas e títulos; nada toca antes de comprar) */}
      {((game.videoCount ?? 0) > 0 || game.hasVideo) && (
        <div className="flex flex-col gap-2.5 rounded-xl border border-primary-gold/20 bg-primary-gold/[0.05] px-3 py-3">
          <div className="flex items-start gap-2.5">
            <LuCirclePlay size={18} className="mt-0.5 shrink-0 text-primary-gold" />
            <span className="flex flex-col text-xs leading-relaxed text-primary-gold/65">
              <strong className="text-sm font-semibold text-primary-gold">
                {(() => {
                  const n = game.videoCount ?? game.videoPreview?.length ?? 1;
                  const what = n === 1 ? "Vídeo de como jogar" : `${n} vídeos de como jogar`;
                  return videoPrice ? `${what} · +${formatBRL(videoPrice)}` : `${what} · grátis`;
                })()}
              </strong>
              {videoPrice
                ? "Opcional: marque no pedido (ou compre depois, em Minha conta). Um pagamento libera todos os vídeos do jogo enquanto ele estiver com você."
                : "Inclusos no aluguel. O link chega no e-mail e fica em Minha conta até a devolução."}
            </span>
          </div>
          {(game.videoPreview ?? []).length > 0 && (
            <ul className="flex flex-col gap-1.5">
              {(game.videoPreview ?? []).map((video, i) => (
                <li key={i} className="flex items-center gap-2.5">
                  <span className="relative block h-10 w-16 shrink-0 overflow-hidden rounded-md bg-primary-black">
                    {video.thumbnailUrl ? (
                       
                      <img src={video.thumbnailUrl} alt="" className="h-full w-full object-cover" />
                    ) : null}
                    {videoPrice ? (
                      <span className="absolute inset-0 flex items-center justify-center bg-black/45 text-[11px] text-white/85">🔒</span>
                    ) : null}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-xs text-primary-gold/80">
                    {i + 1}. {video.title}
                  </span>
                  {video.durationSec ? (
                    <span className="shrink-0 text-[11px] tabular-nums text-primary-gold/45">
                      {Math.floor(video.durationSec / 60)}:{String(video.durationSec % 60).padStart(2, "0")}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {game.types.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {game.types.map((type) => (
            <span
              key={type}
              className="flex items-center gap-1 text-xs bg-secondary-black/60 rounded-lg px-2 py-1 border border-primary-gold/10 text-primary-gold/70"
            >
              <LuLayers size={10} /> {type}
            </span>
          ))}
        </div>
      )}

      {game.description && <Description text={game.description} />}
    </DetailSheet>
  );
}
