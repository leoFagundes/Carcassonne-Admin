"use client";

/**
 * Envio automático da fila do aparelho (fica no layout do admin): enquanto
 * houver pedido guardado, tenta a cada 15 s e assim que a internet volta,
 * em qualquer tela do admin. Mandar de novo um pedido que já chegou não duplica.
 */
import { useCallback, useEffect, useRef } from "react";
import { usePermissions } from "@/permissions/PermissionsProvider";
import { createRoundJobs, launchOrder } from "@/services/repositories/ComandaRepository";
import { dequeue, isNetworkError, markFailed, type QueuedOrder, QUEUE_RETRY_MS, readyToSend, SEND_TIMEOUT_MS, sendErrorMessage, withTimeout } from "@/pedidos/sendQueue";
import { emitFlushed, getQueue, setFlushHandler, setQueue, useSendQueue } from "./sendQueueStore";

async function printRoundElsewhere(item: QueuedOrder) {
  const round = item.round;
  if (!round) return;
  for (const orderId of round.orderIds.filter((id) => id !== item.id)) {
    try {
      await createRoundJobs({ orderId, table: item.table ?? 0, tableLabel: round.tableLabel, waiterName: item.waiterName, jobs: round.jobs });
      return;
    } catch (e) {
      console.warn("Papel da mesa por outro pedido não saiu:", e);
    }
  }
}

export default function SendQueueFlusher() {
  const { uid } = usePermissions();
  const queue = useSendQueue();
  const has = !!uid && readyToSend(queue, uid).length > 0;
  const busy = useRef(false);

  const flush = useCallback(async () => {
    if (!uid || busy.current) return;
    busy.current = true;
    try {
      for (const item of readyToSend(getQueue(), uid)) {
        try {
          const result = await withTimeout(
            launchOrder({ number: item.number, table: item.table, lines: item.lines, waiterName: item.waiterName, sectorOrder: item.sectorOrder, orderId: item.id, ...(item.round ? { round: item.round } : {}), ...(item.customerName ? { customerName: item.customerName } : {}), ...(item.expectComandaId ? { expectComandaId: item.expectComandaId } : {}) }),
            SEND_TIMEOUT_MS,
          );
          setQueue((l) => dequeue(l, item.id));
          emitFlushed({ item, result });
        } catch (e) {
          // Ainda sem conexão: o resto espera a próxima tentativa
          if (isNetworkError(e, navigator.onLine)) break;
          console.error("Pedido da fila recusado:", e);
          setQueue((l) => markFailed(l, item.id, sendErrorMessage(e)));
          // Era o último da mesa (levava os papéis): os papéis saem por outro pedido da mesa
          if (item.round?.jobs.length) await printRoundElsewhere(item);
        }
      }
    } finally {
      busy.current = false;
    }
  }, [uid]);

  useEffect(() => {
    if (!has) return;
    void flush();
    const t = setInterval(() => void flush(), QUEUE_RETRY_MS);
    const now = () => void flush();
    window.addEventListener("online", now);
    setFlushHandler(now);
    return () => {
      clearInterval(t);
      window.removeEventListener("online", now);
      setFlushHandler(null);
    };
  }, [has, flush]);

  return null;
}
