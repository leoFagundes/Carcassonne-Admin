"use client";

import { todaySP } from "@/rental/dates";
import { addDeviceReserve, currentDeviceReserves, parseDeviceReserves, DEVICE_RESERVES_KEY, type DeviceReserve } from "./publicReserve";

/**
 * As reservas feitas neste navegador (só o id e o dia; nada pessoal). Servem
 * para mostrar "Sua reserva" no linktree e na página de reserva, mesmo para
 * quem não achou o e-mail de confirmação.
 */

const EVENT = "carcassonne-reservas-mudaram";

export function readDeviceReserves(): DeviceReserve[] {
  try {
    return currentDeviceReserves(parseDeviceReserves(localStorage.getItem(DEVICE_RESERVES_KEY)), todaySP());
  } catch {
    return [];
  }
}

function write(list: DeviceReserve[]) {
  try {
    localStorage.setItem(DEVICE_RESERVES_KEY, JSON.stringify(list));
  } catch {
    /* sem armazenamento (aba anônima bloqueada): segue sem guardar */
  }
  window.dispatchEvent(new Event(EVENT));
}

export function rememberReserve(item: DeviceReserve) {
  write(addDeviceReserve(readDeviceReserves(), item, todaySP()));
}

export function forgetReserve(id: string) {
  write(readDeviceReserves().filter((r) => r.id !== id));
}

/** Avisa quando a lista muda (nesta aba ou em outra). */
export function onDeviceReservesChange(fn: () => void): () => void {
  const onStorage = (e: StorageEvent) => e.key === DEVICE_RESERVES_KEY && fn();
  window.addEventListener(EVENT, fn);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(EVENT, fn);
    window.removeEventListener("storage", onStorage);
  };
}
