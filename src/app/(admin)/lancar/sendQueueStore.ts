"use client";

/**
 * A fila de envios do aparelho, compartilhada entre o Lançar (que mostra) e o
 * envio automático do layout (que manda): mudou aqui, as duas pontas veem.
 * Outra aba do mesmo navegador também vê (evento "storage").
 */
import { useSyncExternalStore } from "react";
import { parseQueue, SEND_QUEUE_KEY, type QueuedOrder } from "@/pedidos/sendQueue";

const EMPTY: QueuedOrder[] = [];
let cache: QueuedOrder[] | null = null;
const listeners = new Set<() => void>();

function load(): QueuedOrder[] {
  try {
    return parseQueue(JSON.parse(window.localStorage.getItem(SEND_QUEUE_KEY) ?? "[]"));
  } catch {
    return [];
  }
}

export function getQueue(): QueuedOrder[] {
  if (typeof window === "undefined") return EMPTY;
  if (cache === null) cache = load();
  return cache;
}

/** Muda a fila (a função pode lançar erro, ex.: fila cheia; aí nada muda). */
export function setQueue(update: (list: QueuedOrder[]) => QueuedOrder[]) {
  cache = update(getQueue());
  try {
    window.localStorage.setItem(SEND_QUEUE_KEY, JSON.stringify(cache));
  } catch {
    // Sem espaço no navegador: fica só na memória enquanto a página estiver aberta
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key !== SEND_QUEUE_KEY) return;
    cache = load();
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export const useSendQueue = () => useSyncExternalStore(subscribe, getQueue, () => EMPTY);

// ── Conexão do aparelho ──
function subscribeOnline(listener: () => void) {
  window.addEventListener("online", listener);
  window.addEventListener("offline", listener);
  return () => {
    window.removeEventListener("online", listener);
    window.removeEventListener("offline", listener);
  };
}
export const useOnline = () => useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);

// ── Avisos entre o envio automático e a tela ──
export type FlushedOrder = { item: QueuedOrder; result: { table: number; printJobIds: string[] } };
const flushedListeners = new Set<(f: FlushedOrder) => void>();
/** Um envio da fila chegou ao banco. */
export function onFlushed(fn: (f: FlushedOrder) => void): () => void {
  flushedListeners.add(fn);
  return () => void flushedListeners.delete(fn);
}
export function emitFlushed(f: FlushedOrder) {
  flushedListeners.forEach((fn) => fn(f));
}

let flushHandler: (() => void) | null = null;
export function setFlushHandler(fn: (() => void) | null) {
  flushHandler = fn;
}
/** "Tentar agora": pede ao envio automático uma tentativa já. */
export function requestFlush() {
  flushHandler?.();
}
