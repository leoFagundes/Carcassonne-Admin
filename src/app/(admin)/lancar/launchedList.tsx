"use client";

/** O que já foi lançado na comanda (envios anteriores), para conferir antes de mandar mais. */
import { useEffect, useState } from "react";
import type { ComandaOrder } from "@/pedidos/orders";
import { formatBRL } from "@/rental/money";
import { subscribeComandaOrders } from "@/services/repositories/ComandaRepository";

const hour = (ms: number | null) => (ms === null ? "agora" : new Date(ms).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }));

export default function LaunchedList({ comandaId }: { comandaId: string }) {
  const [orders, setOrders] = useState<ComandaOrder[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(
    () =>
      subscribeComandaOrders(comandaId, setOrders, (e) => {
        console.error("Erro ao ler os pedidos da comanda:", e);
        setFailed(true);
      }),
    [comandaId],
  );

  if (failed) return <p className="text-xs text-orange-300/90">Não deu para carregar o que já foi lançado.</p>;
  if (!orders) return <div className="h-10 animate-pulse rounded-lg bg-primary-gold/5" />;
  if (!orders.length) return <p className="text-xs text-primary-gold/45">Nada lançado ainda.</p>;

  return (
    <ol className="flex flex-col gap-2">
      {orders.map((o) => (
        <li key={o.id} className="rounded-lg border border-primary-gold/10 bg-primary-black/30 px-2.5 py-2">
          <div className="flex items-baseline justify-between gap-2 text-[11px] text-primary-gold/50">
            <span>
              {hour(o.createdAt)} · mesa {o.table} · {o.waiterName || "garçom"}
            </span>
            <span className="tabular-nums">{formatBRL(o.totalCents)}</span>
          </div>
          <ul className="mt-1 flex flex-col gap-0.5 text-[13px] text-primary-gold/80">
            {o.items.map((l, i) => (
              <li key={l.key || i}>
                {l.qty}x {l.name}
                {l.addons.length > 0 && <span className="text-primary-gold/50"> {l.addons.map((a) => `+ ${a.label}`).join(" ")}</span>}
                {l.notes && <span className="italic text-sky-200/70"> · {l.notes}</span>}
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ol>
  );
}
