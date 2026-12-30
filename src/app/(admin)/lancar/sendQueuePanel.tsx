"use client";

/**
 * Sem internet e pedidos guardados no aparelho (Lançar): o aviso de conexão,
 * o que espera para sair e o que o banco recusou (pôr de volta na tela ou descartar).
 */
import { useEffect, useState } from "react";
import { LuCloudOff, LuRefreshCw, LuTriangleAlert, LuUndo2, LuX } from "react-icons/lu";
import { itemCount } from "@/pedidos/orders";
import { dequeue, retryQueued, type QueuedOrder } from "@/pedidos/sendQueue";
import { formatBRL } from "@/rental/money";
import { requestFlush, setQueue } from "./sendQueueStore";

function since(ms: number, now: number): string {
  const min = Math.max(0, Math.round((now - ms) / 60_000));
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  return `há ${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")}`;
}

const head = (q: QueuedOrder) => `Comanda ${q.number}${q.table !== null ? ` · mesa ${q.table}` : ""}`;
const sizeLabel = (q: QueuedOrder) => {
  const n = itemCount(q.lines);
  return `${n} ${n === 1 ? "item" : "itens"} · ${formatBRL(q.totalCents)}`;
};

export default function SendQueuePanel({
  queue,
  uid,
  online,
  canReturn,
  onReturn,
}: {
  queue: QueuedOrder[];
  uid: string | null;
  online: boolean;
  /** A tela está vazia (dá para pôr um envio recusado de volta). */
  canReturn: boolean;
  onReturn: (q: QueuedOrder) => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const [confirmDrop, setConfirmDrop] = useState<string | null>(null);
  const mine = queue.filter((q) => q.uid === uid);
  const waiting = mine.filter((q) => q.error === null);
  const failed = mine.filter((q) => q.error !== null);
  const others = queue.length - mine.length;

  useEffect(() => {
    if (!mine.length) return;
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, [mine.length]);
  useEffect(() => {
    if (!confirmDrop) return;
    const t = setTimeout(() => setConfirmDrop(null), 4000);
    return () => clearTimeout(t);
  }, [confirmDrop]);

  if (online && !mine.length && !others) return null;

  return (
    <div className="flex flex-col gap-2" aria-live="polite">
      {!online && (
        <div role="status" className="flex items-start gap-2 rounded-xl border border-orange-300/35 bg-orange-300/[0.07] px-3 py-2 text-[13px] text-orange-100">
          <LuCloudOff size={16} className="mt-px shrink-0 text-orange-300" />
          <span>
            <strong className="text-orange-200">Sem internet.</strong> Pode continuar lançando: os pedidos ficam guardados neste aparelho e saem sozinhos quando a conexão
            voltar.
          </span>
        </div>
      )}

      {waiting.length > 0 && (
        <div className="flex flex-col gap-1.5 rounded-xl border border-primary-gold/25 bg-primary-gold/[0.04] px-3 py-2.5">
          <div className="flex items-center gap-2">
            <span className="relative flex h-2.5 w-2.5 shrink-0">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary-gold/60" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-primary-gold" />
            </span>
            <span className="min-w-0 flex-1 text-sm font-semibold text-primary-gold">
              {waiting.length === 1 ? "1 pedido esperando a internet" : `${waiting.length} pedidos esperando a internet`}
            </span>
            <button
              type="button"
              onClick={requestFlush}
              className="flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-primary-gold/30 px-2.5 text-[13px] text-primary-gold hover:bg-primary-gold/10"
            >
              <LuRefreshCw size={13} /> Tentar agora
            </button>
          </div>
          <ul className="flex flex-col gap-0.5 pl-4.5">
            {waiting.map((q) => (
              <li key={q.id} className="text-[13px] text-primary-gold/85">
                <strong className="text-primary-gold/90">{head(q)}</strong> · {sizeLabel(q)} · <span className="text-primary-gold/80">{since(q.queuedAt, now)}</span>
              </li>
            ))}
          </ul>
          <p className="pl-4.5 text-[13px] text-primary-gold/80">Saem sozinhos, mesmo em outra tela do admin. Não feche o navegador até sair.</p>
        </div>
      )}

      {failed.map((q) => (
        <div key={q.id} role="alert" className="flex flex-col gap-2 rounded-xl border border-invalid-color/35 bg-invalid-color/[0.07] px-3 py-2.5">
          <div className="flex items-start gap-2">
            <LuTriangleAlert size={15} className="mt-0.5 shrink-0 text-invalid-color" />
            <div className="flex min-w-0 flex-1 flex-col text-[13px]">
              <span className="text-sm text-primary-gold/90">
                <strong>Não entrou:</strong> {head(q)} · {sizeLabel(q)}
              </span>
              <span className="text-invalid-color">{q.error}</span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 pl-6">
            <button
              type="button"
              disabled={!canReturn}
              onClick={() => onReturn(q)}
              title={canReturn ? undefined : "Envie ou limpe a comanda da tela antes"}
              className="flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-primary-gold px-3 text-[13px] font-semibold text-primary-black disabled:cursor-not-allowed disabled:opacity-40"
            >
              <LuUndo2 size={13} /> Pôr de volta na tela
            </button>
            <button
              type="button"
              onClick={() => {
                setQueue((l) => retryQueued(l, q.id));
                requestFlush();
              }}
              className="flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-primary-gold/30 px-3 text-[13px] text-primary-gold hover:bg-primary-gold/10"
            >
              <LuRefreshCw size={13} /> Tentar de novo
            </button>
            <button
              type="button"
              onClick={() => {
                if (confirmDrop !== q.id) return setConfirmDrop(q.id);
                setQueue((l) => dequeue(l, q.id));
                setConfirmDrop(null);
              }}
              className={`flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-[13px] ${confirmDrop === q.id ? "border-invalid-color/60 text-invalid-color" : "border-primary-gold/20 text-primary-gold/80 hover:text-primary-gold"}`}
            >
              <LuX size={13} /> {confirmDrop === q.id ? "Descartar mesmo?" : "Descartar"}
            </button>
          </div>
          {!canReturn && <p className="pl-6 text-[13px] text-primary-gold/80">Para pôr de volta, envie ou limpe a comanda que está na tela.</p>}
        </div>
      ))}

      {others > 0 && (
        <p className="rounded-lg border border-primary-gold/10 px-3 py-1.5 text-[13px] text-primary-gold/80">
          {others === 1 ? "1 pedido guardado" : `${others} pedidos guardados`} neste aparelho por outra conta: sai quando essa conta entrar no admin.
        </p>
      )}
    </div>
  );
}
