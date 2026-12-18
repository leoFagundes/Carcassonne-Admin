"use client";

import Loader from "@/components/loader";
import ThemeLogoAccessory from "@/components/siteTheme/ThemeLogoAccessory";
import OpenNowBadge from "@/components/openNowBadge";
import DeviceReservesPanel from "@/components/reserves/deviceReservesPanel";
import { useSiteTheme } from "@/components/siteTheme/siteThemeContext";
import { useSiteLogo } from "@/contexts/siteConfigProvider";
import { SITE_LOGOS } from "@/utils/siteLogo";
import LinksRepository from "@/services/repositories/LinksRepository";
import { LinkType } from "@/types";
import { getLucideIcon } from "@/utils/utilFunctions";
import { linktreeDay, linktreeOrder, type PublicLink } from "@/utils/linktree";
import { fetchPublicLinks } from "@/services/publicData";
import { sendLinktreeEvent } from "@/utils/linktreeTrack";
import { useCallback, useEffect, useMemo, useState } from "react";

/** Cada tentativa de buscar os links desiste depois disso (nunca fica girando para sempre). */
const LOAD_TIMEOUT_MS = 8_000;

/** A promessa, ou null se passar do tempo (a leitura do banco pode travar em alguns celulares). */
function orNullAfter<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(null), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      () => {
        clearTimeout(t);
        resolve(null);
      },
    );
  });
}

// const LINKS: LinkItem[] = [
//   {
//     id: "1",
//     name: "Instagram",
//     url: "https://instagram.com/carcassonnepub",
//     icon: "instagram",
//     description: "Fotos, eventos e novidades",
//   },
//   {
//     id: "2",
//     name: "WhatsApp",
//     url: "https://wa.me/5500000000000",
//     icon: "message-circle",
//     description: "Fale conosco diretamente",
//   },
//   {
//     id: "3",
//     name: "Cardápio",
//     url: "https://carcassonnepub.com/cardapio",
//     icon: "book-open",
//     description: "Drinks, petiscos e combos",
//   },
//   {
//     id: "4",
//     name: "Reserve uma Mesa",
//     url: "https://carcassonnepub.com/reservas",
//     icon: "calendar",
//     description: "Garanta seu lugar na partida",
//   },
//   {
//     id: "5",
//     name: "Ludoteca — Catálogo de Jogos",
//     url: "https://carcassonnepub.com/jogos",
//     icon: "dice-5",
//     description: "+200 jogos disponíveis",
//   },
//   {
//     id: "6",
//     name: "Eventos & Torneios",
//     url: "https://carcassonnepub.com/eventos",
//     icon: "trophy",
//     description: "Campeonatos e noites temáticas",
//   },
// ];

// Minimal SVG icons map
// const ICONS: Record<string, React.FC<{ size?: number }>> = {
//   instagram: ({ size = 20 }) => (
//     <svg
//       width={size}
//       height={size}
//       viewBox="0 0 24 24"
//       fill="none"
//       stroke="currentColor"
//       strokeWidth="1.5"
//       strokeLinecap="round"
//       strokeLinejoin="round"
//     >
//       <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
//       <circle cx="12" cy="12" r="4" />
//       <circle cx="17.5" cy="6.5" r="0.5" fill="currentColor" />
//     </svg>
//   ),
//   "message-circle": ({ size = 20 }) => (
//     <svg
//       width={size}
//       height={size}
//       viewBox="0 0 24 24"
//       fill="none"
//       stroke="currentColor"
//       strokeWidth="1.5"
//       strokeLinecap="round"
//       strokeLinejoin="round"
//     >
//       <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
//     </svg>
//   ),
//   "book-open": ({ size = 20 }) => (
//     <svg
//       width={size}
//       height={size}
//       viewBox="0 0 24 24"
//       fill="none"
//       stroke="currentColor"
//       strokeWidth="1.5"
//       strokeLinecap="round"
//       strokeLinejoin="round"
//     >
//       <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
//       <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
//     </svg>
//   ),
//   calendar: ({ size = 20 }) => (
//     <svg
//       width={size}
//       height={size}
//       viewBox="0 0 24 24"
//       fill="none"
//       stroke="currentColor"
//       strokeWidth="1.5"
//       strokeLinecap="round"
//       strokeLinejoin="round"
//     >
//       <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
//       <line x1="16" y1="2" x2="16" y2="6" />
//       <line x1="8" y1="2" x2="8" y2="6" />
//       <line x1="3" y1="10" x2="21" y2="10" />
//     </svg>
//   ),
//   "dice-5": ({ size = 20 }) => (
//     <svg
//       width={size}
//       height={size}
//       viewBox="0 0 24 24"
//       fill="none"
//       stroke="currentColor"
//       strokeWidth="1.5"
//       strokeLinecap="round"
//       strokeLinejoin="round"
//     >
//       <rect x="2" y="2" width="20" height="20" rx="3" ry="3" />
//       <circle cx="7" cy="7" r="1" fill="currentColor" />
//       <circle cx="17" cy="7" r="1" fill="currentColor" />
//       <circle cx="12" cy="12" r="1" fill="currentColor" />
//       <circle cx="7" cy="17" r="1" fill="currentColor" />
//       <circle cx="17" cy="17" r="1" fill="currentColor" />
//     </svg>
//   ),
//   trophy: ({ size = 20 }) => (
//     <svg
//       width={size}
//       height={size}
//       viewBox="0 0 24 24"
//       fill="none"
//       stroke="currentColor"
//       strokeWidth="1.5"
//       strokeLinecap="round"
//       strokeLinejoin="round"
//     >
//       <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
//       <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
//       <path d="M4 22h16" />
//       <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
//       <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
//       <path d="M18 2H6v7a6 6 0 0 0 12 0V2z" />
//     </svg>
//   ),
// };

function LinkCard({ link, index }: { link: LinkType & { id: string }; index: number }) {
  const [hovered, setHovered] = useState(false);
  const Icon = getLucideIcon(link.icon);

  return (
    <a
      href={link.url}
      target="_blank"
      rel="noopener noreferrer"
      // Toque, Enter e clique do meio (abrir em nova aba) contam
      onClick={() => sendLinktreeEvent({ kind: "click", id: link.id })}
      onAuxClick={(e) => {
        if (e.button === 1) sendLinktreeEvent({ kind: "click", id: link.id });
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        animationDelay: `${index * 80}ms`,
      }}
      className={`group relative flex items-center gap-4 w-full px-5 py-4 rounded-xl border backdrop-blur-sm transition-all duration-300 hover:border-primary-gold/70 hover:bg-secondary-black hover:shadow-[0_0_24px_rgba(230,197,107,0.12)] animate-fade-in-up ${
        link.isFeatured
          ? "border-primary-gold/55 bg-gradient-to-r from-primary-gold/[0.10] via-secondary-black/70 to-secondary-black/60 shadow-[0_0_18px_rgba(230,197,107,0.10)]"
          : "border-primary-gold/20 bg-secondary-black/60"
      }`}
    >
      {/* Left glow line */}
      <span
        className="absolute left-0 top-1/2 -translate-y-1/2 h-8 w-[2px] rounded-full transition-all duration-300"
        style={{
          background: hovered || link.isFeatured
            ? "linear-gradient(to bottom, #e6c56b, #d4af37)"
            : "transparent",
        }}
      />

      {/* Icon */}
      {Icon && (
        <span className="flex items-center justify-center w-10 h-10 rounded-lg border border-primary-gold/20 bg-primary-black/50 text-primary-gold/60 group-hover:text-primary-gold group-hover:border-primary-gold/50 transition-all duration-300 shrink-0">
          <Icon size={18} />
        </span>
      )}

      {/* Text */}
      <span className="flex flex-col gap-0.5 flex-1 min-w-0">
        <span className={`flex items-center gap-1.5 text-sm font-medium tracking-wide group-hover:text-primary-gold transition-colors duration-200 ${link.isFeatured ? "text-primary-gold" : "text-primary-white"}`}>
          {link.isFeatured && (
            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="shrink-0 text-primary-gold">
              <path d="M12 2l2.9 6.26L22 9.27l-5 4.87L18.18 21 12 17.77 5.82 21 7 14.14l-5-4.87 7.1-1.01L12 2z" />
            </svg>
          )}
          {link.name}
        </span>
        {link.description && (
          <span className="text-primary-white/35 text-xs truncate group-hover:text-primary-white/55 transition-colors duration-200">
            {link.description}
          </span>
        )}
      </span>

      {/* Arrow */}
      <span className="text-primary-gold/30 group-hover:text-primary-gold/80 transition-all duration-300 group-hover:translate-x-0.5 shrink-0">
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M5 12h14M12 5l7 7-7 7" />
        </svg>
      </span>
    </a>
  );
}

/**
 * initialLinks: links que o servidor já leu (vêm prontos no HTML). Se o
 * servidor não conseguiu, a página busca sozinha: primeiro pelo servidor de
 * novo, depois direto no banco; se nada responder, mostra um aviso com
 * "Tentar de novo" no lugar de ficar carregando.
 */
export default function LinktreeView({ initialLinks }: { initialLinks: PublicLink[] | null }) {
  const [links, setLinks] = useState<(LinkType & { id: string })[]>(initialLinks ?? []);
  const [status, setStatus] = useState<"pronto" | "carregando" | "falhou">(initialLinks ? "pronto" : "carregando");
  const siteTheme = useSiteTheme();
  const logo = useSiteLogo();

  const fetchLinks = useCallback(async () => {
    setStatus("carregando");
    let list: (LinkType & { id: string })[] | null = await fetchPublicLinks();
    if (!list) {
      const direct = await orNullAfter(LinksRepository.getAll(), LOAD_TIMEOUT_MS);
      list = direct && direct.length > 0 ? direct : null;
    }
    if (list) {
      setLinks(list);
      setStatus("pronto");
    } else {
      setStatus("falhou");
    }
  }, []);

  useEffect(() => {
    if (!initialLinks) fetchLinks();
  }, [initialLinks, fetchLinks]);

  // Conta 1 acesso por aba e por dia (recarregar a página não conta de novo)
  useEffect(() => {
    const key = `linktree-view:${linktreeDay()}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      // Sem sessionStorage (modo privado antigo): conta mesmo assim
    }
    sendLinktreeEvent({ kind: "view" });
  }, []);

  // Destacados primeiro; entre eles e no resto, a ordem normal
  const sortedLinks = useMemo(() => linktreeOrder(links), [links]);

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Cinzel:wght@400;600;700&family=Raleway:wght@300;400;500&display=swap');

        .font-cinzel { font-family: 'Cinzel', serif; }
        .font-raleway { font-family: 'Raleway', sans-serif; }

        @keyframes fade-in-up {
          from { opacity: 0; transform: translateY(16px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        @keyframes fade-in {
          from { opacity: 0; }
          to   { opacity: 1; }
        }
        @keyframes shimmer {
          0%   { background-position: -200% center; }
          100% { background-position: 200% center; }
        }
        @keyframes float {
          0%, 100% { transform: translateY(0px); }
          50%       { transform: translateY(-6px); }
        }

        .animate-fade-in-up {
          animation: fade-in-up 0.5s ease both;
        }
        .animate-fade-in {
          animation: fade-in 0.8s ease both;
        }
        .animate-float {
          animation: float 4s ease-in-out infinite;
        }
        .text-gradient-gold {
          background: linear-gradient(135deg, #e6c56b 0%, #f5e09a 40%, #d4af37 70%, #e6c56b 100%);
          background-size: 200% auto;
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
          background-clip: text;
          animation: shimmer 4s linear infinite;
        }

        /* Hex grid texture */
        .hex-bg {
          background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='56' height='100'%3E%3Cpath d='M28 66L0 50V16L28 0l28 16v34zm0 0l28 16v34l-28 16L0 116V82z' fill='none' stroke='%23e6c56b' stroke-opacity='0.04' stroke-width='1'/%3E%3C/svg%3E");
        }

        .crown-glow {
          filter: drop-shadow(0 0 12px rgba(230, 197, 107, 0.5));
        }
      `}</style>

      {/* Com um tema ativo o fundo fica transparente para as decorações aparecerem */}
      <main
        className={`relative min-h-screen font-raleway overflow-hidden flex items-center justify-center py-16 px-4 ${
          siteTheme === "default" ? "bg-primary-black" : ""
        }`}
      >
        {/* Hex texture overlay */}
        <div className="hex-bg absolute inset-0 pointer-events-none" />

        {/* Radial gold glow center */}
        <div
          className="absolute top-0 left-1/2 -translate-x-1/2 w-[600px] h-[400px] pointer-events-none"
          style={{
            background:
              "radial-gradient(ellipse at center, rgba(230,197,107,0.07) 0%, transparent 70%)",
          }}
        />

        {/* Bottom vignette (some com tema, para não apagar as decorações do rodapé) */}
        {siteTheme === "default" && (
          <div
            className="absolute bottom-0 inset-x-0 h-40 pointer-events-none"
            style={{
              background:
                "linear-gradient(to top, rgba(10,10,10,0.9), transparent)",
            }}
          />
        )}

        <div className="relative z-10 w-full max-w-sm flex flex-col items-center gap-8">
          {/* Logo / Avatar */}
          <div
            className="animate-fade-in flex flex-col items-center gap-4"
            style={{ animationDelay: "0ms" }}
          >
            <div className="animate-float relative isolate">
              {/* Outer ring */}
              <div
                className="w-24 h-24 rounded-full flex items-center justify-center"
                style={{
                  background:
                    "linear-gradient(135deg, #e6c56b 0%, #d4af37 50%, #8B6914 100%)",
                  padding: "2px",
                }}
              >
                <div className="w-full h-full rounded-full bg-primary-black flex items-center justify-center overflow-hidden">
                  {/* Logo padrão (Configurações → Geral → Logo); a folga evita cortar os cantos no círculo */}
                  <img src={SITE_LOGOS[logo].src} alt="Carcassonne Pub" className="h-full w-full object-contain p-2" />
                </div>
              </div>

              {/* Glow pulse */}
              <div
                className="absolute inset-0 rounded-full pointer-events-none"
                style={{
                  boxShadow: "0 0 32px rgba(230, 197, 107, 0.2)",
                }}
              />

              {/* Chapéu ou orelhas do tema ativo */}
              <ThemeLogoAccessory />
            </div>

            {/* Name */}
            <div className="text-center">
              <h1 className="font-cinzel text-2xl font-semibold text-gradient-gold tracking-widest uppercase">
                Carcassonne
              </h1>
              <p className="font-cinzel text-xs tracking-[0.4em] uppercase text-primary-gold/50 mt-0.5">
                Pub & Luderia
              </p>
            </div>

            {/* Tagline */}
            <p className="text-primary-white/40 text-xs text-center tracking-wide max-w-[220px] leading-relaxed">
              Coma, jogue, repita
            </p>

            {/* Aberto agora / Fechado (Configurações → Geral) */}
            <OpenNowBadge />

            {/* Divider */}
            <div className="flex items-center gap-3 w-48">
              <div className="flex-1 h-px bg-gradient-to-r from-transparent to-primary-gold/30" />
              <svg
                width="10"
                height="10"
                viewBox="0 0 10 10"
                className="text-primary-gold/50"
              >
                <polygon
                  points="5,0 6.5,3.5 10,3.5 7.5,5.5 8.5,9 5,7 1.5,9 2.5,5.5 0,3.5 3.5,3.5"
                  fill="currentColor"
                />
              </svg>
              <div className="flex-1 h-px bg-gradient-to-l from-transparent to-primary-gold/30" />
            </div>
          </div>

          {/* Links */}
          {/* <div className="flex flex-col gap-3 w-full">
            {mounted &&
              LINKS.map((link, i) => (
                <LinkCard key={link.id} link={link} index={i} />
              ))}
          </div> */}

          {/* Reserva feita neste aparelho, com a situação de agora (some se não tiver) */}
          <DeviceReservesPanel />

          <div className="flex flex-col items-center gap-3 w-full">
            {status === "pronto" ? (
              sortedLinks.map((link, i) => (
                <LinkCard key={link.id} link={link} index={i} />
              ))
            ) : status === "carregando" ? (
              <div role="status" aria-label="Carregando links">
                <Loader />
              </div>
            ) : (
              <div role="alert" className="flex flex-col items-center gap-3 text-center">
                <p className="text-primary-white/60 text-sm">Não foi possível carregar os links agora.</p>
                <button
                  type="button"
                  onClick={fetchLinks}
                  className="rounded-xl border border-primary-gold/40 px-5 py-2.5 text-sm text-primary-gold hover:bg-primary-gold/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-gold"
                >
                  Tentar de novo
                </button>
              </div>
            )}
          </div>

          {/* Footer */}
          <p
            className="text-primary-white/20 text-[10px] tracking-widest uppercase animate-fade-in"
            style={{ animationDelay: "600ms" }}
          >
            © Carcassonne Pub
          </p>
        </div>
      </main>
    </>
  );
}
