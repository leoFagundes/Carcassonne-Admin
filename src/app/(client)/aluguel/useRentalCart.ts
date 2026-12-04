"use client";

import { useCallback, useEffect, useState } from "react";

export const RENTAL_CART_KEY = "carcassonne-rental-cart";
/** Períodos escolhidos por jogo (mais tempo de aluguel): { [gameId]: 2 }. Ausente = 1. */
export const RENTAL_PERIODS_KEY = "carcassonne-rental-periods";

function readCart(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(RENTAL_CART_KEY) || "[]");
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

function readPeriods(): Record<string, number> {
  try {
    const parsed = JSON.parse(localStorage.getItem(RENTAL_PERIODS_KEY) || "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, number> = {};
    for (const [id, value] of Object.entries(parsed)) {
      if (typeof value === "number" && Number.isInteger(value) && value > 1 && value <= 4) out[id] = value;
    }
    return out;
  } catch {
    return {};
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // segue sem guardar
  }
}

/** Carrinho do aluguel (e o tempo escolhido de cada jogo), guardado no aparelho e sincronizado entre abas. */
export function useRentalCart() {
  const [gameIds, setGameIds] = useState<string[]>([]);
  const [periods, setPeriodsState] = useState<Record<string, number>>({});

  useEffect(() => {
    setGameIds(readCart());
    setPeriodsState(readPeriods());
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === RENTAL_CART_KEY) setGameIds(readCart());
      if (event.key === null || event.key === RENTAL_PERIODS_KEY) setPeriodsState(readPeriods());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const update = useCallback((change: (current: string[]) => string[]) => {
    // Lê do armazenamento para não sobrescrever o que outra aba mudou
    const next = change(readCart());
    write(RENTAL_CART_KEY, next);
    setGameIds(next);
    // Tempo de jogo que saiu do pedido não fica guardado
    const current = readPeriods();
    const kept = Object.fromEntries(Object.entries(current).filter(([id]) => next.includes(id)));
    if (Object.keys(kept).length !== Object.keys(current).length) {
      write(RENTAL_PERIODS_KEY, kept);
      setPeriodsState(kept);
    }
  }, []);

  const add = useCallback(
    (id: string) => update((current) => (current.includes(id) ? current : [...current, id])),
    [update],
  );
  const remove = useCallback(
    (id: string) => update((current) => current.filter((item) => item !== id)),
    [update],
  );
  const clear = useCallback(() => update(() => []), [update]);
  const has = useCallback((id: string) => gameIds.includes(id), [gameIds]);

  /** Períodos de um jogo (1 = prazo normal). */
  const periodsOf = useCallback((id: string) => periods[id] ?? 1, [periods]);
  const setPeriods = useCallback((id: string, value: number) => {
    const next = { ...readPeriods() };
    if (value > 1) next[id] = value;
    else delete next[id];
    write(RENTAL_PERIODS_KEY, next);
    setPeriodsState(next);
  }, []);

  return { gameIds, add, remove, clear, has, periods, periodsOf, setPeriods };
}
