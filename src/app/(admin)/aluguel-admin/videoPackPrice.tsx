"use client";

import { useState } from "react";
import type { RentalVideoPack } from "@/types";
import { formatBRL, parseBRL } from "@/rental/money";
import { MAX_VIDEO_PRICE, sanitizeVideoPack } from "@/rental/videoPack";

const centsText = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");

/** Selo do preço do pacote: "Grátis", "R$ 5,00 · padrão", "R$ 8,00". */
export function packBadgeText(
  pack: RentalVideoPack | undefined,
  defaultPrice: number,
): string {
  const p = sanitizeVideoPack(pack);
  if (p.pricing === "free") return "Grátis";
  if (p.pricing === "custom") return p.price ? formatBRL(p.price) : "Grátis";
  return defaultPrice
    ? `${formatBRL(defaultPrice)} · padrão`
    : "Grátis · padrão";
}

/**
 * Preço do pacote de vídeos do jogo: o padrão de Regras, grátis ou outro
 * valor. O escolhido aqui vale sobre o padrão (até "grátis").
 */
export default function VideoPackPrice({
  value,
  onChange,
  defaultPrice,
  compact = false,
}: {
  value: RentalVideoPack | undefined;
  onChange: (next: RentalVideoPack) => void;
  /** Preço padrão de Regras → Vídeos (centavos). */
  defaultPrice: number;
  compact?: boolean;
}) {
  const pack = sanitizeVideoPack(value);
  const [text, setText] = useState(() =>
    pack.pricing === "custom" && pack.price ? centsText(pack.price) : "",
  );
  const bad =
    pack.pricing === "custom" && text.trim() !== "" && parseBRL(text) === null;

  const options: { key: RentalVideoPack["pricing"]; label: string }[] = [
    {
      key: "default",
      label: `Padrão (${defaultPrice ? formatBRL(defaultPrice) : "grátis"})`,
    },
    { key: "free", label: "Grátis" },
    { key: "custom", label: "Outro valor" },
  ];

  return (
    <div className="flex flex-col gap-2">
      {!compact && (
        <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-primary-gold/65">
          Preço do pacote de vídeos
        </span>
      )}
      <div
        role="radiogroup"
        aria-label="Preço do pacote de vídeos"
        className="flex flex-wrap gap-1.5"
      >
        {options.map((o) => (
          <button
            key={o.key}
            type="button"
            role="radio"
            aria-checked={pack.pricing === o.key}
            onClick={() => {
              if (o.key === "custom") {
                const cents = parseBRL(text);
                onChange({
                  pricing: "custom",
                  price:
                    cents !== null ? Math.min(MAX_VIDEO_PRICE, cents) : 500,
                });
                if (cents === null) setText("5,00");
              } else onChange({ pricing: o.key });
            }}
            className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              pack.pricing === o.key
                ? "border-primary-gold bg-primary-gold text-primary-black"
                : "border-primary-gold/20 text-primary-gold/60 hover:border-primary-gold/50 hover:text-primary-gold"
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
      {pack.pricing === "custom" && (
        <label className="flex items-center gap-2">
          <span className="text-sm text-primary-gold/70">R$</span>
          <input
            inputMode="decimal"
            value={text}
            aria-label="Preço do pacote"
            onChange={(event) => {
              setText(event.target.value);
              const cents = parseBRL(event.target.value);
              if (cents !== null)
                onChange({
                  pricing: "custom",
                  price: Math.min(MAX_VIDEO_PRICE, cents),
                });
            }}
            className="h-9 w-28 rounded-lg border border-primary-gold/25 bg-primary-black px-3 text-sm text-primary-gold outline-none focus:border-primary-gold/60"
          />
          {bad && (
            <span className="text-[11px] text-orange-300">Ex.: 5,00</span>
          )}
        </label>
      )}
      {!compact && (
        <span className="text-[11px] leading-relaxed text-primary-gold/45">
          {pack.pricing === "default"
            ? "Segue o preço padrão de Regras → Vídeos de como jogar."
            : pack.pricing === "free"
              ? "Grátis neste jogo, mesmo que o padrão seja pago."
              : "Este valor vale só neste jogo, no lugar do padrão."}{" "}
          Um pagamento libera todos os vídeos do jogo enquanto ele estiver com o
          cliente. Promoções não valem para os vídeos.
        </span>
      )}
    </div>
  );
}
