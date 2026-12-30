"use client";

/** Os envios de uma comanda (quem lançou, que horas, o quê), na consulta da comanda. */
import { LuRepeat } from "react-icons/lu";
import { addonLabels, liveLines, liveQty, orderTotalCents, unprintedItems, type ComandaOrder } from "@/pedidos/orders";
import { formatBRL } from "@/rental/money";
import LineTagChip from "./lineTag";

const hour = (ms: number | null) => (ms === null ? "agora" : new Date(ms).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }));

export default function LaunchedList({ orders, onRepeat }: { orders: ComandaOrder[]; /** "Pedir de novo" (copia o envio para a comanda). */ onRepeat?: (order: ComandaOrder) => void }) {
  if (!orders.length) return <p className="text-[13px] text-primary-gold/80">Nada lançado ainda.</p>;
  return (
    <ol className="flex flex-col gap-2">
      {orders.map((o) => {
        const unprinted = unprintedItems(o.items);
        return (
          <li key={o.id} className="rounded-lg border border-primary-gold/10 bg-primary-black/30 px-2.5 py-2">
            <div className="flex items-baseline justify-between gap-2 text-[13px] text-primary-gold/80">
              <span>
                <strong className="text-sm text-primary-gold">{o.transfer ? `Veio da ${o.transfer.fromNumber}` : o.waiterName || "Garçom"}</strong> · {hour(o.createdAt)} · mesa {o.table}
                {o.transfer && o.waiterName ? ` · passado por ${o.waiterName}` : ""}
              </span>
              <span className="tabular-nums">{formatBRL(orderTotalCents(liveLines(o)))}</span>
            </div>
            <ul className="mt-1 flex flex-col gap-0.5 text-[13px] text-primary-gold/80">
              {o.items.map((l, i) => {
                const live = l.tag === "obs" ? l.qty : liveQty(o, l);
                const canceled = (o.canceled?.[l.key] ?? []).reduce((s, e) => s + e.qty, 0);
                const moved = o.moved?.[l.key] ?? [];
                const notes = [
                  canceled ? `${canceled} ${canceled > 1 ? "cancelados" : "cancelado"}` : "",
                  ...moved.map((e) => `${e.qty} foi para a ${e.toNumber}`),
                ].filter(Boolean);
                return (
                <li key={l.key || i} className={l.tag === "obs" ? "italic text-sky-100/80" : live === 0 ? "text-primary-gold/80 line-through" : undefined}>
                  {l.tag === "obs" ? <LineTagChip tag="obs" /> : `${live || l.qty}x `}
                  {l.name}
                  {l.tag === "avulso" && <LineTagChip tag="avulso" />}
                  {l.kind === "combo" && <span className="text-primary-gold/80"> ({l.parts.map((p) => p.name).join(", ")})</span>}
                  {l.side && <span className="text-primary-gold/80"> · {l.side}</span>}
                  {l.addons.length > 0 && <span className="text-primary-gold/80"> {addonLabels(l).join(" · ")}</span>}
                  {l.notes && <span className="italic text-sky-200/70"> · {l.notes}</span>}
                  {notes.length > 0 && <span className="ml-1 inline-block text-[13px] text-orange-200">({notes.join(" · ")})</span>}
                </li>
                );
              })}
            </ul>
            {unprinted.length > 0 && <p className="mt-1 text-[13px] text-primary-gold/80">Sem papel (o garçom pega): {unprinted.join(", ")}</p>}
            {onRepeat && (
              <button
                type="button"
                onClick={() => onRepeat(o)}
                className="mt-1.5 flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-primary-gold/20 px-2.5 text-[13px] font-semibold text-primary-gold/85 transition-colors hover:border-primary-gold/50 hover:text-primary-gold"
              >
                <LuRepeat size={13} /> Pedir de novo
              </button>
            )}
          </li>
        );
      })}
    </ol>
  );
}
