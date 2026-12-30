"use client";

import { useRouter } from "next/navigation";
import React, { useState, useEffect, useRef } from "react";
import { FaArrowUp, FaInfoCircle, FaMusic, FaSearch, FaStar } from "react-icons/fa";
import Tooltip from "./Tooltip";
import GeneralConfigsRepository from "@/services/repositories/GeneralConfigsRepository ";
import EventRepository from "@/services/repositories/EventRepository";
import { EventItemType } from "@/types";
import { getLucideIcon } from "@/utils/utilFunctions";
import { LuTrophy } from "react-icons/lu";
import FabGroup, { type FabItem } from "./fabGroup";
import { afterLayersClose } from "./useBackToClose";
import { fabLayout, fabOpenOrder, normalizeFabMode, normalizeFabOutside, type FabKey, type FabMode } from "@/utils/floatingButtons";

function FloatingButton({
  onClick,
  tooltip,
  children,
  isHidden,
  accent,
  pulse,
  large,
}: {
  /** Do tamanho da barra do pedido (aluguel), para os dois ficarem alinhados. */
  large?: boolean;
  onClick: () => void;
  tooltip: string;
  children: React.ReactNode;
  isHidden?: boolean;
  /** Ação principal da página (ex: busca do cardápio), em dourado. */
  accent?: boolean;
  /** Anel dourado pulsando para chamar atenção (dica da primeira visita). */
  pulse?: boolean;
}) {
  return (
    <Tooltip direction="left" content={tooltip} disabled={isHidden}>
      <button
        onClick={onClick}
        aria-label={tooltip}
        className={`flex items-center justify-center ${large ? "w-14 h-14 rounded-2xl" : "w-12 h-12 rounded-xl"} bg-dark-black/85 backdrop-blur-[4px] border cursor-pointer transition-all duration-200 hover:border-primary-gold/50 hover:text-primary-gold active:scale-95 ${
          accent
            ? "border-primary-gold/45 text-primary-gold shadow-[0_0_14px_rgba(230,197,107,0.18)]"
            : "border-primary-gold/20 text-primary"
        } ${isHidden ? "opacity-0 pointer-events-none" : "opacity-100"} ${
          pulse ? "fab-pulse" : ""
        }`}
      >
        {children}
      </button>
    </Tooltip>
  );
}

// Guarda que a dica da busca já foi mostrada neste aparelho
const SEARCH_HINT_KEY = "carcassonne-menu-search-hint";

export default function ScrollUp({
  onSearch,
  searchHintReady = true,
  onlyScrollTop = false,
  large = false,
  onReady,
}: {
  /**
   * Chamado quando os botões já sabem como aparecer (separados ou agrupados,
   * eventos, música). Até lá nada aparece: a página mostra o carregamento.
   */
  onReady?: () => void;
  /** Botão maior, da altura da barra do pedido (aluguel). */
  large?: boolean;
  onSearch?: () => void;
  /** Só o "voltar ao topo" (ex.: aluguel, que não precisa de avaliação, regulamento, música nem eventos). */
  onlyScrollTop?: boolean;
  /** A dica da busca espera a página ficar livre (carregada, sem popup aberto). */
  searchHintReady?: boolean;
}) {
  const [isVisible, setIsVisible] = useState(false);
  const [isMusicRecommendationEnable, setIsMusicRecommendationEnable] = useState(false);
  const [activeEvents, setActiveEvents] = useState<(EventItemType & { id: string })[]>([]);
  const [searchHint, setSearchHint] = useState<"off" | "on" | "leaving">("off");
  // Separados (padrão) ou agrupados num botão (Configurações → Geral → Botões flutuantes)
  const [mode, setMode] = useState<FabMode>("separados");
  // Agrupados: quais ficam fora do botão de opções
  const [outside, setOutside] = useState<FabKey[]>(() => normalizeFabOutside(undefined));
  const [groupOpen, setGroupOpen] = useState(false);
  // Configurações e eventos carregados (só o "voltar ao topo" não depende deles)
  const [ready, setReady] = useState(onlyScrollTop);
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;
  const hasSearch = !!onSearch;

  const router = useRouter();

  // Primeira visita ao cardápio: a lupa pulsa e um balão mostra onde buscar
  useEffect(() => {
    if (!hasSearch || !searchHintReady || !ready) return;
    try {
      if (localStorage.getItem(SEARCH_HINT_KEY)) return;
    } catch {
      // Sem acesso ao armazenamento: melhor não mostrar a cada visita
      return;
    }
    const timers = [
      window.setTimeout(() => {
        setSearchHint("on");
        try {
          localStorage.setItem(SEARCH_HINT_KEY, "1");
        } catch {
          // segue sem guardar
        }
      }, 1200),
      window.setTimeout(() => setSearchHint("leaving"), 6000),
      window.setTimeout(() => setSearchHint("off"), 6400),
    ];
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      setSearchHint("off");
    };
  }, [hasSearch, searchHintReady, ready]);

  useEffect(() => {
    function handleScroll() {
      setIsVisible(window.scrollY > 100);
    }
    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  useEffect(() => {
    // Sem resposta do banco em 4 s, segue com o padrão (a página não fica presa)
    const giveUp = window.setTimeout(() => setReady(true), 4000);
    async function fetchData() {
      try {
        const [configs, events] = await Promise.all([
          GeneralConfigsRepository.get(),
          EventRepository.getAll(),
        ]);
        if (configs) {
          setIsMusicRecommendationEnable(configs.isMusicRecommendationEnable);
          setMode(normalizeFabMode(configs.floatingButtons));
          setOutside(normalizeFabOutside(configs.floatingButtonsOutside));
        }
        setActiveEvents(events.filter((e) => e.isActive));
      } catch (error) {
        console.error("Não foi possível carregar as configurações gerais.", error);
      } finally {
        window.clearTimeout(giveUp);
        setReady(true);
      }
    }
    fetchData();
    return () => window.clearTimeout(giveUp);
  }, []);

  useEffect(() => {
    if (ready) onReadyRef.current?.();
  }, [ready]);

  // Marca o <html>: separados, o conteúdo do celular deixa a faixa da direita livre (.fab-safe)
  useEffect(() => {
    if (onlyScrollTop || !ready) return;
    const root = document.documentElement;
    root.dataset.fab = mode;
    return () => {
      delete root.dataset.fab;
    };
  }, [mode, onlyScrollTop, ready]);

  // Depois de o leque sair do histórico (senão a volta cancela a navegação)
  const goTo = (href: string) => afterLayersClose(() => router.push(href));
  const goTop = () => window.scrollTo({ top: 0, behavior: "smooth" });
  const search = () => {
    setSearchHint("off");
    onSearch?.();
  };

  // Cada botão da página (eventos: um por evento ativo)
  const buttons: Record<FabKey, FabItem[]> = {
    top: [{ key: "top", label: "Voltar ao topo", icon: <FaArrowUp size={16} />, onClick: goTop }],
    search: onSearch ? [{ key: "search", label: "Procurar no cardápio", icon: <FaSearch size={16} />, onClick: search }] : [],
    music: isMusicRecommendationEnable
      ? [{ key: "music", label: "Recomende uma música", icon: <FaMusic size={16} />, onClick: () => goTo("/clientMusicRecommendation") }]
      : [],
    events: activeEvents.map((event) => {
      const Icon = getLucideIcon(event.icon);
      return {
        key: `event-${event.id}`,
        label: event.name,
        icon: Icon ? <Icon size={16} /> : <LuTrophy size={16} />,
        onClick: () => goTo(`/clientEventos/${event.id}`),
      };
    }),
    review: [
      {
        key: "review",
        label: "Avalie-nos no Google",
        icon: <FaStar size={16} />,
        onClick: () => window.open("https://search.google.com/local/writereview?placeid=ChIJ534KOao7WpMRZ6NS_UuEtY4", "_blank"),
      },
    ],
    info: [{ key: "info", label: "Contato e regulamentos", icon: <FaInfoCircle size={16} />, onClick: () => goTo("/rulesAndRegulations") }],
  };
  const available = (Object.keys(buttons) as FabKey[]).filter((key) => buttons[key].length > 0);
  // Agrupados: o que fica acima do botão de opções, dentro dele e abaixo (a busca)
  const layout = mode === "agrupados" && !onlyScrollTop ? fabLayout(available, outside) : null;
  const grouped = !!layout && layout.inside.length > 0;
  const showSearch = !!onSearch && (!grouped || layout.below.includes("search"));

  // Antes de saber o jeito certo, nada: aparecer separados e depois agrupar fica feio
  if (!ready) return null;

  return (
    // floating-bottom (globals.css): canto de baixo, com ou sem tema
    <div className={`flex flex-col items-center gap-3 fixed right-3 floating-bottom ${groupOpen ? "z-[56]" : "z-10"}`}>
      {grouped ? (
        <>
          {/* Os de fora somem com o leque aberto: os botões sobem por cima desse lugar */}
          {layout.above
            .flatMap((key) => buttons[key])
            .map((item) => (
              <FloatingButton
                key={item.key}
                onClick={item.onClick}
                tooltip={item.label}
                isHidden={(item.key === "top" && !isVisible) || groupOpen}
              >
                {item.icon}
              </FloatingButton>
            ))}
          <FabGroup
            // Aberto, o leque mostra todos (os de fora somem do lugar enquanto isso)
            items={fabOpenOrder(available)
              .flatMap((key) => buttons[key])
              .filter((item) => item.key !== "top" || isVisible)}
            onOpenChange={setGroupOpen}
          />
        </>
      ) : (
        <>
          <FloatingButton
            onClick={goTop}
            tooltip="Voltar ao topo"
            isHidden={!isVisible}
            large={large}
          >
            <FaArrowUp size={large ? 18 : 16} />
          </FloatingButton>

          {!onlyScrollTop &&
            [...buttons.music, ...buttons.events, ...buttons.review, ...buttons.info].map((item) => (
              <FloatingButton key={item.key} onClick={item.onClick} tooltip={item.label}>
                {item.icon}
              </FloatingButton>
            ))}
        </>
      )}

      {/* Busca (só no cardápio): por último, mais perto do polegar */}
      {showSearch && (
        <div className="relative">
          {searchHint !== "off" && !groupOpen && (
            <span
              aria-hidden="true"
              className={`fab-hint ${searchHint === "leaving" ? "fab-hint-leaving" : ""}`}
            >
              Busque no cardápio
            </span>
          )}
          <FloatingButton
            onClick={search}
            tooltip="Procurar no cardápio"
            isHidden={grouped && groupOpen}
            accent
            pulse={searchHint === "on"}
          >
            <FaSearch size={16} />
          </FloatingButton>
        </div>
      )}
    </div>
  );
}
