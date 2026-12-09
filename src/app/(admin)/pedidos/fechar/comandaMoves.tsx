"use client";

/**
 * Dividir por comanda, com exceções (conta junta): cada comanda começa pagando
 * o que é dela; um toque no item abre "quem paga" para dividir igual (meia
 * pizza) ou passar unidades (um dos chopes) para outra comanda. A comanda que
 * recebe mostra o item "vindo da 12", para ninguém se perder.
 * Teclado: Tab chega nos itens, Enter abre, os botões das comandas ligam e
 * desligam, Esc fecha e volta para o item.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { LuArrowRight, LuChevronDown, LuRotateCcw, LuSplit } from "react-icons/lu";
import type { BillRow } from "@/pedidos/bill";
import { rowOwner, rowShares, type ComandaMoves } from "@/pedidos/comandaSplit";
import { formatBRL } from "@/rental/money";

type ComandaRef = { id: string; number: number };
const MAX_UNITS = 10;

/** Peso por comanda (na ordem da conta) desta linha: a mudança, ou o normal. */
function weightsFor(row: BillRow, comandas: ComandaRef[], moves: ComandaMoves): number[] {
  const m = moves[row.key];
  if (m) return comandas.map((c) => m[c.id] ?? 0);
  const owner = rowOwner(row, comandas.map((c) => c.id));
  return comandas.map((_, i) => (i === owner ? 1 : 0));
}

const pill = (on: boolean) =>
  `flex h-10 min-w-12 cursor-pointer items-center justify-center rounded-lg border px-2.5 font-mono text-sm font-bold tabular-nums transition-colors ${
    on ? "border-primary-gold bg-primary-gold text-primary-black" : "border-primary-gold/20 text-primary-gold/60 hover:border-primary-gold/55 hover:text-primary-gold"
  }`;

function Editor({ row, comandas, moves, onMoves, onDone }: { row: BillRow; comandas: ComandaRef[]; moves: ComandaMoves; onMoves: (m: ComandaMoves) => void; onDone: () => void }) {
  const ids = comandas.map((c) => c.id);
  const weights = weightsFor(row, comandas, moves);
  const owner = rowOwner(row, ids);
  const canUnits = row.qty > 1 && row.qty <= MAX_UNITS;
  const sum = weights.reduce((a, b) => a + b, 0);
  const unitsLike = canUnits && sum === row.qty && weights.some((w) => w > 1);
  const [tab, setTab] = useState<"igual" | "unidade">(unitsLike ? "unidade" : "igual");
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => first.current?.focus(), []);

  const set = (w: number[]) => {
    const next = { ...moves };
    if (w.every((x) => x === 0)) delete next[row.key];
    else next[row.key] = Object.fromEntries(ids.map((id, i) => [id, w[i]]).filter(([, x]) => (x as number) > 0));
    onMoves(next);
  };
  const reset = () => {
    const next = { ...moves };
    delete next[row.key];
    onMoves(next);
  };

  // Igual: liga/desliga a comanda (pelo menos uma fica)
  const on = weights.map((w) => w > 0);
  const toggle = (i: number) => {
    const next = on.map((x, j) => (j === i ? !x : x));
    if (!next.some(Boolean)) return;
    set(next.map((x) => (x ? 1 : 0)));
  };
  const amounts = rowShares(row, ids, moves);
  const payers = on.filter(Boolean).length;

  // Por unidade: cada unidade tem uma comanda
  const units: number[] = useMemo(() => {
    if (sum === row.qty) return weights.flatMap((w, i) => Array<number>(w).fill(i));
    return Array<number>(row.qty).fill(owner ?? 0);
  }, [weights, sum, row.qty, owner]);
  const setUnit = (u: number, i: number) => {
    const next = units.map((x, j) => (j === u ? i : x));
    set(comandas.map((_, k) => next.filter((x) => x === k).length));
  };

  return (
    <div
      role="group"
      aria-label={`Quem paga ${row.qty}x ${row.label}`}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          onDone();
        }
      }}
      className="flex flex-col gap-3 border-t border-primary-gold/15 bg-primary-black/40 px-3 py-3"
    >
      {canUnits && (
        <div role="radiogroup" aria-label="Como dividir este item" className="grid grid-cols-2 gap-1 rounded-lg border border-primary-gold/15 p-0.5">
          {(["igual", "unidade"] as const).map((t) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={tab === t}
              onClick={() => setTab(t)}
              className={`h-8 cursor-pointer rounded-md text-xs font-semibold transition-colors ${tab === t ? "bg-primary-gold/20 text-primary-gold" : "text-primary-gold/55 hover:text-primary-gold"}`}
            >
              {t === "igual" ? "Dividir o valor" : "Passar unidades"}
            </button>
          ))}
        </div>
      )}

      {tab === "igual" ? (
        <div className="flex flex-col gap-2">
          <span className="text-xs text-primary-gold/65">Quem divide este item? Toque nas comandas.</span>
          <div className="flex flex-wrap gap-1.5">
            {comandas.map((c, i) => (
              <button key={c.id} ref={i === 0 ? first : undefined} type="button" aria-pressed={on[i]} aria-label={`Comanda ${c.number}`} onClick={() => toggle(i)} className={pill(on[i])}>
                {c.number}
              </button>
            ))}
          </div>
          <span className="text-xs text-primary-gold/55" aria-live="polite">
            {payers === 1 ? (
              <>
                Tudo na comanda <strong className="text-primary-gold">{comandas[on.indexOf(true)]?.number}</strong>: {formatBRL(row.netCents)}
              </>
            ) : (
              <>
                Dividido em {payers}: <strong className="text-primary-gold">{amounts.filter((a) => a > 0).map(formatBRL).join(" + ")}</strong>
              </>
            )}
          </span>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <span className="text-xs text-primary-gold/65">De quem é cada unidade?</span>
          <ul className="flex flex-col gap-1.5">
            {units.map((who, u) => (
              <li key={u} className="flex items-center gap-2">
                <span className="w-16 shrink-0 text-xs text-primary-gold/55">Unidade {u + 1}</span>
                <span role="radiogroup" aria-label={`Unidade ${u + 1} de ${row.label}`} className="flex flex-wrap gap-1">
                  {comandas.map((c, i) => (
                    <button
                      key={c.id}
                      ref={u === 0 && i === 0 ? first : undefined}
                      type="button"
                      role="radio"
                      aria-checked={who === i}
                      aria-label={`Comanda ${c.number}`}
                      onClick={() => setUnit(u, i)}
                      className={`${pill(who === i)} h-8 min-w-10`}
                    >
                      {c.number}
                    </button>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={reset}
          disabled={!moves[row.key]}
          className="flex h-9 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-xs text-primary-gold/55 hover:text-primary-gold disabled:cursor-default disabled:opacity-30"
        >
          <LuRotateCcw size={13} /> {owner !== null ? `Tudo de volta na ${comandas[owner]?.number}` : "Voltar ao normal"}
        </button>
        <button type="button" onClick={onDone} className="h-9 cursor-pointer rounded-lg bg-primary-gold px-4 text-xs font-bold text-primary-black hover:brightness-105">
          Pronto
        </button>
      </div>
    </div>
  );
}

export default function ComandaMovesEditor({
  rows,
  comandas,
  moves,
  onMoves,
  totals,
}: {
  rows: BillRow[];
  comandas: ComandaRef[];
  moves: ComandaMoves;
  onMoves: (m: ComandaMoves) => void;
  /** Quanto cada comanda paga (com serviço), na ordem de `comandas`. */
  totals: number[];
}) {
  const [open, setOpen] = useState<string | null>(null);
  const rowButtons = useRef<Record<string, HTMLButtonElement | null>>({});
  const ids = comandas.map((c) => c.id);
  const visible = rows.filter((r) => r.netCents > 0);
  const changed = Object.keys(moves).length;

  const close = (key: string) => {
    setOpen(null);
    requestAnimationFrame(() => rowButtons.current[key]?.focus());
  };

  // Cada comanda: os itens dela e os que vieram de outra (exceções)
  const groups = comandas.map((c, i) => {
    const own = visible.filter((r) => {
      const o = rowOwner(r, ids);
      return o === i || (o === null && i === 0);
    });
    const incoming = visible
      .filter((r) => moves[r.key] && rowOwner(r, ids) !== i)
      .map((r) => ({ row: r, cents: rowShares(r, ids, moves)[i] }))
      .filter((x) => x.cents > 0);
    return { c, i, own, incoming };
  });

  const describe = (r: BillRow) => {
    const w = weightsFor(r, comandas, moves);
    const who = comandas.filter((_, i) => w[i] > 0).map((c) => c.number);
    const sum = w.reduce((a, b) => a + b, 0);
    if (r.qty > 1 && sum === r.qty && w.some((x) => x > 1 || (x === 1 && who.length < r.qty)))
      return comandas
        .map((c, i) => (w[i] ? `${w[i]} na ${c.number}` : ""))
        .filter(Boolean)
        .join(" · ");
    return who.length === 1 ? `tudo na ${who[0]}` : `dividido ${who.join(" + ")}`;
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-start gap-2 rounded-xl border border-primary-gold/15 bg-primary-gold/[0.04] px-3 py-2">
        <LuSplit size={15} className="mt-0.5 shrink-0 text-primary-gold/70" />
        <p className="text-[11px] leading-relaxed text-primary-gold/65">
          Cada comanda paga o que é dela. Alguém vai pagar parte de um item de outra comanda? Toque no item para <strong className="text-primary-gold/85">dividir</strong> ou{" "}
          <strong className="text-primary-gold/85">passar</strong> para outra comanda.
        </p>
      </div>

      <div className="flex max-h-[26rem] flex-col gap-2 overflow-y-auto pr-1">
        {groups.map(({ c, i, own, incoming }) => (
          <section key={c.id} aria-label={`Comanda ${c.number}`} className="shrink-0 overflow-hidden rounded-xl border border-primary-gold/15">
            <header className="flex items-center justify-between gap-2 bg-primary-gold/[0.06] px-3 py-2">
              <span className="font-mono text-sm font-bold text-primary-gold">Comanda {c.number}</span>
              <span className="text-xs text-primary-gold/55">
                paga <strong className="text-sm tabular-nums text-primary-gold">{formatBRL(totals[i] ?? 0)}</strong>
              </span>
            </header>
            <ul className="flex flex-col">
              {own.length === 0 && incoming.length === 0 && <li className="px-3 py-2 text-xs text-primary-gold/40">Nada nesta comanda.</li>}
              {own.map((r) => {
                const isOpen = open === r.key;
                const moved = !!moves[r.key];
                const mine = rowShares(r, ids, moves)[i];
                return (
                  <li key={r.key} className="border-t border-primary-gold/[0.07] first:border-t-0">
                    <button
                      ref={(el) => {
                        rowButtons.current[r.key] = el;
                      }}
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => (isOpen ? close(r.key) : setOpen(r.key))}
                      className={`flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left transition-colors hover:bg-primary-gold/[0.05] ${isOpen ? "bg-primary-gold/[0.07]" : ""}`}
                    >
                      <span className="flex min-w-0 flex-1 flex-col leading-tight">
                        <span className={`truncate text-sm ${moved && mine === 0 ? "text-primary-gold/40 line-through" : "text-primary-gold/90"}`}>
                          {r.qty}x {r.label}
                        </span>
                        {moved && <span className="truncate text-[11px] font-semibold text-sky-200/85">{describe(r)}</span>}
                      </span>
                      <span className="flex shrink-0 flex-col items-end leading-tight">
                        <span className="text-sm tabular-nums text-primary-gold/85">{formatBRL(mine)}</span>
                        {moved && mine !== r.netCents && <span className="text-[10px] tabular-nums text-primary-gold/40 line-through">{formatBRL(r.netCents)}</span>}
                      </span>
                      <LuChevronDown size={14} className={`shrink-0 text-primary-gold/40 transition-transform ${isOpen ? "rotate-180" : ""}`} />
                    </button>
                    {isOpen && <Editor row={r} comandas={comandas} moves={moves} onMoves={onMoves} onDone={() => close(r.key)} />}
                  </li>
                );
              })}
              {incoming.map(({ row: r, cents }) => {
                const from = rowOwner(r, ids);
                return (
                  <li key={`in-${r.key}`} className="border-t border-dashed border-sky-200/20">
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(r.key);
                        requestAnimationFrame(() => rowButtons.current[r.key]?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
                      }}
                      className="flex w-full cursor-pointer items-center gap-2 bg-sky-200/[0.04] px-3 py-2 text-left transition-colors hover:bg-sky-200/[0.08]"
                    >
                      <LuArrowRight size={13} className="shrink-0 text-sky-200/70" />
                      <span className="flex min-w-0 flex-1 flex-col leading-tight">
                        <span className="truncate text-sm text-sky-100/90">{r.label}</span>
                        <span className="text-[11px] text-sky-200/65">{from !== null ? `vindo da ${comandas[from]?.number}` : "parte do combo"}</span>
                      </span>
                      <span className="shrink-0 text-sm tabular-nums text-sky-100/90">{formatBRL(cents)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>

      {changed > 0 && (
        <button type="button" onClick={() => onMoves({})} className="flex h-9 cursor-pointer items-center gap-1.5 self-start rounded-lg px-2 text-xs text-primary-gold/55 hover:text-primary-gold">
          <LuRotateCcw size={13} /> Desfazer {changed === 1 ? "a mudança" : `as ${changed} mudanças`} (cada comanda paga o que é dela)
        </button>
      )}
    </div>
  );
}
