"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { QRCodeSVG } from "qrcode.react";
import { LuCheck, LuCopy, LuX } from "react-icons/lu";
import { useScrollLock } from "@/components/showcase/scrollLock";
import { useBackToClose } from "@/components/useBackToClose";

/** Endereço da página para o QR: sem o "#..." (âncoras não fazem sentido para quem escaneia). */
export function pageQrUrl(href: string): string {
  const hashAt = href.indexOf("#");
  return hashAt < 0 ? href : href.slice(0, hashAt);
}

/**
 * QR code da página aberta, em tela cheia, para virar o celular para o cliente
 * e ele escanear na mesa. A tela fica acesa enquanto o QR está aberto (quando
 * o navegador deixa). Fecha no botão ou com Esc: tocar no QR não fecha, para o
 * cliente não fechar sem querer.
 */
export default function PageQrOverlay({ label, url, onClose }: { label: string; url: string; onClose: () => void }) {
  const reduce = useReducedMotion();
  const [copied, setCopied] = useState(false);
  const closeButton = useRef<HTMLButtonElement>(null);

  // Trava a rolagem e pausa as animações do tema por baixo
  useScrollLock(true);
  useBackToClose(true, onClose, { esc: false });

  useEffect(() => {
    closeButton.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);

    // Tela acesa enquanto o cliente aponta a câmera
    let lock: WakeLockSentinel | null = null;
    let released = false;
    navigator.wakeLock
      ?.request("screen")
      .then((sentinel) => {
        if (released) sentinel.release().catch(() => {});
        else lock = sentinel;
      })
      .catch(() => {});

    return () => {
      released = true;
      window.removeEventListener("keydown", onKey);
      lock?.release().catch(() => {});
    };
  }, [onClose]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // sem acesso à área de transferência: o endereço continua escrito na tela
    }
  };

  // O endereço sem "https://" fica mais fácil de ler
  const shownUrl = url.replace(/^https?:\/\//, "");

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={`QR code: ${label}`}
      className="fixed inset-0 z-[80] flex flex-col items-center justify-center gap-6 bg-[#0f0d0b] px-5 [padding-bottom:max(1.25rem,env(safe-area-inset-bottom))] [padding-top:max(1.25rem,env(safe-area-inset-top))]"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: { duration: 0.2 } }}
      exit={{ opacity: 0, transition: { duration: 0.16 } }}
    >
      <motion.div
        className="flex w-full max-w-sm flex-col items-center gap-5"
        style={{ willChange: "transform, opacity" }}
        initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: 12 }}
        animate={
          reduce
            ? { opacity: 1, transition: { duration: 0.15 } }
            : { opacity: 1, scale: 1, y: 0, transition: { type: "spring", stiffness: 420, damping: 34, delay: 0.04 } }
        }
        exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.97, transition: { duration: 0.14 } }}
      >
        <div className="flex flex-col items-center gap-1 text-center">
          <span className="font-cinzel text-[11px] uppercase tracking-[0.25em] text-primary-gold/60">Aponte a câmera</span>
          <h2 className="text-xl font-semibold text-primary-gold">{label}</h2>
        </div>

        {/* Fundo branco e margem: as câmeras leem melhor com contraste e borda livre */}
        <div className="rounded-3xl bg-white p-5 shadow-[0_20px_60px_rgba(0,0,0,0.6)]">
          <QRCodeSVG
            value={url}
            level="M"
            marginSize={0}
            bgColor="#ffffff"
            fgColor="#111111"
            style={{ width: "min(68vw, 18rem)", height: "min(68vw, 18rem)" }}
            title={`QR code de ${label}`}
          />
        </div>

        <p className="max-w-full break-all text-center text-xs text-primary-white/55">{shownUrl}</p>

        <div className="flex w-full gap-2">
          <button
            type="button"
            onClick={copy}
            className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-primary-gold/30 px-4 py-3 text-sm text-primary-gold transition-colors hover:border-primary-gold/60"
          >
            {copied ? <LuCheck size={16} /> : <LuCopy size={16} />}
            {copied ? "Link copiado" : "Copiar link"}
          </button>
          <button
            ref={closeButton}
            type="button"
            onClick={onClose}
            className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary-gold px-4 py-3 text-sm font-semibold text-primary-black transition-[filter] hover:brightness-105"
          >
            <LuX size={16} /> Fechar
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
