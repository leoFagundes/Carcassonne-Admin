"use client";

/**
 * Envio automático das divisões de mesa (fica no layout do admin): o que foi
 * recebido na mesa vai para o computador sozinho, de qualquer tela. Sem
 * internet, tenta a cada 15 s e assim que a conexão volta. Mandar de novo não
 * repete pagamento.
 */
import { useCallback, useEffect, useRef } from "react";
import { usePermissions } from "@/permissions/PermissionsProvider";
import { addSeen, type DivideOutbox, type DivideSession } from "@/pedidos/calcStore";
import { isNetworkError, QUEUE_RETRY_MS, SEND_TIMEOUT_MS, withTimeout } from "@/pedidos/sendQueue";
import { mergePayments } from "@/pedidos/tablePay";
import { tableSplitId } from "@/pedidos/tableSplit";
import { sendTableSplit, SplitClosedError } from "@/services/repositories/TableSplitRepository";
import { getStore, patchSession, setSendError, useDivideStore } from "./divideStore";

/** Junta toques seguidos (três pagamentos em dois segundos) num envio só. */
const SETTLE_MS = 400;

export default function DivideFlusher({ send = sendTableSplit }: { send?: typeof sendTableSplit }) {
  const { uid, me } = usePermissions();
  const { sessions } = useDivideStore();
  const name = me.name || me.email || "Admin";
  const waiting = uid ? sessions.filter((s) => s.outbox) : [];
  const key = waiting.map((s) => s.id + JSON.stringify(s.outbox)).join("|");
  const busy = useRef(false);
  const again = useRef(false);

  const flush = useCallback(async () => {
    if (!uid) return;
    if (busy.current) {
      again.current = true;
      return;
    }
    busy.current = true;
    try {
      for (const s of getStore().sessions) if (s.outbox && !(await sendOne(s, uid, name, send))) break;
    } finally {
      busy.current = false;
      if (again.current) {
        again.current = false;
        void flush();
      }
    }
  }, [uid, name, send]);

  useEffect(() => {
    if (!key) return;
    const first = setTimeout(() => void flush(), SETTLE_MS);
    const retry = setInterval(() => void flush(), QUEUE_RETRY_MS);
    const now = () => void flush();
    window.addEventListener("online", now);
    return () => {
      clearTimeout(first);
      clearInterval(retry);
      window.removeEventListener("online", now);
    };
  }, [key, flush]);

  return null;
}

/** O que mudou enquanto um envio ia: sabe que o anterior chegou (e o substitui, se a conta mudou de comandas). */
function nextBox(box: DivideOutbox, sentId: string, ids: string[], done: string[]): DivideOutbox {
  const same = tableSplitId(box.doc.comandaIds, box.doc.emptyNumbers) === sentId;
  const replaces = box.replaces.filter((x) => !done.includes(x) && x !== sentId);
  return { ...box, base: same ? ids : [], replaces: same ? replaces : [...replaces, sentId], seen: addSeen(box.seen, ids) };
}

/** Devolve false quando está sem conexão (as outras esperam a próxima tentativa). */
async function sendOne(s: DivideSession, uid: string, name: string, send: typeof sendTableSplit): Promise<boolean> {
  const box = s.outbox!;
  const boxKey = JSON.stringify(box);
  const known = box.doc.payments.map((p) => p.id);
  try {
    // Celular que trocou de conta: vai em nome de quem está agora
    const r = await withTimeout(send({ ...box.doc, byUid: uid, byName: name.slice(0, 60) }, { base: box.base, replaces: box.replaces, seen: box.seen }), SEND_TIMEOUT_MS);
    const ids = r.payments.map((p) => p.id);
    patchSession(s.id, (now) => ({
      payments: mergePayments(now.payments, r.payments, known),
      sentId: r.id,
      sentConfig: box.config,
      sentPayments: ids,
      seen: addSeen(now.seen, ids),
      sentAt: Date.now(),
      // Mudou enquanto ia: o novo sai em seguida, já sabendo o que chegou
      outbox: now.outbox && JSON.stringify(now.outbox) !== boxKey ? nextBox(now.outbox, r.id, ids, box.replaces) : null,
    }));
    setSendError(s.id, null);
    return true;
  } catch (e) {
    if (e instanceof SplitClosedError) {
      // Os pagamentos seguem como não enviados: a tela avisa que quem fechou precisa saber
      patchSession(s.id, { outbox: null });
      setSendError(s.id, null);
      return true;
    }
    if (isNetworkError(e, navigator.onLine)) {
      setSendError(s.id, "Sem internet: vai sozinho quando a conexão voltar.");
      return false;
    }
    console.error("Erro ao mandar a divisão da mesa:", e);
    setSendError(s.id, (e as { code?: string })?.code === "permission-denied" ? "O computador recusou: confira se as regras do banco foram publicadas." : "Não foi possível mandar. Tentando de novo…");
    return true;
  }
}
