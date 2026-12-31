"use client";

/**
 * Ao vivo → Blocos: todas as comandas à vista, em colunas iguais, na largura
 * toda da tela. Primeiro as contas juntas e os grupos (um contorno em volta dos
 * blocos), depois as comandas sozinhas, sempre em ordem de número: cada uma fica
 * no mesmo lugar enquanto a noite anda. Cada bloco traz só o que se procura de
 * longe. Tocar abre a comanda numa gaveta; arrastar funciona como na Lista.
 */
import type { ReactNode } from "react";
import { LuCake, LuLayers, LuLink, LuReceiptText } from "react-icons/lu";
import { idleLabel, idleMinutes } from "@/pedidos/idle";
import { liveValueParts, liveValueText, type LiveValue } from "@/pedidos/liveTotal";
import type { ContaLock } from "@/pedidos/contaLock";
import type { Comanda } from "@/pedidos/orders";
import { groupByMesa, lockText, pendingChanges, pendingFor, type ContaGroup, type MesaGroup, type PendingConta } from "@/pedidos/pendingConta";
import { dayLabel } from "@/pedidos/workday";
import { formatBRL } from "@/rental/money";
import { DragDrop, JoinChoice, LockLine, NewContaZone, dropClass } from "./liveDrag";
import { PartTitle, gridCols, spanCols, useColumns } from "./liveGrid";
import { since } from "./liveComandas";

type Props = {
  older: { date: string; comandas: Comanda[] }[];
  today: Comanda[];
  pendings: PendingConta[];
  now: number;
  valueOf: (list: Comanda[]) => LiveValue;
  /** O que já foi recebido (ou dividido) na mesa. */
  splitNote: (c: Comanda, inGroup: boolean) => string | null;
  isIdle: (c: Comanda) => boolean;
  isFresh: (c: Comanda) => boolean;
  /** Comanda aberta na gaveta. */
  openId: string | null;
  onOpen: (c: Comanda) => void;
  /** M na comanda: mover para outra conta. */
  onKey: (c: Comanda) => (e: React.KeyboardEvent) => void;
  dragOn: boolean;
  /** Conta presa (item dividido, pagamento): o motivo, e o que mostrar ao tocar nele. */
  lockOf: (p: PendingConta | null) => ContaLock | null;
  onLock: (p: PendingConta) => void;
  /** Abre o fechamento (quem fecha conta). */
  onBill?: (list: Comanda[]) => void;
  organize: (list: Comanda[]) => ReactNode;
  printMesa: (g: MesaGroup<Comanda>) => ReactNode;
};

/** Largura mínima de um bloco e o espaço entre eles (px). No celular, dois por linha. */
const MIN = 172;
const GAP = 10;
const grid = "grid gap-2.5";
/** Botões no pé da conta e do grupo: dividem a largura e ficam todos na mesma altura. */
const foot = "flex flex-wrap gap-2 [&>button]:h-10 [&>button]:flex-auto [&>button]:justify-center";
const comandasOf = (g: ContaGroup<Comanda> | MesaGroup<Comanda>) => ("contas" in g ? g.contas.flatMap((k) => k.comandas) : g.comandas);
const first = (list: Comanda[]) => Math.min(...list.map((c) => c.number));

export default function LiveBlocks({ older, today, pendings, now, valueOf, splitNote, isIdle, isFresh, openId, onOpen, onKey, dragOn, lockOf, onLock, onBill, organize, printMesa }: Props) {
  const [area, cols] = useColumns(MIN, GAP, 2);
  const block = (c: Comanda, inGroup = false) => {
    const pend = pendingFor(pendings, c.id);
    const changed = !!pend && pendingChanges(pend, [c]).length > 0;
    const idle = isIdle(c);
    const fresh = isFresh(c);
    const value = valueOf([c]);
    const lock = inGroup ? null : lockOf(pend);
    const atTable = splitNote(c, inGroup);
    // Uma situação por bloco: a mais importante agora (cor do ponto, cor do texto)
    const state: [string, string, string] | null = fresh
      ? ["Chegou pedido", "bg-emerald-300", "text-emerald-200"]
      : changed
        ? ["Pedido novo após a conta", "bg-orange-300", "text-orange-200"]
        : atTable
          ? [atTable, "bg-violet-300", "text-violet-200"]
        : idle
          ? [`Parada há ${idleLabel(idleMinutes(c, now))}`, "bg-orange-300", "text-orange-200"]
          : lock
            ? [lock.short, "bg-orange-300", "text-orange-200"]
          : pend && !inGroup
            ? pend.printedAt === null
              ? ["Conta em montagem", "bg-sky-300", "text-sky-200"]
              : ["Conta impressa", "bg-amber-300", "text-amber-200"]
            : null;
    // Contorno colorido só para o que pede atenção: o resto fica igual, para o olho achar o número
    const border = fresh ? "border-emerald-300/70" : idle || changed ? "border-orange-300/50" : "border-primary-gold/15";
    return (
      <DragDrop key={c.id} item={{ kind: "comanda", id: c.id }} target={{ kind: "comanda", id: c.id }} only={inGroup ? pend?.comandaIds : undefined}>
        {(d) => (
          <li ref={d.drop.ref} className={`relative flex min-w-0 rounded-xl ${fresh ? "live-fresh " : ""}${d.isDragging ? "opacity-40" : ""} ${dropClass(d.drop)}`}>
            <button
              ref={d.ref}
              {...d.handlers}
              type="button"
              aria-haspopup="dialog"
              aria-expanded={openId === c.id}
              aria-keyshortcuts={dragOn ? "M" : undefined}
              onClick={() => onOpen(c)}
              onKeyDown={onKey(c)}
              className={`${d.dragClass} flex min-h-[8.75rem] w-full min-w-0 cursor-pointer flex-col rounded-xl border bg-secondary-black/60 text-left transition-colors hover:border-primary-gold/45 hover:bg-primary-gold/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-gold/70 ${border}`}
            >
              <span className="flex items-start justify-between gap-1 px-3 pt-3">
                <span className="flex items-center gap-1 font-mono text-[1.625rem] font-bold leading-none text-primary-gold tabular-nums">
                  {c.number}
                  {c.aniversariante && <LuCake size={14} className="text-pink-300" aria-label="aniversariante" />}
                </span>
                <span className="flex shrink-0 flex-col items-end leading-none text-primary-gold">
                  <span className="text-[11px] text-primary-gold/60">mesa</span>
                  <span className="mt-0.5 text-lg font-bold leading-none tabular-nums">{c.table}</span>
                </span>
              </span>
              <span className="mt-1 h-4 truncate px-3 text-xs font-semibold leading-4 text-primary-gold/85" title={c.customerName || undefined}>
                {c.customerName}
              </span>
              <span className="mt-auto flex flex-wrap items-baseline gap-x-1.5 px-3 pt-1.5" title={liveValueParts(value) || undefined}>
                <span className="text-lg font-bold leading-tight text-primary-gold tabular-nums">{formatBRL(value.cents)}</span>
                {value.kind === "entrada" && <span className="text-xs text-primary-gold/60">entrada</span>}
              </span>
              <span className={`mt-2 flex min-w-0 items-center gap-1.5 border-t border-primary-gold/10 px-3 py-2 text-xs leading-tight ${state ? `font-semibold ${state[2]}` : "text-primary-gold/65"}`} title={state?.[0]}>
                {state && <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${state[1]}`} aria-hidden />}
                <span className="truncate">{state?.[0] ?? (c.orderCount === 0 ? "Sem pedido ainda" : `${since(c.lastOrderAt, now)}${c.lastWaiterName ? ` · ${c.lastWaiterName}` : ""}`)}</span>
              </span>
            </button>
          </li>
        )}
      </DragDrop>
    );
  };

  const billButton = (list: Comanda[], text: string, main = true, icon = true) =>
    onBill && (
      <button
        type="button"
        onClick={() => onBill(list)}
        className={`flex h-9 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-xs ${
          main ? "bg-primary-gold font-bold text-primary-black transition hover:brightness-105" : "border border-primary-gold/35 font-semibold text-primary-gold/85 transition-colors hover:border-primary-gold hover:text-primary-gold"
        }`}
      >
        {icon && <LuReceiptText size={14} aria-hidden />} {text}
      </button>
    );

  /** `even`: outra conta do grupo tem a linha do cadeado; os blocos ficam todos da mesma altura. */
  const contaBox = (g: ContaGroup<Comanda>, max: number, n?: number, even = false) => {
    const span = Math.min(max, g.comandas.length);
    const p = g.pending;
    const draft = p.printedAt === null;
    const inMesa = n !== undefined;
    const lock = lockOf(p);
    return (
      <DragDrop key={`conta-${p.id}`} item={g.comandas.length > 1 ? { kind: "conta", pendingId: p.id } : undefined} target={{ kind: "conta", pendingId: p.id }}>
        {(d) => (
          <li ref={d.drop.ref} style={spanCols(span)} className={`relative min-w-0 rounded-2xl ${d.isDragging ? "opacity-40" : ""}`}>
            <section
              aria-label={`${inMesa ? `Conta ${n}` : "Conta junta"}: comandas ${g.comandas.map((c) => c.number).join(", ")}`}
              className={`relative flex h-full flex-col gap-2 rounded-2xl border border-dashed p-2 ${dropClass(d.drop)} ${draft ? "border-sky-300/40 bg-sky-300/[0.03]" : "border-amber-300/45 bg-amber-300/[0.03]"}`}
            >
              <div className="flex items-center justify-between gap-2 pl-1">
                <span
                  ref={d.ref}
                  {...d.handlers}
                  title={d.handlers && !lockText(p) ? "Segure aqui para mover as comandas juntas" : undefined}
                  className={`${d.dragClass} flex min-w-0 items-center gap-2 ${d.handlers ? "cursor-grab" : ""}`}
                >
                  {inMesa ? (
                    <span className="flex h-7 min-w-7 items-center justify-center rounded-md bg-primary-gold px-1 text-sm font-bold text-primary-black tabular-nums">{n}</span>
                  ) : (
                    <LuLink size={16} className={draft ? "text-sky-200" : "text-amber-200"} aria-hidden />
                  )}
                  <span className="flex min-w-0 flex-col leading-tight">
                    {(!inMesa || span > 1) && <span className={`text-sm font-semibold ${draft ? "text-sky-100" : "text-amber-100"}`}>{inMesa ? `Conta ${n}` : "Conta junta"}</span>}
                    {(span > 1 || !draft) && (
                      <span className="text-xs text-primary-gold/75 tabular-nums">
                        {span > 1 && liveValueText(valueOf(g.comandas))}
                        {!draft && `${span > 1 ? " · " : ""}impressa`}
                      </span>
                    )}
                  </span>
                </span>
                {inMesa && billButton(g.comandas, "Abrir", false, span > 1)}
              </div>
              <ul className={`${grid} ${even && !lock ? "content-start" : ""} flex-1`} style={gridCols(span)}>{g.comandas.map((c) => block(c, true))}</ul>
              {lock && <LockLine lock={lock} onClick={() => onLock(p)} />}
              {!inMesa && onBill && (
                <div className={foot}>
                  {organize(g.comandas)}
                  {billButton(g.comandas, "Abrir conta")}
                </div>
              )}
              {dragOn && !inMesa && <NewContaZone target={{ kind: "sub", pendingId: p.id }} from={p.comandaIds} />}
              <JoinChoice pendingId={p.id} ids={p.comandaIds} name={`Conta ${n}`} joinOnly={inMesa} />
            </section>
          </li>
        )}
      </DragDrop>
    );
  };

  const mesaBox = (g: MesaGroup<Comanda>, max: number) => {
    const all = g.contas.flatMap((k) => k.comandas);
    const span = Math.min(max, all.length);
    const tables = [...new Set(all.map((c) => c.table))].sort((a, b) => a - b);
    const where = tables.length > 1 ? `mesas ${tables.join(" + ")}` : `mesa ${tables[0]}`;
    return (
      <DragDrop key={`mesa-${g.grupo}`} target={{ kind: "nova", grupo: g.grupo }}>
        {(d) => (
          <li ref={d.drop.ref} style={spanCols(span)} className="min-w-0 rounded-2xl">
            <section aria-label={`Grupo da ${where}: ${g.contas.length} contas`} className={`flex h-full flex-col gap-2 rounded-2xl border border-primary-gold/35 bg-primary-gold/[0.03] p-2 ${d.drop.isOver ? dropClass(d.drop) : ""}`}>
              <div className="flex items-center justify-between gap-2 pl-1">
                <span className="flex min-w-0 items-center gap-2">
                  <LuLayers size={16} className="shrink-0 text-primary-gold" aria-hidden />
                  <span className="flex min-w-0 flex-col leading-tight">
                    <span className="text-sm font-semibold text-primary-gold">Grupo · {where}</span>
                    <span className="text-xs text-primary-gold/75 tabular-nums">
                      {g.contas.length} contas · {liveValueText(valueOf(all))}
                    </span>
                  </span>
                </span>
              </div>
              <ul className={`${grid} flex-1`} style={gridCols(span)}>{g.contas.map((k) => contaBox({ pending: k.pending, comandas: k.comandas }, span, k.n, g.contas.some((x) => !!lockOf(x.pending))))}</ul>
              {onBill && (
                <div className={foot}>
                  {organize(all)}
                  {printMesa(g)}
                  {billButton(all, `Abrir as ${g.contas.length} contas`)}
                </div>
              )}
              {dragOn && <NewContaZone target={{ kind: "nova", grupo: g.grupo }} />}
            </section>
          </li>
        )}
      </DragDrop>
    );
  };

  /** As contas juntas e os grupos primeiro; depois as sozinhas. Tudo em ordem de número. */
  const parts = (list: Comanda[]) => {
    const all = groupByMesa([...list].sort((a, b) => a.number - b.number), pendings);
    const joined = all.filter((x): x is ContaGroup<Comanda> | MesaGroup<Comanda> => !("id" in x)).sort((a, b) => first(comandasOf(a)) - first(comandasOf(b)));
    const solos = all.filter((x): x is Comanda => "id" in x);
    return (
      <>
        {joined.length > 0 && (
          <section className="flex flex-col gap-2">
            <PartTitle count={joined.length}>Contas juntas e grupos</PartTitle>
            <ul className={`${grid} grid-flow-row-dense`} style={gridCols(cols)}>
              {joined.map((x) => ("contas" in x ? mesaBox(x, cols) : contaBox(x, cols)))}
            </ul>
          </section>
        )}
        {solos.length > 0 && (
          <section className="flex flex-col gap-2">
            {joined.length > 0 && <PartTitle count={solos.length}>Comandas sozinhas</PartTitle>}
            <ul className={`${grid} auto-rows-fr`} style={gridCols(cols)}>
              {solos.map((c) => block(c))}
            </ul>
          </section>
        )}
      </>
    );
  };

  return (
    <div ref={area} className="flex flex-col gap-5">
      {older.map((g) => (
        <section key={g.date} className="flex flex-col gap-3 rounded-2xl border border-orange-300/35 bg-orange-300/[0.04] p-2.5">
          <p className="px-1 text-sm text-orange-200">
            <strong className="capitalize">{dayLabel(g.date)}</strong>: {g.comandas.length === 1 ? "1 comanda ainda aberta" : `${g.comandas.length} comandas ainda abertas`}. O mesmo número não recebe pedido até fechar.
          </p>
          {parts(g.comandas)}
        </section>
      ))}
      {today.length > 0 && parts(today)}
    </div>
  );
}
