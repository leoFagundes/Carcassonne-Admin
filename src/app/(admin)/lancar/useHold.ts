"use client";

/**
 * Segurar um item do Lançar abre os detalhes (vibra de leve). Também abre com
 * o botão direito do mouse, a tecla de menu ou "i" com o item em foco. Vai no
 * <li> do item: os eventos dos botões de dentro sobem até ele, e o toque que
 * abriu o card é engolido antes de chegar ao botão (não lança).
 */
import { useEffect, useMemo, useRef, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { createHold } from "@/pedidos/hold";
import { buzz } from "@/pedidos/vibrate";

export function useHold(onHold: (() => void) | undefined, vibrate = false) {
  const cb = useRef(onHold);
  const vib = useRef(vibrate);
  useEffect(() => {
    cb.current = onHold;
    vib.current = vibrate;
  });
  const hold = useMemo(
    () =>
      createHold(() => {
        buzz("add", vib.current);
        cb.current?.();
      }),
    [],
  );
  useEffect(() => () => hold.cancel(), [hold]);

  if (!onHold) return {};
  return {
    // Segurar já abre os detalhes: a dica do title não abre no toque
    "data-hold": "",
    onPointerDown: (e: PointerEvent) => {
      if (e.button === 0 && e.isPrimary) hold.down(e.clientX, e.clientY);
    },
    onPointerMove: (e: PointerEvent) => hold.move(e.clientX, e.clientY),
    onPointerUp: () => hold.up(),
    onPointerCancel: () => hold.cancel(),
    onPointerLeave: () => hold.cancel(),
    onClickCapture: (e: MouseEvent) => {
      if (!hold.takeClick()) return;
      e.preventDefault();
      e.stopPropagation();
    },
    // Toque longo no celular, botão direito ou tecla de menu: o detalhe no lugar do menu do navegador
    onContextMenu: (e: MouseEvent) => {
      e.preventDefault();
      hold.cancel();
      cb.current?.();
    },
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "i" || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      cb.current?.();
    },
  };
}
