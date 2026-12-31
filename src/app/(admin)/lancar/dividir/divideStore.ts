"use client";

/**
 * As divisões em andamento neste aparelho, compartilhadas entre a tela (que
 * mexe) e o envio automático do layout (que manda para o computador). Outra aba
 * do mesmo navegador também vê.
 */
import { useSyncExternalStore } from "react";
import { CALC_STORE_KEY, dropSession, EMPTY_STORE, parseStore, putSession, serializeStore, type DivideSession, type DivideStore } from "@/pedidos/calcStore";

let cache: DivideStore | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function load(): DivideStore {
  try {
    return parseStore(window.localStorage.getItem(CALC_STORE_KEY), Date.now());
  } catch {
    return EMPTY_STORE;
  }
}

export function getStore(): DivideStore {
  if (typeof window === "undefined") return EMPTY_STORE;
  return (cache ??= load());
}

export function setStore(update: (s: DivideStore) => DivideStore) {
  const next = update(getStore());
  if (next === cache) return;
  cache = next;
  try {
    if (next.sessions.length) window.localStorage.setItem(CALC_STORE_KEY, serializeStore(next));
    else window.localStorage.removeItem(CALC_STORE_KEY);
  } catch {
    // Sem espaço ou bloqueado: fica na memória enquanto a página estiver aberta
  }
  emit();
}

/** Muda uma divisão (lê a versão de agora: o envio automático também mexe nela). */
export function patchSession(id: string, change: Partial<DivideSession> | ((s: DivideSession) => Partial<DivideSession>)) {
  setStore((store) => {
    const s = store.sessions.find((x) => x.id === id);
    return s ? putSession(store, { ...s, ...(typeof change === "function" ? change(s) : change), savedAt: Date.now() }) : store;
  });
}

export const addSession = (s: DivideSession) => setStore((store) => putSession(store, s));
export const removeSession = (id: string) => setStore((store) => dropSession(store, id));
export const setOpenId = (openId: string | null) => setStore((store) => (store.openId === openId ? store : { ...store, openId }));

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key !== CALC_STORE_KEY) return;
    cache = load();
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export const useDivideStore = () => useSyncExternalStore(subscribe, getStore, () => EMPTY_STORE);

// ── Erro do último envio (não fica guardado) ──
let errors: Record<string, string> = {};
export function setSendError(id: string, text: string | null) {
  if ((errors[id] ?? null) === text) return;
  errors = { ...errors };
  if (text) errors[id] = text;
  else delete errors[id];
  emit();
}
const NO_ERRORS = {};
export const useSendErrors = () => useSyncExternalStore(subscribe, () => errors, () => NO_ERRORS as Record<string, string>);
