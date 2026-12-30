"use client";

/**
 * Ao vivo: os combos com Passaporte de cada comanda aberta (a entrada já está no
 * preço deles). O resumo da comanda não guarda isso, então os envios são
 * escutados; a tela só redesenha quando um combo desses entra ou sai.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { billLinesFromOrders, type BillLine } from "@/pedidos/bill";
import type { Comanda } from "@/pedidos/orders";
import type { subscribeComandaOrders } from "@/services/repositories/ComandaRepository";

export function useComboPassports(comandas: Comanda[] | null, subscribe: typeof subscribeComandaOrders, enabled: boolean): Record<string, BillLine[]> {
  const [lines, setLines] = useState<Record<string, BillLine[]>>({});
  const stops = useRef(new Map<string, () => void>());
  // Comanda sem pedido não tem combo: só escuta depois do primeiro
  const key = useMemo(() => (enabled ? (comandas ?? []).filter((c) => c.orderCount > 0).map((c) => c.id).sort().join(",") : ""), [comandas, enabled]);

  useEffect(() => {
    const want = new Set(key ? key.split(",") : []);
    const on = stops.current;
    for (const [id, stop] of on)
      if (!want.has(id)) {
        stop();
        on.delete(id);
      }
    for (const id of want) {
      if (on.has(id)) continue;
      const stop = subscribe(
        id,
        (orders) => {
          const next = billLinesFromOrders(orders).filter((l) => l.passports);
          setLines((prev) => (JSON.stringify(prev[id] ?? []) === JSON.stringify(next) ? prev : { ...prev, [id]: next }));
        },
        (e) => console.error("Erro ao ler os combos da comanda:", e),
      );
      on.set(id, stop);
    }
  }, [key, subscribe]);

  useEffect(() => {
    const on = stops.current;
    return () => {
      on.forEach((stop) => stop());
      on.clear();
    };
  }, []);

  return lines;
}
