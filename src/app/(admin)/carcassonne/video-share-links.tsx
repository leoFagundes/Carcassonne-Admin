"use client";

import { useEffect, useState } from "react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { LuBan, LuCopy, LuEye, LuLink, LuX } from "react-icons/lu";
import { FaWhatsapp } from "react-icons/fa";
import { db } from "@/services/firebaseConfig";
import { rentalApi } from "@/services/rentalApi";
import { useAlert } from "@/contexts/alertProvider";
import type { VideoShareLink } from "@/types";
import {
  MAX_SHARE_MS,
  MIN_SHARE_MS,
  SHARE_DURATIONS,
  shareState,
  sharePagePath,
  timeLeftLabel,
} from "@/rental/videos";

type Link = VideoShareLink & { id: string };

const field =
  "h-9 rounded-lg border border-primary-gold/20 bg-primary-black px-2.5 text-sm text-primary-gold outline-none placeholder:text-primary-gold/30 focus:border-primary-gold/50";

/** "05/12 às 18:30" (horário de Brasília) */
const formatWhen = (ms: number) =>
  new Date(ms)
    .toLocaleString("pt-BR", {
      timeZone: "America/Sao_Paulo",
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    })
    .replace(", ", " às ");

const fullUrl = (id: string) => `${window.location.origin}${sharePagePath(id)}`;

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

const whatsappHref = (title: string, id: string, expiresAt: number) =>
  `https://wa.me/?text=${encodeURIComponent(
    `Olá! Aqui está o vídeo "${title}" do Carcassonne Pub: ${fullUrl(id)}\n(o link vale até ${formatWhen(expiresAt)})`,
  )}`;

/**
 * Link especial de um vídeo: para quem, por quanto tempo, e a lista dos links
 * já criados (quanto falta, visualizações, revogar).
 */
export default function VideoShareLinks({
  videoId,
  title,
  onClose,
}: {
  videoId: string;
  title: string;
  onClose: () => void;
}) {
  const { addAlert } = useAlert();
  const [links, setLinks] = useState<Link[] | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [label, setLabel] = useState("");
  const [duration, setDuration] = useState<string>("1d");
  const [customDate, setCustomDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<string | null>(null);
  const [showOld, setShowOld] = useState(false);

  useEffect(
    () =>
      onSnapshot(
        query(
          collection(db, "videoShareLinks"),
          where("videoId", "==", videoId),
        ),
        (snap) =>
          setLinks(
            snap.docs
              .map((doc) => ({ ...(doc.data() as VideoShareLink), id: doc.id }))
              .sort((a, b) => b.createdAt - a.createdAt),
          ),
        () => setLinks([]),
      ),
    [videoId],
  );
  // O "quanto falta" anda sozinho
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const durationMs = (): number | null => {
    if (duration !== "custom")
      return SHARE_DURATIONS.find((d) => d.key === duration)?.ms ?? null;
    if (!customDate) return null;
    const ms = new Date(customDate).getTime() - Date.now();
    return Number.isFinite(ms) ? ms : null;
  };

  const create = async () => {
    const ms = durationMs();
    if (ms === null) return addAlert("Escolha até quando o link vale.");
    if (ms < MIN_SHARE_MS)
      return addAlert("Escolha um horário pelo menos 5 minutos à frente.");
    if (ms > MAX_SHARE_MS)
      return addAlert("O link pode valer no máximo 90 dias.");
    setBusy(true);
    const result = await rentalApi.createShareLink(
      videoId,
      Math.round(ms),
      label,
    );
    setBusy(false);
    if (!result.ok) return addAlert(result.message);
    setCreated(result.data.id);
    setLabel("");
    const copied = await copy(fullUrl(result.data.id));
    addAlert(copied ? "Link criado e copiado!" : "Link criado!");
  };

  const active = (links ?? []).filter(
    (link) => shareState(link, now) === "active",
  );
  const old = (links ?? []).filter(
    (link) => shareState(link, now) !== "active",
  );

  const row = (link: Link) => {
    const state = shareState(link, now);
    const isNew = link.id === created;
    return (
      <li
        key={link.id}
        className={`flex flex-col gap-1.5 rounded-lg border px-3 py-2 ${isNew ? "border-primary-gold/50 bg-primary-gold/[0.07]" : "border-primary-gold/10 bg-primary-black/30"}`}
      >
        <div className="flex items-start justify-between gap-2">
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-xs font-semibold text-primary-gold/90">
              {link.label || "Sem nome"}
            </span>
            <span
              className={`text-[11px] ${state === "active" ? "text-emerald-300/90" : "text-primary-gold/40"}`}
            >
              {state === "active"
                ? `${timeLeftLabel(link.expiresAt, now)} · até ${formatWhen(link.expiresAt)}`
                : state === "revoked"
                  ? "Revogado"
                  : `Expirou em ${formatWhen(link.expiresAt)}`}
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-1 text-[11px] text-primary-gold/50">
            <LuEye size={12} /> {link.views ?? 0}
          </span>
        </div>
        {state === "active" && (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={async () =>
                addAlert(
                  (await copy(fullUrl(link.id)))
                    ? "Link copiado!"
                    : fullUrl(link.id),
                )
              }
              className="flex items-center gap-1 rounded-lg border border-primary-gold/25 px-2.5 py-1 text-[11px] font-semibold text-primary-gold hover:bg-primary-gold/5 cursor-pointer"
            >
              <LuCopy size={12} /> Copiar
            </button>
            <a
              href={whatsappHref(title, link.id, link.expiresAt)}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1 rounded-lg border border-emerald-400/40 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-400/10"
            >
              <FaWhatsapp size={12} /> WhatsApp
            </a>
            <button
              type="button"
              onClick={async () => {
                const result = await rentalApi.revokeShareLink(link.id);
                addAlert(
                  result.ok
                    ? "Link revogado: ele para de funcionar agora."
                    : result.message,
                );
              }}
              className="ml-auto flex items-center gap-1 px-1.5 py-1 text-[11px] text-primary-gold/45 hover:text-invalid-color cursor-pointer"
            >
              <LuBan size={12} /> Revogar
            </button>
          </div>
        )}
      </li>
    );
  };

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-primary-gold/25 bg-primary-black/50 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-primary-gold">
          <LuLink size={13} /> Link especial
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar"
          className="flex h-7 w-7 items-center justify-center rounded-lg text-primary-gold/55 hover:bg-primary-gold/10 hover:text-primary-gold cursor-pointer"
        >
          <LuX size={14} />
        </button>
      </div>
      <p className="-mt-1 text-[11px] leading-relaxed text-primary-gold/50">
        Para mandar este vídeo para alguém, sem precisar de aluguel. Quem tiver
        o link assiste até o prazo acabar (ou até você revogar). Depois, a
        página mostra que o link expirou.
      </p>

      <div className="flex flex-col gap-2">
        <input
          value={label}
          maxLength={60}
          onChange={(event) => setLabel(event.target.value)}
          placeholder="Descrição (opcional, só você vê)"
          aria-label="Descrição"
          className={field}
        />
        <div
          role="radiogroup"
          aria-label="Por quanto tempo"
          className="flex flex-wrap gap-1"
        >
          {[
            ...SHARE_DURATIONS.map((d) => [d.key, d.label] as const),
            ["custom", "Até uma data"] as const,
          ].map(([key, text]) => (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={duration === key}
              onClick={() => setDuration(key)}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                duration === key
                  ? "border-primary-gold bg-primary-gold text-primary-black"
                  : "border-primary-gold/20 text-primary-gold/60 hover:text-primary-gold"
              }`}
            >
              {text}
            </button>
          ))}
        </div>
        {duration === "custom" && (
          <input
            type="datetime-local"
            value={customDate}
            onChange={(event) => setCustomDate(event.target.value)}
            aria-label="Vale até"
            className={`${field} w-fit`}
          />
        )}
        <button
          type="button"
          onClick={create}
          disabled={busy}
          className="flex h-9 w-fit items-center gap-1.5 rounded-lg bg-primary-gold px-4 text-xs font-semibold text-primary-black hover:brightness-110 disabled:opacity-50 cursor-pointer"
        >
          <LuLink size={13} /> {busy ? "Criando…" : "Criar link"}
        </button>
      </div>

      {links === null ? (
        <span className="text-[11px] text-primary-gold/45">
          Carregando os links…
        </span>
      ) : (
        <div className="flex flex-col gap-1.5">
          {active.length > 0 && (
            <ul className="flex flex-col gap-1.5">{active.map(row)}</ul>
          )}
          {active.length === 0 && (
            <span className="text-[11px] text-primary-gold/45">
              Nenhum link valendo agora.
            </span>
          )}
          {old.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => setShowOld((v) => !v)}
                className="self-start text-[11px] text-primary-gold/45 underline underline-offset-2 hover:text-primary-gold cursor-pointer"
              >
                {showOld ? "Esconder" : "Ver"} {old.length}{" "}
                {old.length === 1
                  ? "link vencido ou revogado"
                  : "links vencidos ou revogados"}
              </button>
              {showOld && (
                <ul className="flex flex-col gap-1.5">{old.map(row)}</ul>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
