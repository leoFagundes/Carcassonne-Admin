"use client";

/** Filtro "quem lançou": Todos e um botão por garçom, com itens e valor. Um garçom só: diz o nome, sem botões. */
import { useMemo } from "react";
import { ordersOf, waiterGroups } from "@/pedidos/whoLaunched";
import type { ComandaOrder } from "@/pedidos/orders";
import { formatBRL } from "@/rental/money";

type Props = {
  orders: ComandaOrder[];
  /** Garçom escolhido (null = todos). */
  value: string | null;
  onChange: (key: string | null) => void;
};

const itens = (n: number) => `${n} ${n === 1 ? "item" : "itens"}`;

export default function WaiterFilter({ orders, value, onChange }: Props) {
  const groups = useMemo(() => waiterGroups(orders), [orders]);
  if (!groups.length) return null;
  if (groups.length === 1)
    return (
      <p className="text-[13px] text-primary-gold/80">
        {groups[0].name === "De outra comanda" ? "Tudo veio de outra comanda" : <>Tudo lançado por <strong className="text-primary-gold">{groups[0].name}</strong></>}
      </p>
    );
  // O garçom escolhido saiu da lista: vale "Todos"
  const on = ordersOf(orders, value).length === orders.length ? null : value;
  const all = { key: null as string | null, name: "Todos", items: groups.reduce((n, g) => n + g.items, 0), totalCents: groups.reduce((n, g) => n + g.totalCents, 0) };
  return (
    <div role="group" aria-label="Quem lançou" className="flex flex-wrap gap-1.5">
      {[all, ...groups].map((g) => (
        <button
          key={g.key ?? "todos"}
          type="button"
          aria-pressed={on === g.key}
          onClick={() => onChange(g.key)}
          className={`flex min-h-11 max-w-full cursor-pointer flex-col items-start justify-center rounded-xl border px-3 py-1 text-left leading-tight transition-colors ${
            on === g.key ? "border-primary-gold bg-primary-gold/15 text-primary-gold" : "border-primary-gold/20 text-primary-gold/80 hover:border-primary-gold/50 hover:text-primary-gold"
          }`}
        >
          <span className="max-w-full truncate text-sm font-semibold">{g.name}</span>
          <span className="text-[13px] tabular-nums text-primary-gold/80">
            {itens(g.items)} · {formatBRL(g.totalCents)}
          </span>
        </button>
      ))}
    </div>
  );
}
