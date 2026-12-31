"use client";

/**
 * Busca do Ao vivo: comandas que já fecharam hoje. Ficam à parte, transparentes
 * e tracejadas, com a hora em que fecharam: não se confundem com as abertas, nem
 * quando o mesmo número foi aberto de novo. Tocar abre a conta (a mesma da aba Contas).
 */
import { LuCircleCheck } from "react-icons/lu";
import type { Conta } from "@/pedidos/contas";
import { formatBRL } from "@/rental/money";
import { PartTitle } from "./liveGrid";

const MAX = 12;
export const closedHour = (ms: number | null) => (ms === null ? "agora" : `às ${new Date(ms).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" })}`);

export default function LiveClosed({ contas, openNumbers, onOpen }: { contas: Conta[]; openNumbers: Set<number>; onOpen: (c: Conta) => void }) {
  if (!contas.length) return null;
  return (
    <section aria-label="Comandas já fechadas hoje" className="flex flex-col gap-2">
      <PartTitle count={contas.length}>Já fechadas hoje</PartTitle>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))] gap-2.5">
        {contas.slice(0, MAX).map((c) => {
          const again = c.numbers.filter((n) => openNumbers.has(n));
          const pay = [...new Set(c.payments.map((p) => p.methodName))].join(" + ");
          return (
            <li key={c.id} className="flex min-w-0">
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={() => onOpen(c)}
                className="flex w-full min-w-0 cursor-pointer flex-col gap-1.5 rounded-xl border border-dashed border-primary-gold/40 px-3 py-2.5 text-left opacity-60 transition-opacity hover:opacity-100 focus-visible:opacity-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-gold/70"
              >
                <span className="flex items-baseline justify-between gap-2">
                  <span className="min-w-0 truncate font-mono text-xl font-bold text-primary-gold tabular-nums">{c.numbers.join(" + ")}</span>
                  <span className="shrink-0 text-base font-bold text-primary-gold tabular-nums">{formatBRL(c.totalCents)}</span>
                </span>
                <span className="flex items-center gap-1.5 text-xs font-semibold text-primary-gold">
                  <LuCircleCheck size={13} className="shrink-0" aria-hidden /> {c.canceled ? "Cancelada" : "Fechada"} {closedHour(c.closedAt)}
                  {c.teste && " · teste"}
                </span>
                <span className="truncate text-xs text-primary-gold/85">
                  {c.tables.length > 1 ? `mesas ${c.tables.join(" + ")}` : `mesa ${c.tables[0] ?? "?"}`}
                  {pay && ` · ${pay}`}
                  {c.closedByName && ` · ${c.closedByName}`}
                </span>
                {again.length > 0 && <span className="text-xs text-primary-gold/85">{again.length === 1 ? `Há outra ${again[0]} aberta agora.` : `Há outras ${again.join(", ")} abertas agora.`}</span>}
              </button>
            </li>
          );
        })}
      </ul>
      {contas.length > MAX && <p className="px-0.5 text-xs text-primary-gold/65">Mostrando {MAX} de {contas.length}. O resto está na aba Contas, ou digite o número inteiro.</p>}
    </section>
  );
}
