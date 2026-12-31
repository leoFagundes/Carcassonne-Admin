"use client";

/**
 * Ao vivo → Mesas: um cartão por mesa, em colunas iguais, na largura toda da
 * tela. Dentro, uma linha por comanda (número, situação, valor), com as que
 * pagam juntas num contorno só. Mesas ligadas por uma conta viram um cartão só.
 * Tocar na linha abre a comanda numa gaveta; segurar arrasta a comanda, a conta
 * (pelo título) ou a mesa inteira (pelo topo do cartão).
 */
import type { ReactNode } from "react";
import { LuArrowRightLeft, LuCake, LuLayers, LuLink, LuLoaderCircle, LuReceiptText, LuUnlink } from "react-icons/lu";
import { idleLabel, idleMinutes } from "@/pedidos/idle";
import { liveValueParts, liveValueText, type LiveValue } from "@/pedidos/liveTotal";
import type { ContaLock } from "@/pedidos/contaLock";
import type { Comanda } from "@/pedidos/orders";
import { groupByMesa, leaveLock, lockText, pendingChanges, pendingFor, type ContaGroup, type MesaGroup, type PendingConta } from "@/pedidos/pendingConta";
import type { TableCluster } from "@/pedidos/tables";
import { isFromPreviousDay } from "@/pedidos/workday";
import { formatBRL } from "@/rental/money";
import { DragDrop, DragGrip, JoinChoice, LockLine, MESA_CARD, NewContaZone, dropClass } from "./liveDrag";
import { since } from "./liveComandas";
import { gridCols, spanCols, useColumns } from "./liveGrid";

type Props = {
  tables: TableCluster<Comanda>[];
  pendings: PendingConta[];
  now: number;
  valueOf: (list: Comanda[]) => LiveValue;
  /** O que já foi recebido (ou dividido) na mesa. */
  splitNote: (c: Comanda, inGroup: boolean) => string | null;
  isIdle: (c: Comanda) => boolean;
  isFresh: (c: Comanda) => boolean;
  isOpen: (id: string) => boolean;
  /** Comanda aberta na gaveta. */
  openId: string | null;
  onOpen: (c: Comanda) => void;
  /** M na comanda: mover para outra conta. */
  onKey: (c: Comanda) => (e: React.KeyboardEvent) => void;
  dragOn: boolean;
  /** Conta presa (item dividido, pagamento): o motivo, e o que mostrar ao tocar nele. */
  lockOf: (p: PendingConta | null) => ContaLock | null;
  onLock: (p: PendingConta) => void;
  /** Abre o fechamento com estas comandas (quem fecha conta). */
  onBill?: (list: Comanda[]) => void;
  /** Contas da mesa. */
  onMesa: (list: Comanda[], tables: number[]) => void;
  onMoveMesa?: (ids: string[]) => void;
  printMesa: (g: MesaGroup<Comanda>) => ReactNode;
  /** Tirar a comanda da conta: `asking` pede o segundo toque (conta impressa). */
  separate: { run: (p: PendingConta, c: Comanda) => void; asking: string | null; busy: string | null; ready: boolean };
};

/** Largura mínima do cartão e o espaço entre eles (px). */
const MIN = 344;
const GAP = 14;
/** Mesa com mais comandas que isto ocupa duas colunas (as linhas ficam em duas também). */
const TALL = 6;

/** "1, 2, 12 e 42". */
const mesaList = (ts: number[]) => (ts.length > 1 ? `${ts.slice(0, -1).join(", ")} e ${ts[ts.length - 1]}` : String(ts[0]));

const action = "flex h-10 flex-auto cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-[13px] font-semibold transition-colors";

export default function LiveMesas({ tables, pendings, now, valueOf, splitNote, isIdle, isFresh, isOpen, openId, onOpen, onKey, dragOn, lockOf, onLock, onBill, onMesa, onMoveMesa, printMesa, separate }: Props) {
  const [area, cols] = useColumns(MIN, GAP, 1);

  const line = (c: Comanda, showTable: boolean, boxed = false) => {
    const pend = pendingFor(pendings, c.id);
    const changed = !!pend && pendingChanges(pend, [c]).length > 0;
    const idle = isIdle(c);
    const fresh = isFresh(c);
    const value = valueOf([c]);
    // Numa conta com outras (mesmo de outra mesa): o separar fica no fim da linha
    const canSep = !!onBill && !!pend && pend.comandaIds.some((id) => id !== c.id && isOpen(id));
    const asking = separate.asking === c.id;
    const atTable = splitNote(c, boxed);
    const [text, color, dot] = fresh
      ? ["Chegou pedido", "font-semibold text-emerald-200", "bg-emerald-300"]
      : changed
        ? ["Pedido novo após a conta", "font-semibold text-orange-200", "bg-orange-300"]
        : atTable
          ? [atTable, "font-semibold text-violet-200", "bg-violet-300"]
        : idle
          ? [`Parada há ${idleLabel(idleMinutes(c, now))}`, "font-semibold text-orange-200", "bg-orange-300"]
          : !boxed && lockOf(pend)
            ? [lockOf(pend)!.short, "font-semibold text-orange-200", "bg-orange-300"]
          : pend && !boxed
            ? pend.printedAt === null
              ? ["Conta em montagem", "font-semibold text-sky-200", "bg-sky-300"]
              : ["Conta impressa", "font-semibold text-amber-200", "bg-amber-300"]
            : [c.orderCount === 0 ? "Sem pedido ainda" : `${since(c.lastOrderAt, now)}${c.lastWaiterName ? ` · ${c.lastWaiterName}` : ""}`, "text-primary-gold/65", ""];
    return (
      <DragDrop key={c.id} item={{ kind: "comanda", id: c.id }} target={{ kind: "comanda", id: c.id }} only={boxed ? pend?.comandaIds : undefined}>
        {(d) => (
          <li ref={d.drop.ref} className={`relative flex min-w-0 items-stretch rounded-lg ${fresh ? "bg-emerald-400/10 " : ""}${d.isDragging ? "opacity-40" : ""} ${dropClass(d.drop)}`}>
            <button
              ref={d.ref}
              {...d.handlers}
              type="button"
              aria-haspopup="dialog"
              aria-expanded={openId === c.id}
              aria-keyshortcuts={dragOn ? "M" : undefined}
              onClick={() => onOpen(c)}
              onKeyDown={onKey(c)}
              className={`${d.dragClass} flex min-h-[3.25rem] min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-primary-gold/[0.07] focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-gold/70`}
            >
              <span className="flex min-w-[3.25rem] shrink-0 items-center gap-1 font-mono text-lg font-bold leading-none text-primary-gold tabular-nums">
                {c.number}
                {c.aniversariante && <LuCake size={13} className="text-pink-300" aria-label="aniversariante" />}
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-xs leading-tight">
                {(showTable || c.customerName) && (
                  <span className="truncate font-semibold text-primary-gold/85">
                    {showTable && `mesa ${c.table}`}
                    {showTable && c.customerName && " · "}
                    {c.customerName}
                  </span>
                )}
                <span className={`flex min-w-0 items-center gap-1.5 ${color}`} title={text}>
                  {dot && <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dot}`} aria-hidden />}
                  <span className="truncate">{text}</span>
                </span>
              </span>
              <span className="flex shrink-0 flex-col items-end leading-tight" title={liveValueParts(value) || undefined}>
                <span className="text-[15px] font-bold text-primary-gold tabular-nums">{formatBRL(value.cents)}</span>
                {value.kind === "entrada" && <span className="text-[11px] text-primary-gold/60">entrada</span>}
              </span>
            </button>
            {canSep && pend && (
              <button
                type="button"
                onClick={() => separate.run(pend, c)}
                disabled={!!leaveLock(pend, c.id) || !!separate.busy || !separate.ready}
                title={leaveLock(pend, c.id) ?? (asking ? "A conta impressa volta para montagem. Toque de novo para separar" : `Tirar a ${c.number} desta conta`)}
                aria-label={asking ? `Separar a comanda ${c.number}? A conta impressa volta para montagem` : `Separar a comanda ${c.number} da conta`}
                className={`my-1 flex shrink-0 cursor-pointer items-center justify-center gap-1 rounded-lg text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                  asking ? "bg-orange-300/20 px-2.5 text-orange-100" : "w-10 text-primary-gold/60 hover:bg-primary-gold/10 hover:text-primary-gold"
                }`}
              >
                {separate.busy === c.id ? <LuLoaderCircle size={15} className="animate-spin" aria-hidden /> : <LuUnlink size={15} aria-hidden />}
                {asking && "Separar?"}
              </button>
            )}
            {asking && (
              <span className="pointer-events-none absolute right-0 top-full z-10 whitespace-nowrap rounded-md bg-[#3a2616] px-2 py-1 text-[11px] font-semibold text-orange-100 shadow-lg">A conta impressa volta para montagem</span>
            )}
          </li>
        )}
      </DragDrop>
    );
  };

  /** Uma conta: contorno, título (por onde se arrasta a conta) e as linhas dela. */
  const conta = (g: ContaGroup<Comanda>, showTable: boolean, twoCols: boolean, n?: number) => {
    const p = g.pending;
    const many = g.comandas.length > 1;
    const lock = lockOf(p);
    const draft = p.printedAt === null;
    return (
      <DragDrop key={p.id} item={many ? { kind: "conta", pendingId: p.id } : undefined} target={{ kind: "conta", pendingId: p.id }}>
        {(d) => (
          <div ref={d.drop.ref} className={`relative rounded-xl border border-dashed ${draft ? "border-sky-300/40" : "border-amber-300/45"} ${d.isDragging ? "opacity-40" : ""} ${dropClass(d.drop)}`}>
            <div
              ref={d.ref}
              {...d.handlers}
              title={d.handlers && !lockText(p) ? "Segure aqui para mover as comandas juntas" : undefined}
              className={`${d.dragClass} flex items-center gap-2 px-2 pb-0.5 pt-2 text-xs ${d.handlers ? "cursor-grab" : ""}`}
            >
              {n !== undefined ? (
                <span className="flex h-5 min-w-5 items-center justify-center rounded bg-primary-gold px-1 text-[11px] font-bold text-primary-black tabular-nums">{n}</span>
              ) : (
                <LuLink size={13} className={draft ? "text-sky-200" : "text-amber-200"} aria-hidden />
              )}
              <span className={`font-semibold ${draft ? "text-sky-100" : "text-amber-100"}`}>{n !== undefined ? `Conta ${n}` : "Conta junta"}</span>
              <span className="ml-auto text-primary-gold/75 tabular-nums">
                {!draft && "impressa"}
                {!draft && many && " · "}
                {many && liveValueText(valueOf(g.comandas))}
              </span>
            </div>
            <ul className={`grid px-0.5 pb-0.5 ${twoCols && many ? "sm:grid-cols-2 sm:gap-x-3" : ""}`}>{g.comandas.map((c) => line(c, showTable, true))}</ul>
            {lock && (
              <div className="px-1.5 pb-1.5 pt-1">
                <LockLine lock={lock} onClick={() => onLock(p)} />
              </div>
            )}
            <JoinChoice pendingId={p.id} ids={p.comandaIds} name={n !== undefined ? `Conta ${n}` : "conta"} joinOnly={n !== undefined} compact={!many} />
          </div>
        )}
      </DragDrop>
    );
  };

  const card = (t: TableCluster<Comanda>) => {
    const joined = t.tables.length > 1;
    const old = t.comandas.some((c) => isFromPreviousDay(c, now));
    const parts = groupByMesa(t.comandas, pendings);
    const solos = parts.filter((p): p is Comanda => "id" in p);
    const boxes = parts.filter((p): p is ContaGroup<Comanda> | MesaGroup<Comanda> => !("id" in p));
    // A mesa toda já separada em contas: o botão abre o Fechar conta com todas
    const whole = parts.length === 1 && "contas" in parts[0] ? parts[0] : null;
    const value = valueOf(t.comandas);
    // Comanda só entregue não conta como pedido
    const ordered = t.comandas.filter((c) => c.orderCount > 0);
    const span = Math.min(cols, t.comandas.length > TALL ? 2 : 1);
    const twoCols = span > 1;
    const ref = { kind: "mesa" as const, table: t.table, ids: t.allIds, ...(joined ? { tables: t.tables } : {}) };
    return (
      <DragDrop key={`${t.tables.join("+")}:${t.allIds[0]}`} item={ref} target={ref}>
        {(dm) => (
          <li
            ref={dm.drop.ref}
            {...MESA_CARD}
            style={spanCols(span)}
            className={`relative flex min-w-0 flex-col rounded-2xl border ${t.comandas.some(isFresh) ? "live-fresh " : ""}${dm.isDragging ? "opacity-40" : ""} ${dropClass(dm.drop)} ${
              old ? "border-orange-300/45 bg-orange-300/[0.04]" : joined ? "border-primary-gold/45 bg-primary-gold/[0.05]" : "border-primary-gold/15 bg-secondary-black/60"
            }`}
          >
            {/* Segurar o topo do cartão arrasta a mesa inteira */}
            <div
              ref={dm.ref}
              {...dm.handlers}
              className={`${dm.dragClass} ${dragOn ? "cursor-grab active:cursor-grabbing" : ""} flex items-center justify-between gap-3 border-b border-primary-gold/10 py-3 pr-4 ${dragOn ? "pl-2" : "pl-4"}`}
            >
              <span className="flex min-w-0 items-center gap-1.5">
                {dragOn && <DragGrip label={`Segure e arraste para juntar ${joined ? "estas mesas" : "esta mesa"} com outra`} />}
                <span className="flex min-w-0 flex-col leading-none">
                  <span className="text-xs text-primary-gold/65">{joined ? "Mesas juntas" : "Mesa"}</span>
                  <span className="mt-1 flex flex-wrap items-center gap-x-1.5 font-mono text-3xl font-bold leading-none text-primary-gold tabular-nums" aria-label={joined ? `Mesas ${mesaList(t.tables)}` : undefined}>
                    {t.tables.map((n, i) => (
                      <span key={n} className="flex items-center gap-1.5">
                        {i > 0 && <LuLink size={14} className="text-primary-gold/70" aria-hidden />}
                        {n}
                      </span>
                    ))}
                  </span>
                </span>
              </span>
              <span className="shrink-0 text-right leading-tight" title={liveValueParts(value) || undefined}>
                <span className="block whitespace-nowrap text-xl font-bold text-primary-gold tabular-nums">{formatBRL(value.cents)}</span>
                <span className="block whitespace-nowrap text-xs text-primary-gold/65">
                  {t.comandas.length} {t.comandas.length === 1 ? "comanda" : "comandas"} · {ordered.length ? since(Math.max(...ordered.map((c) => c.lastOrderAt ?? now)), now) : "sem pedido"}
                </span>
              </span>
            </div>

            <div role="group" className="flex flex-1 flex-col gap-2 p-2" aria-label={joined ? `Comandas das mesas ${mesaList(t.tables)}` : `Comandas da mesa ${t.table}`}>
              {boxes.map((part) =>
                "contas" in part ? (
                  <DragDrop key={`mesa-${part.grupo}`} target={{ kind: "nova", grupo: part.grupo }}>
                    {(dg) => (
                      <div ref={dg.drop.ref} className={`flex flex-col gap-2 rounded-xl ${dg.drop.isOver ? dropClass(dg.drop) : ""}`}>
                        <span className="flex items-center gap-1.5 px-2 pt-1 text-xs font-semibold text-primary-gold/80">
                          <LuLayers size={13} aria-hidden /> Grupo · {part.contas.length} contas
                        </span>
                        <div className={`grid gap-2 ${twoCols ? "sm:grid-cols-2" : ""}`}>{part.contas.map((k) => conta({ pending: k.pending, comandas: k.comandas }, joined, false, k.n))}</div>
                        {dragOn && <NewContaZone target={{ kind: "nova", grupo: part.grupo }} />}
                      </div>
                    )}
                  </DragDrop>
                ) : (
                  <div key={`conta-${part.pending.id}`} className="flex flex-col gap-2">
                    {conta(part, joined, twoCols)}
                    {dragOn && <NewContaZone target={{ kind: "sub", pendingId: part.pending.id }} from={part.pending.comandaIds} />}
                  </div>
                ),
              )}
              {solos.length > 0 && <ul className={`grid px-0.5 ${twoCols ? "sm:grid-cols-2 sm:gap-x-3" : ""}`}>{solos.map((c) => line(c, joined))}</ul>}
              {old && <p className="px-2 pb-1 text-xs text-orange-200">Tem comanda de outro dia: fechar antes de lançar de novo.</p>}
            </div>

            {onBill && (
              <div className="flex flex-wrap gap-2 border-t border-primary-gold/10 p-2.5 [&>button]:h-10 [&>button]:flex-auto">
                {onMoveMesa && (
                  <button
                    type="button"
                    onClick={() => onMoveMesa(t.allIds)}
                    aria-label={joined ? `Mudar as mesas ${mesaList(t.tables)} de lugar` : `Mudar a mesa ${t.table} de lugar`}
                    title="Todas as comandas daqui passam para outra mesa"
                    className={`${action} border-primary-gold/15 text-primary-gold/75 hover:border-primary-gold/60 hover:text-primary-gold`}
                  >
                    <LuArrowRightLeft size={14} aria-hidden /> Mudar
                  </button>
                )}
                {whole && printMesa(whole)}
                <button type="button" onClick={() => (whole ? onBill(t.comandas) : onMesa(t.comandas, t.tables))} className={`${action} border-primary-gold/40 text-primary-gold hover:border-primary-gold hover:bg-primary-gold/10`}>
                  <LuReceiptText size={14} aria-hidden /> {whole ? `Abrir as ${whole.contas.length} contas` : t.comandas.length === 1 ? `Abrir conta da ${t.comandas[0].number}` : `Contas ${joined ? "das mesas" : "da mesa"}`}
                </button>
              </div>
            )}
          </li>
        )}
      </DragDrop>
    );
  };

  return (
    <div ref={area}>
      <ul className="grid grid-flow-row-dense gap-3.5" style={gridCols(cols)} aria-label="Mesas com comanda aberta">
        {tables.map(card)}
      </ul>
    </div>
  );
}
