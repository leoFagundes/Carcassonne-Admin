"use client";

/**
 * Tela final da reserva: um ingresso minimalista. Selo dourado com o "C" que
 * carimba ao aparecer, o que foi reservado (dia, horário, pessoas) e, depois
 * do picote, o código para copiar. Os recortes do picote são furos de verdade
 * (máscara), então o fundo do tema aparece por eles. Sem animação para quem
 * pede menos movimento.
 */
import { useState } from "react";
import { LuCheck, LuCopy } from "react-icons/lu";

type Props = {
  code: string;
  bookingDate: { day: string; month: string; year: string };
  time: string;
  adults: number;
  childs: number;
  name: string;
  onCopied?: () => void;
};

/** "sexta, 19 de dez." → partes curtas para o ingresso. */
function dateParts(d: { day: string; month: string; year: string }) {
  const date = new Date(Number(d.year), Number(d.month) - 1, Number(d.day));
  if (Number.isNaN(date.getTime())) return { weekday: "", day: `${d.day}/${d.month}` };
  const weekday = date.toLocaleDateString("pt-BR", { weekday: "long" }).replace("-feira", "");
  const month = date.toLocaleDateString("pt-BR", { month: "short" }).replace(".", "");
  return { weekday, day: `${date.getDate()} ${month}` };
}

/** Recorte de meia-lua nos dois cantos de um lado (em cima ou embaixo). */
const notch = (side: "top" | "bottom") => {
  const y = side === "top" ? "0" : "100%";
  const g = (x: string) => `radial-gradient(circle 11px at ${x} ${y}, transparent 10.5px, #000 11px)`;
  return {
    WebkitMaskImage: `${g("0")}, ${g("100%")}`,
    maskImage: `${g("0")}, ${g("100%")}`,
    WebkitMaskSize: "51% 100%",
    maskSize: "51% 100%",
    WebkitMaskPosition: "left, right",
    maskPosition: "left, right",
    WebkitMaskRepeat: "no-repeat",
    maskRepeat: "no-repeat",
  } as const;
};

export default function ReserveTicket({ code, bookingDate, time, adults, childs, name, onCopied }: Props) {
  const [copied, setCopied] = useState(false);
  const { weekday, day } = dateParts(bookingDate);
  const people = (adults || 0) + (childs || 0);
  const firstName = name.trim().split(/\s+/)[0] ?? "";

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      onCopied?.();
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // sem área de transferência: o código continua à vista para anotar
    }
  };

  return (
    <div className="ticket-in w-full" role="group" aria-label="Reserva confirmada">
      <style>{`
        @keyframes ticket-in { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
        @keyframes seal-stamp {
          0% { opacity: 0; transform: scale(1.6) rotate(-14deg); }
          60% { opacity: 1; transform: scale(0.94) rotate(2deg); }
          100% { opacity: 1; transform: scale(1) rotate(0); }
        }
        @keyframes seal-ring { from { opacity: 0.55; transform: scale(1); } to { opacity: 0; transform: scale(1.7); } }
        .ticket-in { animation: ticket-in 0.45s ease-out both; }
        .seal { animation: seal-stamp 0.55s cubic-bezier(0.2, 0.9, 0.3, 1.2) 0.25s both; }
        .seal-ring { animation: seal-ring 0.7s ease-out 0.6s both; }
        @media (prefers-reduced-motion: reduce) {
          .ticket-in, .seal, .seal-ring { animation: none; }
          .seal-ring { opacity: 0; }
        }
      `}</style>

      {/* Parte de cima: selo, título e o que foi reservado */}
      <div className="flex flex-col items-center gap-5 rounded-t-2xl bg-secondary-black/80 px-6 pb-6 pt-8 text-center backdrop-blur-sm" style={notch("bottom")}>
        <span className="relative flex h-14 w-14 items-center justify-center" aria-hidden>
          <span className="seal-ring absolute inset-0 rounded-full border border-primary-gold/60" />
          <span className="seal flex h-14 w-14 items-center justify-center rounded-full border border-primary-gold/70 bg-gradient-to-b from-primary-gold/25 to-primary-gold/5 shadow-[0_0_24px_rgba(230,197,107,0.18)]">
            <span className="font-cinzel text-2xl font-semibold leading-none text-primary-gold">C</span>
          </span>
        </span>

        <div className="flex flex-col gap-1">
          <p className="font-cinzel text-xl font-semibold tracking-wide text-primary-gold sm:text-2xl">Reserva confirmada</p>
          {firstName && <p className="text-sm text-primary-gold/55">Em nome de {firstName}</p>}
        </div>

        <dl className="grid w-full grid-cols-3 divide-x divide-primary-gold/10 border-t border-primary-gold/10 pt-5">
          {[
            { label: "Dia", value: day, sub: weekday },
            { label: "Horário", value: time || "—" },
            { label: people === 1 ? "Pessoa" : "Pessoas", value: String(people) },
          ].map((it) => (
            <div key={it.label} className="flex flex-col items-center gap-1 px-1">
              <dt className="text-[10px] uppercase tracking-[0.2em] text-primary-gold/40">{it.label}</dt>
              <dd className="text-base font-semibold tabular-nums text-primary-gold">{it.value}</dd>
              {it.sub && <dd className="-mt-0.5 text-[11px] capitalize text-primary-gold/45">{it.sub}</dd>}
            </div>
          ))}
        </dl>
      </div>

      {/* Picote */}
      <div className="relative h-0" aria-hidden>
        <div className="absolute inset-x-6 top-0 border-t border-dashed border-primary-gold/40" />
      </div>

      {/* Canhoto: o código */}
      <div className="flex items-center justify-between gap-3 rounded-b-2xl bg-secondary-black/80 px-6 py-5 backdrop-blur-sm" style={notch("top")}>
        <div className="flex min-w-0 flex-col items-start gap-0.5">
          <span className="text-[10px] uppercase tracking-[0.2em] text-primary-gold/40">Código</span>
          <span className="font-mono text-xl font-bold tracking-[0.2em] text-primary-gold">{code}</span>
        </div>
        <button
          type="button"
          onClick={() => void copy()}
          aria-label={copied ? "Código copiado" : "Copiar o código"}
          className={`flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${
            copied
              ? "border-emerald-400/40 text-emerald-300"
              : "border-primary-gold/25 text-primary-gold/75 hover:border-primary-gold/60 hover:text-primary-gold"
          }`}
        >
          {copied ? <LuCheck size={14} /> : <LuCopy size={14} />}
          {copied ? "Copiado" : "Copiar"}
        </button>
      </div>
    </div>
  );
}
