"use client";

import "./showcase.css";
import {
  PointerEvent as ReactPointerEvent,
  ReactNode,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import gsap from "gsap";
import { FiX } from "react-icons/fi";
import { LuMaximize2 } from "react-icons/lu";
import Button from "@/components/button";
import { useBackToClose } from "@/components/useBackToClose";
import { HERO_RADIUS, HERO_SHADE, afterNextPaint, prefersReducedMotion, whenDecoded } from "./motion";
import { EASE, createPhotoFlyer, imageAspect, radiusOf } from "./flyer";
import { useScrollLock } from "./scrollLock";
import ImageViewer from "./imageViewer";

const CARD_RADIUS = "6px";

/** Abaixo do breakpoint "sm" o detalhe vira gaveta. */
const isPhone = () => window.matchMedia("(max-width: 639.98px)").matches;

/** Retângulo do elemento, só se ele estiver visível na tela. */
function visibleRect(element: HTMLElement | null) {
  if (!element) return null;
  const rect = element.getBoundingClientRect();
  const onScreen = rect.width > 0 && rect.bottom > 0 && rect.top < window.innerHeight;
  return onScreen ? rect : null;
}

const ms = (seconds: number) => seconds * 1000;

/** Algo animando que pode ser levado ao fim ou interrompido. */
interface Running {
  finish: () => void;
  kill: () => void;
}

/** Animação do navegador já criada e pausada (mostra o primeiro quadro). */
function prepared(
  list: Animation[],
  element: Element,
  keyframes: Keyframe[],
  options: KeyframeAnimationOptions,
) {
  const animation = element.animate(keyframes, options);
  animation.pause();
  list.push(animation);
  return animation;
}

/** Junta animações do navegador num só "Running". */
function group(list: Animation[], onFinish?: () => void): Running {
  return {
    finish: () => {
      onFinish?.();
      list.forEach((animation) => animation.finish());
    },
    kill: () => list.forEach((animation) => animation.cancel()),
  };
}

interface DragState {
  pointerId: number;
  startY: number;
  lastY: number;
  lastTime: number;
  velocity: number;
  offset: number;
  active: boolean;
}

/**
 * Detalhe de um item de vitrine (prato do cardápio, jogo do acervo). A foto
 * sai do card e pousa no topo do painel (e volta ao fechar); o título, o
 * subtítulo, os selos e os botões entram em sequência depois que ela pousa.
 * No celular é uma gaveta que sobe de baixo e fecha arrastando a foto para
 * baixo; no computador, um cartão no centro. Tocar na foto abre ela inteira,
 * e o "voltar" do celular fecha o detalhe.
 */
export default function DetailSheet({
  image,
  placeholder,
  title,
  subtitle,
  badges,
  origin,
  onClosed,
  footer,
  children,
}: {
  /** Foto do item. Sem foto, usa `placeholder` (e não oferece ampliar). */
  image?: string;
  placeholder: string;
  title: string;
  /** Linha abaixo do título (o preço, por exemplo). */
  subtitle?: ReactNode;
  /** Selos no canto da foto — cada elemento entra na sua vez. */
  badges?: ReactNode;
  /** Foto do card tocado — de onde a foto sai voando. */
  origin: HTMLElement | null;
  /** Chamado quando a animação de fechar termina. */
  onClosed: () => void;
  /** Rodapé; recebe a função que fecha com animação. Padrão: "Voltar". */
  footer?: (close: () => void) => ReactNode;
  /** Conteúdo do detalhe (rola quando é comprido). */
  children?: ReactNode;
}) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const heroImageRef = useRef<HTMLImageElement>(null);
  const handleRef = useRef<HTMLSpanElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const expandButtonRef = useRef<HTMLButtonElement>(null);
  const badgesRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLParagraphElement>(null);
  const priceRef = useRef<HTMLDivElement>(null);
  const animations = useRef<Running[]>([]);
  const flyers = useRef<HTMLElement[]>([]);
  const closing = useRef(false);
  const drag = useRef<DragState | null>(null);
  // Depois de arrastar a foto, o "clique" que vem junto não abre o visualizador
  const suppressClick = useRef(false);
  const viewerOpenRef = useRef(false);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [heroFailed, setHeroFailed] = useState(false);
  // Foto quebrada vira a imagem padrão — e só se amplia uma foto de verdade
  const src = image && !heroFailed ? image : placeholder;
  const canExpand = !!image && !heroFailed;

  const track = (animation: gsap.core.Animation | Running) => {
    animations.current.push(
      "progress" in animation
        ? { finish: () => animation.progress(1), kill: () => animation.kill() }
        : animation,
    );
  };

  /** Leva ao fim o que estiver animando (ex: a abertura, antes de arrastar). */
  const finishAnimations = () => {
    while (animations.current.length) {
      const running = animations.current;
      animations.current = [];
      running.forEach((animation) => animation.finish());
    }
  };

  // ── Elementos por cima da foto ─────────────────────────────────────────────

  const heroParts = () => ({
    handle: handleRef.current,
    close: closeButtonRef.current,
    expand: expandButtonRef.current,
    badges: badgesRef.current ? (Array.from(badgesRef.current.children) as HTMLElement[]) : [],
    title: titleRef.current,
    price: priceRef.current,
  });

  const allHeroParts = () => {
    const { handle, close, expand, badges, title, price } = heroParts();
    return [handle, close, expand, title, price, ...badges].filter(
      (element): element is HTMLElement => !!element,
    );
  };

  /** Esconde título, preço, selos, botões e alça na posição de onde vão entrar. */
  const hideHeroParts = () => {
    const { handle, close, expand, badges, title, price } = heroParts();
    gsap.set(allHeroParts(), { opacity: 0 });
    if (handle) gsap.set(handle, { scaleX: 0.3 });
    if (close) gsap.set(close, { scale: 0.55, rotate: -90 });
    if (expand) gsap.set(expand, { scale: 0.6 });
    if (badges.length) gsap.set(badges, { x: -14 });
    if (title) gsap.set(title, { y: 16 });
    if (price) gsap.set(price, { y: 12 });
  };

  /** Entrada em sequência: o título sobe, o preço vem atrás, selos e botões chegam. */
  const revealHeroParts = () => {
    const { handle, close, expand, badges, title, price } = heroParts();
    const timeline = gsap.timeline({
      defaults: { ease: "power3.out" },
      // Termina limpo, sem estilos de animação sobrando
      onComplete: () => gsap.set(allHeroParts(), { clearProps: "all" }),
    });
    if (title) timeline.to(title, { opacity: 1, y: 0, duration: 0.55 }, 0);
    if (price) timeline.to(price, { opacity: 1, y: 0, duration: 0.5 }, 0.08);
    if (badges.length) timeline.to(badges, { opacity: 1, x: 0, duration: 0.45, stagger: 0.07 }, 0.05);
    if (close) {
      timeline.to(close, { opacity: 1, scale: 1, rotate: 0, duration: 0.55, ease: "back.out(1.7)" }, 0.1);
    }
    if (expand) timeline.to(expand, { opacity: 1, scale: 1, duration: 0.5, ease: "back.out(1.7)" }, 0.16);
    if (handle) timeline.to(handle, { opacity: 1, scaleX: 1, duration: 0.45 }, 0.12);
    return timeline;
  };

  // ── Foto inteira (visualizador) ────────────────────────────────────────────

  const openViewer = () => {
    if (!canExpand || closing.current || viewerOpenRef.current) return;
    // Se o detalhe ainda estava abrindo, termina antes
    finishAnimations();
    viewerOpenRef.current = true;
    setViewerOpen(true);
  };

  /** A foto saiu do detalhe: título, botões e selos somem por baixo dela. */
  const leaveHero = () => {
    const parts = allHeroParts();
    gsap.killTweensOf(parts);
    gsap.to(parts, { opacity: 0, duration: 0.15, ease: "power1.out" });
  };

  /** A foto voltou: os elementos entram de novo, na mesma sequência da abertura. */
  const returnHero = () => {
    const parts = allHeroParts();
    gsap.killTweensOf(parts);
    if (prefersReducedMotion()) {
      gsap.set(parts, { clearProps: "all" });
      return;
    }
    hideHeroParts();
    track(revealHeroParts());
  };

  const closeViewer = () => {
    viewerOpenRef.current = false;
    setViewerOpen(false);
  };

  // Enquanto o detalhe está aberto, os brilhos da página atrás param (showcase.css)
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.cmSheet = "1";
    return () => {
      delete root.dataset.cmSheet;
    };
  }, []);

  // ── Abertura ───────────────────────────────────────────────────────────────

  useLayoutEffect(() => {
    const overlay = overlayRef.current;
    const panel = panelRef.current;
    const heroImage = heroImageRef.current;
    if (!overlay || !panel || !heroImage) return;
    const still = prefersReducedMotion();
    const phone = isPhone();
    // Onde a foto vai pousar — medido antes de qualquer animação
    const target = heroImage.getBoundingClientRect();
    const from = still ? null : visibleRect(origin);
    let cancelled = false;

    // Mesma duração e curva para a gaveta e a foto: chegam juntas
    const duration = phone ? 0.55 : 0.5;

    // Tudo com animações do navegador (só transform, opacidade e recorte): a
    // placa de vídeo cuida delas mesmo com o celular ocupado montando o
    // detalhe. Ficam pausadas no primeiro quadro até as fotos estarem prontas
    const intro: Animation[] = [];
    prepared(intro, overlay, [{ opacity: 0 }, { opacity: 1 }], {
      duration: ms(still ? 0.2 : 0.35),
      easing: EASE.quadOut,
    });
    if (still) {
      prepared(intro, panel, [{ opacity: 0 }, { opacity: 1 }], { duration: ms(0.2) });
    } else if (phone) {
      prepared(
        intro,
        panel,
        [{ transform: `translateY(${panel.offsetHeight + 40}px)` }, { transform: "translateY(0px)" }],
        { duration: ms(duration), easing: EASE.quintOut },
      );
    } else {
      prepared(
        intro,
        panel,
        [
          { opacity: 0, transform: "translateY(24px) scale(0.96)" },
          { opacity: 1, transform: "translateY(0px) scale(1)" },
        ],
        { duration: ms(0.45), easing: EASE.quartOut },
      );
    }

    // Quando título, preço, selos e botões começam a entrar
    let revealAt: number | null = null;
    let flyer: ReturnType<typeof createPhotoFlyer> | null = null;

    if (from && origin) {
      // A foto sai do card e pousa no topo do painel. A cópia nasce escondida
      // e só toma o lugar do card quando estiver pronta para pintar.
      flyer = createPhotoFlyer({
        src,
        card: from,
        hero: target,
        aspect: imageAspect(origin.querySelector("img"), heroImage),
        radii: { card: radiusOf(origin, CARD_RADIUS), hero: HERO_RADIUS },
        startAt: "card",
      });
      flyer.root.style.visibility = "hidden";
      flyers.current.push(flyer.root);
      hideHeroParts();
      const flight = { duration: ms(duration), easing: EASE.quintOut };
      intro.push(...flyer.fly("toHero", flight));
      prepared(intro, flyer.shade, [{ opacity: 0 }, { opacity: 1 }], {
        duration: ms(duration * 0.75),
        easing: EASE.quadOut,
        fill: "forwards",
      });
      prepared(intro, flyer.shadow, [{ opacity: 1 }, { opacity: 0 }], { ...flight, fill: "forwards" });
      // Já quase pousada, a foto do painel aparece por baixo da cópia (já
      // pintada quando a cópia some, sem quadro vazio). A cópia some logo
      // depois, quando os elementos começam a entrar
      prepared(
        intro,
        heroImage,
        [{ opacity: 0 }, { opacity: 0, offset: 0.7 }, { opacity: 1, offset: 0.7 }, { opacity: 1 }],
        { duration: ms(duration) },
      );
      const copy = flyer.root;
      prepared(
        intro,
        copy,
        [{ opacity: 1 }, { opacity: 1, offset: 0.84 }, { opacity: 0, offset: 0.92 }, { opacity: 0 }],
        { duration: ms(duration), fill: "forwards" },
      ).finished.then(
        () => copy.remove(),
        () => undefined,
      );
      revealAt = duration * 0.82;
    } else if (!still) {
      // Sem voo (card fora da tela): os elementos entram junto com o painel
      hideHeroParts();
      revealAt = phone ? 0.22 : 0.12;
    }

    let started = false;
    const start = () => {
      if (started) return;
      started = true;
      if (flyer && origin) {
        flyer.root.style.visibility = "";
        origin.style.visibility = "hidden";
      }
      intro.forEach((animation) => animation.play());
      if (revealAt !== null) track(gsap.delayedCall(revealAt, () => track(revealHeroParts())));
    };
    // Levar ao fim (arrastar, abrir a foto) antes de começar também conta
    track(group(intro, start));

    whenDecoded([heroImage, flyer?.image]).then(() => {
      // Fechou, ou já foi levado ao fim antes disso
      if (cancelled || started) return;
      start();
    });

    return () => {
      cancelled = true;
      animations.current.forEach((animation) => animation.kill());
      animations.current = [];
      flyers.current.forEach((flyer) => flyer.remove());
      flyers.current = [];
      gsap.set([overlay, panel, ...allHeroParts()], { clearProps: "all" });
      heroImage.style.opacity = "";
      if (origin) origin.style.visibility = "";
    };
  }, []);

  // ── Fechar ─────────────────────────────────────────────────────────────────

  /**
   * Os elementos saem primeiro e a foto decola de volta para o card. Vindo
   * de um arrasto (`immediate`), a gaveta continua descendo sem pausa.
   */
  const close = useCallback(
    (immediate = false) => {
      if (closing.current) return;
      closing.current = true;
      const overlay = overlayRef.current;
      const panel = panelRef.current;
      const heroImage = heroImageRef.current;
      if (!overlay || !panel || !heroImage) {
        onClosed();
        return;
      }
      finishAnimations();
      const still = prefersReducedMotion();
      const phone = isPhone();
      const to = still ? null : visibleRect(origin);
      const parts = allHeroParts();
      // Tempo para título, X e selos saírem antes de a foto decolar
      const lift = to && !immediate ? 0.16 : 0;

      // Título, preço, selos e botões saem primeiro (elementos pequenos)
      const partsOut = gsap.timeline({ paused: true });
      if (to && immediate) {
        // Arrasto: a cópia da foto cobre tudo na hora
        partsOut.set(parts, { opacity: 0 }, 0);
      } else if (to) {
        const { handle, close: closeButton, expand, badges, title, price } = heroParts();
        const fade = { opacity: 0, duration: 0.14, ease: "power2.in" };
        if (title) partsOut.to(title, { ...fade, y: 10 }, 0);
        if (price) partsOut.to(price, { ...fade, y: 8 }, 0.02);
        if (badges.length) partsOut.to(badges, { ...fade, x: -10, stagger: 0.02 }, 0);
        const controls = [closeButton, expand, handle].filter(
          (element): element is HTMLElement => !!element,
        );
        if (controls.length) partsOut.to(controls, { ...fade, scale: 0.7 }, 0);
      }

      // Véu, gaveta e foto: animações do navegador, como na abertura
      const outro: Animation[] = [];
      const keep: KeyframeAnimationOptions = { fill: "both" };
      prepared(outro, overlay, [{ opacity: getComputedStyle(overlay).opacity }, { opacity: 0 }], {
        ...keep,
        duration: ms(still ? 0.15 : 0.38),
        easing: EASE.quadIn,
      });
      if (still) {
        prepared(outro, panel, [{ opacity: 1 }, { opacity: 0 }], { ...keep, duration: ms(0.15) });
      } else if (phone) {
        // Vem de onde a gaveta está (pode estar no meio de um arrasto)
        const y = Number(gsap.getProperty(panel, "y")) || 0;
        prepared(
          outro,
          panel,
          [{ transform: `translateY(${y}px)` }, { transform: `translateY(${panel.offsetHeight + 40}px)` }],
          { ...keep, duration: ms(0.42), easing: EASE.quartIn, delay: ms(lift) },
        );
      } else {
        prepared(
          outro,
          panel,
          [
            { opacity: 1, transform: "translateY(0px) scale(1)" },
            { opacity: 0, transform: "translateY(16px) scale(0.97)" },
          ],
          { ...keep, duration: ms(0.3), easing: EASE.cubicIn, delay: ms(lift) },
        );
      }

      let flyer: ReturnType<typeof createPhotoFlyer> | null = null;
      if (to) {
        // A foto decola do painel e volta para o card de onde saiu. A cópia
        // nasce no lugar da foto, aparece no instante da decolagem e a foto
        // do painel some logo depois (já coberta)
        flyer = createPhotoFlyer({
          src,
          card: to,
          hero: heroImage.getBoundingClientRect(),
          aspect: imageAspect(heroImage, origin?.querySelector("img")),
          radii: { card: radiusOf(origin, CARD_RADIUS), hero: HERO_RADIUS },
          startAt: "hero",
        });
        flyer.root.style.visibility = "hidden";
        flyers.current.push(flyer.root);
        const travel = 0.5;
        const total = lift + travel;
        const takeOff = lift / total;
        const hide = Math.min(1, (lift + 0.03) / total);
        if (lift > 0) {
          prepared(
            outro,
            flyer.root,
            [{ opacity: 0 }, { opacity: 0, offset: takeOff }, { opacity: 1, offset: takeOff }, { opacity: 1 }],
            { ...keep, duration: ms(total) },
          );
        }
        prepared(
          outro,
          heroImage,
          [{ opacity: 1 }, { opacity: 1, offset: hide }, { opacity: 0, offset: hide }, { opacity: 0 }],
          { ...keep, duration: ms(total) },
        );
        outro.push(...flyer.fly("toCard", { duration: ms(travel), easing: EASE.quartInOut, delay: ms(lift) }));
        prepared(outro, flyer.shade, [{ opacity: 1 }, { opacity: 0 }], {
          ...keep,
          duration: ms(0.4),
          easing: EASE.quadIn,
          delay: ms(lift),
        });
      } else if (origin) {
        origin.style.visibility = "";
      }

      const start = () => {
        if (flyer) flyer.root.style.visibility = "";
        partsOut.play();
        outro.forEach((animation) => animation.play());
        Promise.all(outro.map((animation) => animation.finished)).then(
          () => {
            // O card aparece por baixo da cópia; ela só sai (com o detalhe)
            // depois que o card foi pintado
            if (origin) origin.style.visibility = "";
            afterNextPaint(onClosed);
          },
          () => undefined,
        );
      };
      track(partsOut);
      track(group(outro));
      // Com cópia voando, o fechamento só começa com ela pronta para pintar
      if (flyer) whenDecoded([flyer.image]).then(start);
      else start();
    },
    [onClosed, origin, src],
  );

  // "Voltar" do celular (ou Esc) fecha o detalhe — com a foto aberta, fecha
  // antes só a foto, que é a camada de cima
  useBackToClose(true, () => close());
  // A página atrás não rola enquanto o detalhe está aberto
  useScrollLock(true);

  // ── Arrastar para fechar (celular) ─────────────────────────────────────────

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!isPhone() || closing.current || event.button !== 0) return;
    // O X continua sendo um clique normal
    if ((event.target as HTMLElement).closest("button")) return;
    drag.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      lastY: event.clientY,
      lastTime: event.timeStamp,
      velocity: 0,
      offset: 0,
      active: false,
    };
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    const panel = panelRef.current;
    const overlay = overlayRef.current;
    if (!state || state.pointerId !== event.pointerId || !panel || !overlay) return;
    const distance = event.clientY - state.startY;
    if (!state.active) {
      if (Math.abs(distance) < 6) return;
      // Começou a arrastar: termina a abertura e passa a seguir o dedo
      state.active = true;
      finishAnimations();
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    state.velocity = (event.clientY - state.lastY) / Math.max(1, event.timeStamp - state.lastTime);
    state.lastY = event.clientY;
    state.lastTime = event.timeStamp;
    // Para baixo acompanha o dedo; para cima, só um pouco (resistência)
    state.offset = distance > 0 ? distance : distance / 4;
    gsap.set(panel, { y: state.offset });
    gsap.set(overlay, {
      opacity: 1 - Math.max(0, state.offset) / (panel.offsetHeight * 1.2),
    });
  };

  const onPointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    drag.current = null;
    if (!state.active) return;
    // O navegador ainda manda um "clique" depois do arrasto: ignora esse
    suppressClick.current = true;
    window.setTimeout(() => {
      suppressClick.current = false;
    }, 400);
    if (state.offset > 110 || state.velocity > 0.5) {
      close(true);
    } else {
      // Não arrastou o suficiente: volta para o lugar
      track(gsap.to(panelRef.current, { y: 0, duration: 0.45, ease: "back.out(1.6)" }));
      track(gsap.to(overlayRef.current, { opacity: 1, duration: 0.3 }));
    }
  };

  return (
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
      // Desfoque só no computador: no celular, desfocar a página animada por
      // trás enquanto o véu aparece fazia a abertura piscar
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/70 sm:bg-black/60 sm:backdrop-blur-[3px]"
    >
      <div
        ref={panelRef}
        className="cm-sheet-panel relative w-full flex flex-col overflow-hidden bg-primary-black rounded-t-2xl border-t border-primary-gold/20 shadow-[0_-12px_40px_rgba(0,0,0,0.5)] sm:w-[420px] sm:rounded-2xl sm:border sm:bg-secondary-black/95 sm:shadow-[0_24px_70px_rgba(0,0,0,0.6)]"
      >
        {/* Foto: tocar abre ela inteira; no celular, arrastar para baixo fecha */}
        <div
          className={`cm-sheet-drag relative w-full h-[240px] shrink-0 bg-[#191714] ${
            canExpand ? "cursor-zoom-in" : ""
          }`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
          onClick={(event) => {
            if (suppressClick.current) {
              suppressClick.current = false;
              return;
            }
            // X e botão de expandir cuidam do próprio clique
            if ((event.target as HTMLElement).closest("button")) return;
            openViewer();
          }}
        >
          <img
            ref={heroImageRef}
            className="w-full h-full object-cover"
            src={src}
            alt={title}
            draggable={false}
            onError={() => {
              if (image && !heroFailed) setHeroFailed(true);
            }}
          />
          {/* Degradê fixo: fica sempre visível, igual ao da foto que voa */}
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none"
            style={{ background: HERO_SHADE }}
          />

          <div
            aria-hidden="true"
            className="absolute top-2 inset-x-0 flex justify-center pointer-events-none sm:hidden"
          >
            <span ref={handleRef} className="w-10 h-1 rounded-full bg-white/45" />
          </div>

          <button
            ref={closeButtonRef}
            type="button"
            onClick={() => close()}
            aria-label="Fechar"
            className="absolute top-4 right-4 p-2 bg-primary-black/75 sm:bg-primary-black/60 sm:backdrop-blur-sm rounded-full border border-primary-gold/20 text-primary-gold/80 hover:text-primary-gold hover:border-primary-gold/50 transition-colors cursor-pointer"
          >
            <FiX size={18} />
          </button>

          <div ref={badgesRef} className="absolute top-4 left-4 flex flex-col items-start gap-2">
            {badges}
          </div>

          <div
            className={`absolute bottom-0 left-0 right-0 px-5 pb-4 ${canExpand ? "pr-16" : ""}`}
          >
            <p ref={titleRef} className="text-2xl font-bold text-primary drop-shadow-lg leading-tight">
              {title}
            </p>
            {subtitle && (
              <div ref={priceRef} className="text-primary-gold font-semibold text-base">
                {subtitle}
              </div>
            )}
          </div>

          {/* Ver a foto inteira (também abre tocando na própria foto) */}
          {canExpand && (
            <button
              ref={expandButtonRef}
              type="button"
              onClick={openViewer}
              aria-label="Ver a foto inteira"
              title="Ver a foto inteira"
              className="absolute bottom-4 right-4 p-2 bg-primary-black/75 sm:bg-primary-black/60 sm:backdrop-blur-sm rounded-full border border-primary-gold/20 text-primary-gold/80 hover:text-primary-gold hover:border-primary-gold/50 transition-colors cursor-pointer"
            >
              <LuMaximize2 size={16} />
            </button>
          )}
        </div>

        {viewerOpen && (
          <ImageViewer
            src={src}
            alt={title}
            hero={heroImageRef}
            onLeaveHero={leaveHero}
            onReturnHero={returnHero}
            onClosed={closeViewer}
          />
        )}

        {/* Conteúdo (rola quando é comprido) */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 py-4 flex flex-col gap-4">
          {children}
        </div>

        <div className="shrink-0 px-5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-primary-gold/10">
          {footer ? footer(() => close()) : <Button onClick={() => close()}>Voltar</Button>}
        </div>
      </div>
    </div>
  );
}
