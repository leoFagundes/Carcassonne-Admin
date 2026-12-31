"use client";

import { FloatingArrow, FloatingPortal, arrow, autoUpdate, flip, hide, offset, shift, useFloating, useTransitionStyles } from "@floating-ui/react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { TIP_ARROW, TIP_BOX, TIP_NUDGE, TOOLTIP_HOST, useReducedMotion } from "./Tooltip";
import { repeatsVisible, splitTip } from "@/utils/tipText";

/*
 * Balão único para as dicas escritas em `title`.
 *
 * Fica uma vez só no layout e vale para o site inteiro: no lugar do cartão do
 * navegador, o texto do title aparece no visual do site. Nenhum elemento ganha
 * caixa em volta (o layout não muda) e um title novo já funciona sozinho.
 *
 * - O atalho entre parênteses no texto, "(Alt+P)", vira tecla.
 * - Dica que só repete o que já está escrito não abre (sobra a tecla, se
 *   houver); se o texto estiver cortado na tela, abre com ele inteiro.
 * - Mouse: pequena espera, e na hora ao passar para o vizinho. Some ao clicar,
 *   digitar ou rolar. Teclado: só ao chegar com Tab.
 * - Toque: segurar abre, sem acionar o botão. Onde segurar já faz outra coisa
 *   (arrastar, abrir detalhes, menu de link, campo de texto), não abre.
 *
 * Enquanto o item está em uso, o title fica vazio ("") para o navegador não
 * mostrar o cartão dele; volta ao sair. Vazio, e não removido, porque assim dá
 * para notar quando o React troca ou tira o texto.
 */

const OPEN_MS = 380;
const CLOSE_MS = 80;
const WARM_MS = 350;
const HOLD_MS = 450;
const TOUCH_HIDE_MS = 2200;
/** Segurar o dedo aqui já tem outra função. */
const NO_TOUCH = "[data-drag-src], [data-hold], [draggable='true'], a[href], input, textarea, select, [contenteditable='true']";
const NAMED_BY_TEXT = "img[alt]:not([alt='']), svg[aria-label], [aria-label]";

type Tip = { el: HTMLElement; text: string; keys: string[] };

/** Texto cortado na tela (reticências ou limite de linhas), no item ou dentro dele. */
function isCut(el: HTMLElement): boolean {
  for (const node of [el, ...el.querySelectorAll<HTMLElement>("*")]) {
    if (!(node instanceof HTMLElement) || !node.textContent) continue;
    const wide = node.scrollWidth > node.clientWidth + 1;
    const tall = node.scrollHeight > node.clientHeight + 1;
    if (!wide && !tall) continue;
    const css = getComputedStyle(node);
    if (wide && css.overflowX !== "visible") return true;
    if (tall && css.webkitLineClamp && css.webkitLineClamp !== "none") return true;
  }
  return false;
}

function tipFor(el: HTMLElement, raw: string, touch: boolean): Tip | null {
  const { text, keys: found } = splitTip(raw);
  // No toque não há teclado: a tecla só ocuparia espaço
  const keys = touch ? [] : found;
  const shown = text && repeatsVisible(text, el.innerText ?? "") && !isCut(el) ? "" : text;
  return shown || keys.length ? { el, text: shown, keys } : null;
}

export default function TitleTips() {
  const id = useId();
  const [tip, setTip] = useState<Tip | null>(null);
  const [open, setOpen] = useState(false);
  const arrowRef = useRef<SVGSVGElement>(null);
  const closeRef = useRef<() => void>(() => {});
  const reduced = useReducedMotion();

  const { refs, floatingStyles, context, middlewareData } = useFloating({
    open,
    placement: "top",
    elements: { reference: tip?.el ?? null },
    whileElementsMounted: (reference, floating, update) =>
      autoUpdate(reference, floating, () => {
        // O item saiu da tela com o balão aberto
        if (reference instanceof Element && !reference.isConnected) closeRef.current();
        else update();
      }),
    middleware: [offset(8), flip({ padding: 8, crossAxis: false, fallbackAxisSideDirection: "start" }), shift({ padding: 8 }), arrow({ element: arrowRef, padding: 8 }), hide({ strategy: "referenceHidden" })],
  });
  const { isMounted, styles } = useTransitionStyles(context, {
    duration: reduced ? 0 : { open: 140, close: 90 },
    initial: ({ side }) => ({ opacity: 0, transform: `${TIP_NUDGE[side]} scale(0.97)` }),
    open: { opacity: 1, transform: "none" },
  });

  useEffect(() => {
    /** Item em uso, com o title guardado enquanto o do navegador está vazio. */
    let held: { el: HTMLElement; raw: string; label: string | null; watch: MutationObserver } | null = null;
    let isOpen = false;
    let touch = false;
    let warmUntil = 0;
    let timer: number | undefined;
    let press: { el: HTMLElement; x: number; y: number; timer: number; long: boolean } | null = null;
    let swallowUntil = 0;
    let tabbed = false;

    const show = () => {
      window.clearTimeout(timer);
      const next = held && held.el.isConnected ? tipFor(held.el, held.raw, touch) : null;
      if (!next) return hideTip();
      isOpen = true;
      setTip(next);
      setOpen(true);
    };
    const hideTip = () => {
      window.clearTimeout(timer);
      if (isOpen) warmUntil = Date.now() + WARM_MS;
      isOpen = false;
      setOpen(false);
    };

    const release = () => {
      if (!held) return;
      const { el, raw, label, watch } = held;
      held = null;
      watch.disconnect();
      if (el.getAttribute("title") === "") el.setAttribute("title", raw);
      if (label !== null && el.getAttribute("aria-label") === label) el.removeAttribute("aria-label");
    };
    const hold = (el: HTMLElement) => {
      if (held?.el === el) return;
      release();
      const raw = el.getAttribute("title") ?? "";
      if (!raw) return;
      // Botão só com ícone tira o nome do title: sem ele, o leitor de tela ficaria sem nome
      const nameless = !el.hasAttribute("aria-label") && !el.hasAttribute("aria-labelledby") && !el.textContent?.trim() && !el.querySelector(NAMED_BY_TEXT);
      if (nameless) el.setAttribute("aria-label", raw);
      const watch = new MutationObserver(() => {
        if (held?.el !== el) return;
        const now = el.getAttribute("title");
        if (now === "") return;
        if (now === null) {
          // O texto deixou de existir
          hideTip();
          release();
          return;
        }
        if (held.label !== null && el.getAttribute("aria-label") === held.label) {
          el.setAttribute("aria-label", now);
          held.label = now;
        }
        held.raw = now;
        el.setAttribute("title", "");
        if (isOpen) show();
      });
      held = { el, raw, label: nameless ? raw : null, watch };
      el.setAttribute("title", "");
      watch.observe(el, { attributes: true, attributeFilter: ["title"] });
    };
    const leave = () => {
      window.clearTimeout(timer);
      release();
      if (isOpen) timer = window.setTimeout(hideTip, CLOSE_MS);
    };
    closeRef.current = () => {
      hideTip();
      release();
    };

    /** O item com dica debaixo do ponteiro; o que já tem o balão próprio (Tooltip) fica com ele. */
    const titled = (target: EventTarget | null): HTMLElement | null => {
      const el = target instanceof Element ? target.closest<HTMLElement>("[title]") : null;
      return el instanceof HTMLElement && el.tagName !== "IFRAME" ? el : null;
    };
    const ownBalloon = (el: HTMLElement) => !!el.closest(`[${TOOLTIP_HOST}]`);

    const onOver = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.buttons) return;
      const el = titled(e.target);
      if (el && el === held?.el) return;
      leave();
      if (!el) return;
      hold(el);
      if (!held || ownBalloon(el)) return;
      touch = false;
      window.clearTimeout(timer);
      if (isOpen || Date.now() < warmUntil) show();
      else timer = window.setTimeout(show, OPEN_MS);
    };
    const onOut = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && !e.relatedTarget) leave();
    };

    const onDown = (e: PointerEvent) => {
      // Clicou: a dica já cumpriu o papel. O title segue guardado até o mouse sair
      hideTip();
      if (e.pointerType === "mouse") return;
      release();
      endPress();
      const el = titled(e.target);
      if (!el || !e.isPrimary || ownBalloon(el) || (e.target as Element).closest(NO_TOUCH)) return;
      press = {
        el,
        x: e.clientX,
        y: e.clientY,
        long: false,
        timer: window.setTimeout(() => {
          if (!press || !el.isConnected) return;
          hold(el);
          touch = true;
          show();
          press.long = isOpen;
        }, HOLD_MS),
      };
    };
    const endPress = () => {
      if (!press) return;
      window.clearTimeout(press.timer);
      if (press.long) {
        swallowUntil = Date.now() + 400;
        timer = window.setTimeout(() => closeRef.current(), TOUCH_HIDE_MS);
      }
      press = null;
    };
    const onMove = (e: PointerEvent) => {
      if (press && !press.long && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) endPress();
    };
    // Soltar depois de ler a dica não aciona o botão nem abre o menu do navegador
    const onClick = (e: MouseEvent) => {
      if (Date.now() >= swallowUntil) return;
      swallowUntil = 0;
      e.preventDefault();
      e.stopPropagation();
    };
    const onMenu = (e: MouseEvent) => {
      if (press) e.preventDefault();
    };

    const onKey = (e: KeyboardEvent) => {
      tabbed = e.key === "Tab";
      if (["Shift", "Control", "Alt", "Meta"].includes(e.key)) return;
      hideTip();
    };
    const onFocus = (e: FocusEvent) => {
      if (!tabbed) return;
      tabbed = false;
      const el = e.target instanceof HTMLElement && e.target.hasAttribute("title") ? e.target : null;
      leave();
      if (!el) return;
      hold(el);
      if (!held || ownBalloon(el)) return;
      touch = false;
      window.clearTimeout(timer);
      timer = window.setTimeout(show, OPEN_MS);
    };
    const onBlur = (e: FocusEvent) => {
      if (held?.el === e.target && !(e.target as Element).matches(":hover")) leave();
    };
    const onScroll = (e: Event) => {
      if (isOpen && held && e.target instanceof Node && e.target.contains(held.el)) hideTip();
    };
    const onAway = () => closeRef.current();

    const on = { capture: true } as const;
    document.addEventListener("pointerover", onOver, on);
    document.addEventListener("pointerout", onOut, on);
    document.addEventListener("pointerdown", onDown, on);
    document.addEventListener("pointermove", onMove, { capture: true, passive: true });
    document.addEventListener("pointerup", endPress, on);
    document.addEventListener("pointercancel", endPress, on);
    document.addEventListener("click", onClick, on);
    document.addEventListener("contextmenu", onMenu, on);
    document.addEventListener("keydown", onKey, on);
    document.addEventListener("focusin", onFocus, on);
    document.addEventListener("focusout", onBlur, on);
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    window.addEventListener("blur", onAway);
    return () => {
      closeRef.current = () => {};
      window.clearTimeout(timer);
      window.clearTimeout(press?.timer);
      release();
      document.removeEventListener("pointerover", onOver, on);
      document.removeEventListener("pointerout", onOut, on);
      document.removeEventListener("pointerdown", onDown, on);
      document.removeEventListener("pointermove", onMove, on);
      document.removeEventListener("pointerup", endPress, on);
      document.removeEventListener("pointercancel", endPress, on);
      document.removeEventListener("click", onClick, on);
      document.removeEventListener("contextmenu", onMenu, on);
      document.removeEventListener("keydown", onKey, on);
      document.removeEventListener("focusin", onFocus, on);
      document.removeEventListener("focusout", onBlur, on);
      document.removeEventListener("scroll", onScroll, on);
      window.removeEventListener("blur", onAway);
    };
  }, []);

  // Leitor de tela: a dica descreve o item enquanto está aberta
  useLayoutEffect(() => {
    const el = tip?.el;
    if (!open || !el || el.hasAttribute("aria-describedby")) return;
    el.setAttribute("aria-describedby", id);
    return () => {
      if (el.getAttribute("aria-describedby") === id) el.removeAttribute("aria-describedby");
    };
  }, [open, tip, id]);

  if (!isMounted || !tip) return null;
  const { text, keys } = tip;
  return (
    // Em tela cheia só aparece o que está dentro dela
    <FloatingPortal root={document.fullscreenElement instanceof HTMLElement ? document.fullscreenElement : undefined}>
      <div
        ref={refs.setFloating}
        id={id}
        role="tooltip"
        style={{ ...floatingStyles, visibility: middlewareData.hide?.referenceHidden ? "hidden" : "visible" }}
        className="pointer-events-none z-[10000]"
      >
        <div style={styles} className={`${TIP_BOX} flex max-w-[min(18rem,calc(100vw-1rem))] flex-wrap items-center justify-center gap-x-2.5 gap-y-1.5 px-2.5 py-1.5 ${text.length > 42 ? "text-left" : "text-center"}`}>
          {text && <span className="min-w-0 whitespace-pre-line [overflow-wrap:anywhere]">{text}</span>}
          {keys.length > 0 && (
            <span className="flex shrink-0 items-center gap-1">
              {keys.map((k, i) => (
                <kbd key={i} className="flex h-5 min-w-5 items-center justify-center rounded border border-b-2 border-primary-gold/35 bg-primary-gold/10 px-1.5 font-sans text-[11px] font-semibold leading-none text-[#e6c56b]">
                  {k}
                </kbd>
              ))}
            </span>
          )}
          <FloatingArrow ref={arrowRef} context={context} {...TIP_ARROW} />
        </div>
      </div>
    </FloatingPortal>
  );
}
