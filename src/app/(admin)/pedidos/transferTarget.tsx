"use client";

/**
 * Para qual comanda vai a transferência (um item ou todos): número, as abertas
 * como atalho e, se a comanda não estiver aberta, a mesa para abrir (como no
 * Lançar). Avisa quando o número já fechou hoje (abre outra, a conta fechada
 * não muda).
 */
import { useEffect, useMemo, useState } from "react";
import type { MoveOpening } from "@/pedidos/lineChanges";
import { MAX_TABLE, type Comanda } from "@/pedidos/orders";
import { workdayDate } from "@/pedidos/workday";
import { formatBRL } from "@/rental/money";
import type { findContasByNumber } from "@/services/repositories/ContaRepository";

export type TransferTargetState = {
  target: string;
  setTarget: (v: string) => void;
  table: string;
  setTable: (v: string) => void;
  /** A comanda aberta com o número digitado (null: não está aberta). */
  dest: Comanda | null;
  /** Não está aberta: abre na mesa informada. */
  opening: MoveOpening | null;
  /** O número já teve conta fechada hoje (null: ainda conferindo ou sem como saber). */
  closedToday: boolean | null;
};

export function useTransferTarget(from: Comanda, open: Comanda[], findContas?: typeof findContasByNumber): TransferTargetState {
  const [target, setTarget] = useState("");
  const [table, setTable] = useState(String(from.table));
  const number = target ? Number(target) : null;
  const dest = useMemo(() => (number === null ? null : (open.find((c) => c.number === number) ?? null)), [open, number]);
  const opening: MoveOpening | null = number !== null && !dest ? { opening: true, number, table: table ? Number(table) : null } : null;

  // O número já fechou hoje? (só para avisar; quem decide é a transação)
  const [closed, setClosed] = useState<{ number: number; yes: boolean } | null>(null);
  const ask = opening && findContas ? opening.number : null;
  useEffect(() => {
    if (ask === null || !findContas) return;
    let live = true;
    const t = setTimeout(() => {
      const today = workdayDate(Date.now());
      findContas(ask, 10)
        .then((list) => live && setClosed({ number: ask, yes: list.some((c) => c.workday === today && c.reopenedAt === null) }))
        .catch(() => live && setClosed(null));
    }, 350);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [ask, findContas]);
  const closedToday = ask !== null && closed?.number === ask ? closed.yes : null;

  return { target, setTarget, table, setTable, dest, opening, closedToday };
}

export default function TransferTargetFields({ state, from, open, cents, onEnter }: { state: TransferTargetState; from: Comanda; open: Comanda[]; cents: number; onEnter: (e: React.KeyboardEvent) => void }) {
  const { target, setTarget, table, setTable, dest, opening, closedToday } = state;
  const suggestions = useMemo(
    () => open.filter((c) => c.number !== from.number && (!target || String(c.number).startsWith(target))).sort((a, b) => a.number - b.number).slice(0, 10),
    [open, from.number, target],
  );
  const other = opening && opening.number !== from.number;

  return (
    <>
      <label className="flex flex-col gap-1.5 text-sm font-semibold text-primary-gold">
        Para a comanda
        <input
          id="transferir-para"
          value={target}
          onChange={(e) => setTarget(e.target.value.replace(/\D/g, "").slice(0, 5))}
          onKeyDown={onEnter}
          inputMode="numeric"
          autoComplete="off"
          placeholder="Número"
          className="h-12 w-40 rounded-lg border border-primary-gold/25 bg-primary-black/50 px-3 text-center font-mono text-xl font-bold text-primary-gold outline-none focus:border-primary-gold"
        />
      </label>
      {dest && dest.number !== from.number ? (
        <p className="rounded-xl border border-emerald-400/25 bg-emerald-400/[0.06] px-3 py-2 text-sm text-emerald-100/90">
          Comanda <strong className="font-mono">{dest.number}</strong> · mesa {dest.table} · consumo {formatBRL(dest.totalCents)} → {formatBRL(dest.totalCents + cents)}
        </p>
      ) : (
        suggestions.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <span className="text-xs text-primary-gold/70">Abertas agora</span>
            <div className="flex flex-wrap gap-1.5">
              {suggestions.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setTarget(String(c.number))}
                  className="flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-primary-gold/20 px-2.5 text-sm text-primary-gold/80 hover:border-primary-gold/55"
                >
                  <span className="font-mono font-bold text-primary-gold">{c.number}</span>
                  <span className="text-xs text-primary-gold/65">mesa {c.table}</span>
                </button>
              ))}
            </div>
          </div>
        )
      )}
      {other && (
        <div className="flex flex-col gap-2 rounded-xl border border-sky-300/25 bg-sky-300/[0.05] px-3 py-2.5">
          <p className="text-sm text-sky-100/90">
            A <strong className="font-mono">{opening.number}</strong> não está aberta: abre agora, já com {formatBRL(cents)}.
          </p>
          <label className="flex items-center gap-2 text-sm text-primary-gold/80">
            Mesa
            <input
              value={table}
              onChange={(e) => setTable(e.target.value.replace(/\D/g, "").slice(0, String(MAX_TABLE).length))}
              onKeyDown={onEnter}
              inputMode="numeric"
              autoComplete="off"
              aria-label="Mesa da comanda nova"
              className="h-10 w-20 rounded-lg border border-primary-gold/25 bg-primary-black/50 px-2 text-center font-mono text-lg font-bold text-primary-gold outline-none focus:border-primary-gold"
            />
            {table === String(from.table) && <span className="text-xs text-primary-gold/55">a mesma da {from.number}</span>}
          </label>
          {closedToday && (
            <p className="text-xs text-orange-200">
              A {opening.number} já fechou hoje: abre outra {opening.number}. A conta fechada não muda.
            </p>
          )}
        </div>
      )}
    </>
  );
}
