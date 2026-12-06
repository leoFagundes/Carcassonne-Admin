"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { RentalVideoSettings } from "@/types";
import RentalGameRepository from "@/services/repositories/RentalGameRepository";
import { formatBRL, parseBRL } from "@/rental/money";
import { MAX_VIDEO_PRICE, gameHasVideos, packPrice, sanitizeVideoSettings } from "@/rental/videoPack";
import { FieldNote, PillChoice, SubLabel, ToggleRow } from "./settingsBlocks";

const centsText = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");

/**
 * Regras → Vídeos de como jogar: preço padrão do pacote de cada jogo, aviso
 * antes de pagar, comprar depois e o que vale para aluguéis sem decisão.
 */
export default function VideoSettings({ value, onChange }: { value: RentalVideoSettings | undefined; onChange: (next: RentalVideoSettings) => void }) {
  const v = sanitizeVideoSettings(value);
  const set = (patch: Partial<RentalVideoSettings>) => onChange({ ...v, ...patch });
  const [text, setText] = useState(() => (v.defaultPrice ? centsText(v.defaultPrice) : "0,00"));
  const bad = parseBRL(text) === null;

  // Resumo: jogos com vídeo, quantos pagos e quantos grátis (com o padrão que está na tela)
  const [summary, setSummary] = useState<{ total: number; paid: number } | null>(null);
  useEffect(
    () =>
      RentalGameRepository.subscribeToAll((games) => {
        const withVideo = games.filter(gameHasVideos);
        setSummary({ total: withVideo.length, paid: withVideo.filter((g) => packPrice(g, { videos: v }) > 0).length });
      }),
     
    [v.defaultPrice],
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <SubLabel>Preço padrão do pacote de vídeos de cada jogo</SubLabel>
        <label className="flex items-center gap-2">
          <span className="text-sm text-primary-gold/70">R$</span>
          <input
            inputMode="decimal"
            value={text}
            aria-label="Preço padrão do pacote"
            onChange={(event) => {
              setText(event.target.value);
              const cents = parseBRL(event.target.value);
              if (cents !== null) set({ defaultPrice: Math.min(MAX_VIDEO_PRICE, cents) });
            }}
            className="h-10 w-28 rounded-lg border border-primary-gold/25 bg-primary-black px-3 text-sm text-primary-gold outline-none focus:border-primary-gold/60"
          />
          <span className="text-xs text-primary-gold/55">{v.defaultPrice ? `por jogo (${formatBRL(v.defaultPrice)})` : "grátis"}</span>
        </label>
        {bad && <span className="text-[11px] text-orange-300">Digite um valor (ex.: 5,00; 0,00 = grátis).</span>}
        <FieldNote>
          Vale para os jogos com vídeo que estão em &ldquo;Padrão&rdquo;. O preço escolhido no jogo (cadastro ou Galeria)
          prevalece, mesmo quando é grátis. Um pagamento libera todos os vídeos do jogo; promoções não valem para os vídeos.
        </FieldNote>
      </div>

      <ToggleRow
        checked={v.askBeforePayment}
        onChange={(askBeforePayment) => set({ askBeforePayment })}
        title="Perguntar antes de pagar"
        description={
          v.askBeforePayment
            ? "Ligado: se o cliente não marcou os vídeos pagos de algum jogo, um aviso oferece antes do pagamento (nada vem marcado; aparece uma vez por pedido)."
            : "Desligado: os vídeos só aparecem como opção em cada jogo do pedido."
        }
      />
      <ToggleRow
        checked={v.allowBuyLater}
        onChange={(allowBuyLater) => set({ allowBuyLater })}
        title="Permitir comprar depois"
        description={
          v.allowBuyLater
            ? "Ligado: quem não comprou no pedido pode comprar em Minha conta (Pix ou cartão), enquanto o jogo estiver com ele."
            : "Desligado: os vídeos só podem ser comprados junto com o pedido."
        }
      />

      <div className="flex flex-col gap-2">
        <PillChoice
          label="Aluguéis sem decisão sobre os vídeos"
          options={[
            { value: "free", label: "Liberar grátis" },
            { value: "offer", label: "Oferecer para compra" },
          ]}
          value={v.legacyAccess}
          onChange={(legacyAccess) => set({ legacyAccess })}
        />
        <FieldNote>
          Aluguéis feitos antes dos vídeos serem cobrados, ou de jogos que ganharam vídeo depois do pedido. Os pedidos novos já
          ficam com a escolha do cliente registrada, e mudar preços depois não mexe neles.
        </FieldNote>
      </div>

      <p className="rounded-xl bg-primary-gold/[0.05] px-3 py-2.5 text-xs leading-relaxed text-primary-gold/70">
        {summary === null
          ? "Contando os jogos com vídeo…"
          : summary.total === 0
            ? "Nenhum jogo tem vídeo ainda."
            : `${summary.total} ${summary.total === 1 ? "jogo tem" : "jogos têm"} vídeo: ${summary.paid} pago${summary.paid === 1 ? "" : "s"} e ${summary.total - summary.paid} grátis.`}{" "}
        Os vídeos e o preço de cada jogo ficam em{" "}
        <Link href="/carcassonne?tab=mural" className="font-semibold text-primary-gold underline underline-offset-2">
          Configurações → Galeria → Vídeos
        </Link>
        .
      </p>
    </div>
  );
}
