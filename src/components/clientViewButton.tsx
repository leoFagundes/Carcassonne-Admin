"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { AnimatePresence } from "framer-motion";
import { LuArrowRight, LuExternalLink, LuEye, LuQrCode, LuTriangleAlert } from "react-icons/lu";
import Tooltip from "@/components/Tooltip";
import PageQrOverlay from "@/components/pageQrOverlay";
import PopoverMenu from "@/components/popoverMenu";
import { useSiteConfig } from "@/contexts/siteConfigProvider";
import { clientPageUrl, isInstalledApp, siteAreaOff } from "@/utils/clientView";
import type { SiteArea } from "@/types";

export type ClientViewPage = {
  href: string;
  /** Nome da página no site (aparece no menu e no QR). */
  label: string;
  /** Área de Configurações → Geral que pode desligar a página. */
  area?: SiteArea;
  /** Recomendação de música (tem a própria chave de ligar/desligar). */
  music?: boolean;
};

// Cabeçalho: 36px, como os outros botões (headerActions). Cards: igual aos botões da linha.
const TRIGGER = {
  md: { box: "h-9 w-9 items-center justify-center rounded-lg", icon: 16 },
  row: { box: "p-1.5 rounded-md", icon: 15 },
} as const;

function Option({
  icon,
  label,
  description,
  onSelect,
}: {
  icon: ReactNode;
  label: string;
  description: string;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onSelect}
      className="flex w-full cursor-pointer items-start gap-2.5 rounded-lg px-2.5 py-2 text-left text-primary-gold/80 transition-colors hover:bg-primary-gold/10 hover:text-primary-gold"
    >
      <span className="mt-0.5 shrink-0 text-primary-gold/60">{icon}</span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-sm font-medium">{label}</span>
        <span className="text-[11px] leading-snug text-primary-gold/45">{description}</span>
      </span>
    </button>
  );
}

/**
 * "Ver no site": abre a página do cliente que corresponde à página do admin.
 * - No app instalado abre na mesma tela (o botão "Admin" do site traz de
 *   volta); no navegador, numa aba nova.
 * - O menu também abre do outro jeito e mostra o QR code da página.
 * - Avisa quando a área está desligada para os clientes.
 * `confirmLeave`: pergunta antes de sair da tela (ex.: planta com mudanças não salvas).
 * `warning`: aviso extra no menu (ex.: evento inativo).
 */
export default function ClientViewButton({
  pages,
  size = "md",
  warning,
  confirmLeave,
}: {
  pages: ClientViewPage[];
  size?: keyof typeof TRIGGER;
  warning?: string;
  confirmLeave?: () => Promise<boolean>;
}) {
  const router = useRouter();
  const configs = useSiteConfig();
  const [open, setOpen] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [qr, setQr] = useState<ClientViewPage | null>(null);

  useEffect(() => {
    setInstalled(isInstalledApp());
    setMounted(true);
  }, []);
  const closeQr = useCallback(() => setQr(null), []);

  const openHere = async (page: ClientViewPage) => {
    setOpen(false);
    if (confirmLeave && !(await confirmLeave())) return;
    router.push(page.href);
  };

  const openNewTab = (page: ClientViewPage) => {
    setOpen(false);
    window.open(page.href, "_blank", "noopener,noreferrer");
  };

  const offPages = pages.filter((page) => siteAreaOff(configs, page));
  const single = pages.length === 1;
  const buttonLabel = single ? `Ver ${pages[0].label} no site` : "Ver no site";

  return (
    <>
      <PopoverMenu
        open={open}
        onOpenChange={setOpen}
        label={buttonLabel}
        anchor={
          <Tooltip direction="bottom" content={buttonLabel} disabled={open}>
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={open}
              aria-label={buttonLabel}
              onClick={() => setOpen((value) => !value)}
              className={`relative flex cursor-pointer border transition-all ${TRIGGER[size].box} ${
                size === "row" ? "border-transparent hover:bg-primary-gold/10" : ""
              } ${
                open
                  ? "border-primary-gold/50 text-primary-gold"
                  : `${size === "row" ? "" : "border-primary-gold/20 hover:border-primary-gold/50"} text-primary-gold/50 hover:text-primary-gold`
              }`}
            >
              <LuEye size={TRIGGER[size].icon} />
              {/* Página desligada para os clientes: ponto laranja no botão */}
              {offPages.length > 0 && (
                <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-orange-400" />
              )}
            </button>
          </Tooltip>
        }
      >
        {(offPages.length > 0 || warning) && (
          <div className="mb-0.5 flex flex-col gap-1 rounded-lg border border-orange-400/25 bg-orange-400/[0.07] px-2.5 py-2 text-[11px] leading-snug text-orange-200/90">
            {offPages.map((page) => (
              <span key={page.href} className="flex gap-1.5">
                <LuTriangleAlert size={13} className="mt-px shrink-0" />
                {single ? "Desligada para os clientes" : `${page.label}: desligada para os clientes`} (Configurações → Geral).
              </span>
            ))}
            {warning && (
              <span className="flex gap-1.5">
                <LuTriangleAlert size={13} className="mt-px shrink-0" />
                {warning}
              </span>
            )}
          </div>
        )}

        {pages.map((page, index) => (
          <div
            key={page.href}
            className={`flex flex-col gap-0.5 ${index > 0 ? "border-t border-primary-gold/10 pt-1" : ""}`}
          >
            {!single && (
              <span className="px-2.5 pt-1 text-[10px] uppercase tracking-[0.18em] text-primary-gold/45">{page.label}</span>
            )}
            {installed ? (
              <>
                <Option
                  icon={<LuArrowRight size={15} />}
                  label="Abrir aqui no app"
                  description="Para voltar, toque em Admin no canto da página."
                  onSelect={() => openHere(page)}
                />
                <Option
                  icon={<LuExternalLink size={15} />}
                  label="Abrir no navegador"
                  description="Sai do app; lá o botão Admin pode não aparecer."
                  onSelect={() => openNewTab(page)}
                />
              </>
            ) : (
              <>
                <Option
                  icon={<LuExternalLink size={15} />}
                  label="Abrir em nova aba"
                  description="O admin continua aberto nesta aba."
                  onSelect={() => openNewTab(page)}
                />
                <Option
                  icon={<LuArrowRight size={15} />}
                  label="Abrir nesta aba"
                  description="Para voltar, use o botão Admin no canto da página."
                  onSelect={() => openHere(page)}
                />
              </>
            )}
            <Option
              icon={<LuQrCode size={15} />}
              label="Mostrar QR code"
              description="Para o cliente escanear com a câmera."
              onSelect={() => {
                setOpen(false);
                setQr(page);
              }}
            />
          </div>
        ))}
      </PopoverMenu>

      {mounted &&
        createPortal(
          <AnimatePresence>
            {qr && (
              <PageQrOverlay
                key="client-view-qr"
                label={qr.label}
                url={clientPageUrl(qr.href, window.location.origin)}
                onClose={closeQr}
              />
            )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  );
}
