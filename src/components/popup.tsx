"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { LuX } from "react-icons/lu";
import Checkbox from "./checkbox";
import { useBackToClose } from "./useBackToClose";
import { useScrollLock } from "./showcase/scrollLock";
import { hiddenUntilEndOfNight, isPopupHidden, popupHideKey } from "@/utils/popupHide";

interface PopupProps {
  /** Id do popup: "Ocultar por hoje" esconde só ele. */
  popupId: string;
  onClose: VoidFunction;
  url: string;
  title?: string;
  description?: string;
}

// Chave antiga (escondia todos os popups por 5 horas)
const LEGACY_KEY = "popupHiddenUntil";
// Espera a tela de carregamento sair antes de aparecer
const SETTLE_MS = 450;
// Foto que não chega nesse tempo: o popup nem aparece (surgir no meio da leitura incomoda)
const GIVE_UP_MS = 6000;

const EASE_OUT = "cubic-bezier(0.165, 0.84, 0.44, 1)";

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Aviso do cardápio (imagem, com título e descrição opcionais). Só aparece
 * com a imagem já pronta, depois que a página carregou — sem caixa vazia
 * crescendo. A caixa fica do tamanho da imagem. Fecha no X, tocando fora,
 * no Esc ou no "voltar" do celular.
 */
export default function Popup({ popupId, onClose, url, title, description }: PopupProps) {
  const [isChecked, setIsChecked] = useState(false);
  const [visible, setVisible] = useState(false);
  const [hasImage, setHasImage] = useState(true);
  const backdropRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const closing = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const hasText = !!(title || description);

  // Escondido por hoje, ou só depois de a imagem estar pronta para pintar
  useEffect(() => {
    try {
      localStorage.removeItem(LEGACY_KEY);
      if (isPopupHidden(localStorage.getItem(popupHideKey(popupId)))) {
        onCloseRef.current();
        return;
      }
    } catch {
      // sem armazenamento: mostra normalmente
    }

    let cancelled = false;
    const image = new Image();
    image.src = url;
    const loaded = image.decode().then(
      () => true,
      () => false,
    );
    const settled = new Promise((resolve) => window.setTimeout(resolve, SETTLE_MS));
    const giveUp = window.setTimeout(() => {
      cancelled = true;
      onCloseRef.current();
    }, GIVE_UP_MS);

    Promise.all([loaded, settled]).then(([ok]) => {
      if (cancelled) return;
      window.clearTimeout(giveUp);
      // Imagem quebrada: só o texto, se houver; sem texto, não há o que mostrar
      if (!ok && !hasText) {
        onCloseRef.current();
        return;
      }
      setHasImage(ok);
      setVisible(true);
    });
    return () => {
      cancelled = true;
      window.clearTimeout(giveUp);
    };
  }, [popupId, url, hasText]);

  // Entrada: o véu escurece e a caixa sobe um pouco, crescendo
  useLayoutEffect(() => {
    if (!visible) return;
    const backdrop = backdropRef.current;
    const panel = panelRef.current;
    if (!backdrop || !panel) return;
    const still = reducedMotion();
    backdrop.animate([{ opacity: 0 }, { opacity: 1 }], { duration: still ? 150 : 250, easing: "ease-out" });
    panel.animate(
      still
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [
            { opacity: 0, transform: "translateY(14px) scale(0.96)" },
            { opacity: 1, transform: "translateY(0px) scale(1)" },
          ],
      { duration: still ? 150 : 380, easing: EASE_OUT },
    );
    // Teclado: o foco vai para o X (e volta para onde estava ao fechar)
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus({ preventScroll: true });
    return () => previous?.focus?.({ preventScroll: true });
  }, [visible]);

  const close = () => {
    if (closing.current) return;
    closing.current = true;
    if (isChecked) {
      try {
        localStorage.setItem(popupHideKey(popupId), hiddenUntilEndOfNight().toISOString());
      } catch {
        // segue sem guardar
      }
    }
    const backdrop = backdropRef.current;
    const panel = panelRef.current;
    if (!backdrop || !panel || reducedMotion()) {
      onClose();
      return;
    }
    const options: KeyframeAnimationOptions = { duration: 180, easing: "ease-in", fill: "forwards" };
    backdrop.animate([{ opacity: 1 }, { opacity: 0 }], { ...options, duration: 200 });
    panel
      .animate(
        [
          { opacity: 1, transform: "translateY(0px) scale(1)" },
          { opacity: 0, transform: "translateY(6px) scale(0.97)" },
        ],
        options,
      )
      .finished.then(onClose, onClose);
  };

  // "Voltar" do celular e Esc fecham; a página atrás não rola
  useBackToClose(visible, close);
  useScrollLock(visible);

  // Tab fica dentro do popup (X e "Ocultar por hoje")
  const keepFocusInside = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Tab" || !panelRef.current) return;
    const focusable = Array.from(
      panelRef.current.querySelectorAll<HTMLElement>("button, input, [tabindex]:not([tabindex='-1'])"),
    ).filter((element) => !element.hasAttribute("disabled"));
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  if (!visible) return null;

  return (
    <div
      ref={backdropRef}
      // Desfoque só no computador: no celular, com tema ativo, desfocar a
      // página animada por trás pesa e pode piscar
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 sm:bg-black/65 sm:backdrop-blur-[4px] p-4"
      onClick={close}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title || "Aviso"}
        onKeyDown={keepFocusInside}
        onClick={(event) => event.stopPropagation()}
        className={`modal-skin relative flex flex-col max-w-full overflow-hidden rounded-2xl border border-primary-gold/20 bg-secondary-black shadow-[0_0_40px_rgba(0,0,0,0.6)] ${
          hasImage ? "w-fit min-w-[240px]" : "w-[360px]"
        }`}
      >
        {hasImage && (
          // A caixa fica do tamanho da imagem (sem faixas vazias dos lados)
          <img
            src={url}
            alt={title || "Aviso"}
            draggable={false}
            className={`block mx-auto w-auto h-auto max-w-[min(400px,calc(100vw-2rem))] ${
              hasText ? "max-h-[56dvh]" : "max-h-[70dvh]"
            }`}
          />
        )}

        <button
          ref={closeRef}
          type="button"
          onClick={close}
          aria-label="Fechar"
          className={`absolute top-3 right-3 p-2 rounded-full border border-primary-gold/25 text-primary-gold/80 hover:text-primary-gold hover:border-primary-gold/50 transition-colors cursor-pointer ${
            hasImage ? "bg-primary-black/75 sm:bg-primary-black/60 sm:backdrop-blur-sm" : "bg-transparent"
          }`}
        >
          <LuX size={16} />
        </button>

        {/* Título e descrição (opcionais): acompanham a largura da imagem */}
        {hasText && (
          <div
            className={`relative flex flex-col items-center gap-2 w-0 min-w-full px-5 pb-3 max-h-[24dvh] overflow-y-auto text-center bg-gradient-to-b from-primary-gold/[0.05] to-transparent ${
              hasImage ? "pt-4 border-t border-primary-gold/10" : "pt-12"
            }`}
          >
            <div className="w-10 h-px shrink-0 bg-gradient-to-r from-transparent via-primary-gold/50 to-transparent" />
            {title && (
              <span className="text-lg font-semibold text-primary-gold tracking-wide leading-snug">{title}</span>
            )}
            {description && (
              <p className="text-sm text-primary-gold/55 leading-relaxed whitespace-pre-line max-w-[320px]">
                {description}
              </p>
            )}
          </div>
        )}

        <div className="w-0 min-w-full px-4 py-3 border-t border-primary-gold/10">
          <Checkbox
            checked={isChecked}
            setChecked={(event) => setIsChecked(event.target.checked)}
            label="Ocultar por hoje"
            withoutBackground
          />
        </div>
      </div>
    </div>
  );
}
