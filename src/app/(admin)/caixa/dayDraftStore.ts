"use client";

/**
 * Rascunhos do fechamento no aparelho, ao vivo para a tela (calendário e
 * formulário). Outra aba do mesmo navegador também vê (evento "storage").
 */
import { useSyncExternalStore } from "react";
import { clearDayDraft, draftDates, readDayDraft, writeDayDraft, type CashDayDraft } from "@/caixa/dayDraft";

const listeners = new Set<() => void>();
let cache: string | null = null;

const emit = () => {
  cache = null;
  listeners.forEach((fn) => fn());
};

function subscribe(fn: () => void) {
  listeners.add(fn);
  const onStorage = (e: StorageEvent) => {
    if (!e.key || e.key.startsWith("carcassonne.caixa.rascunho.")) emit();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", onStorage);
  };
}

/** Datas com rascunho, separadas por vírgula (texto: valor estável para o React). */
function snapshot(): string {
  if (cache === null) cache = draftDates(window.localStorage, Date.now()).join(",");
  return cache;
}

/** Datas com rascunho neste aparelho. */
export function useDraftDates(): ReadonlySet<string> {
  const joined = useSyncExternalStore(subscribe, snapshot, () => "");
  return new Set(joined ? joined.split(",") : []);
}

const browser = () => typeof window !== "undefined";

export const loadDayDraft = (date: string) => (browser() ? readDayDraft(window.localStorage, date, Date.now()) : null);

export function saveDayDraft(draft: CashDayDraft) {
  if (!browser()) return;
  writeDayDraft(window.localStorage, draft);
  emit();
}

export function dropDayDraft(date: string) {
  if (!browser()) return;
  clearDayDraft(window.localStorage, date);
  emit();
}
