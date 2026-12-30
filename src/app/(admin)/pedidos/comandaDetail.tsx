"use client";

/**
 * Uma comanda aberta, por dentro (aba Ao vivo): cada envio com hora, garçom,
 * mesa e itens (com 2+ garçons, um filtro por quem lançou), e a situação de cada impressão (com Reenviar e Cancelar).
 * "Abrir conta" abre o fechamento (quem tem pedidos.fechar).
 */
import { useEffect, useMemo, useState } from "react";
import { LuArrowRightLeft, LuCheck, LuClock, LuPrinter, LuReceiptText, LuRotateCcw, LuTriangleAlert, LuX, LuBan } from "react-icons/lu";
import { useAlert } from "@/contexts/alertProvider";
import { addonLabels, lineTotalCents, liveLines, liveQty, orderTotalCents, unprintedItems, type Comanda, type ComandaOrder, type OrderLine } from "@/pedidos/orders";
import { canCancelJob, type PrintJob, type PrintJobStatus } from "@/pedidos/printJobs";
import { formatBRL } from "@/rental/money";
import LineTagChip from "../lancar/lineTag";
import WaiterFilter from "../lancar/waiterFilter";
import { ordersOf, waiterGroups } from "@/pedidos/whoLaunched";
import CustomerNameField from "./customerNameField";
import type { LineActionMode } from "./lineActionSheet";
import type { LiveServices } from "./liveComandas";

const hour = (ms: number | null) => (ms === null ? "agora" : new Date(ms).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }));

const LOOK: Record<PrintJobStatus, { label: string; cls: string; icon: React.ReactNode }> = {
  pendente: { label: "esperando", cls: "border-primary-gold/20 text-primary-gold/65", icon: <LuClock size={11} /> },
  imprimindo: { label: "imprimindo", cls: "border-sky-400/30 text-sky-300", icon: <LuPrinter size={11} /> },
  impresso: { label: "saiu", cls: "border-emerald-400/30 text-emerald-300", icon: <LuCheck size={11} /> },
  erro: { label: "erro", cls: "border-orange-300/40 text-orange-300", icon: <LuTriangleAlert size={11} /> },
  cancelado: { label: "cancelado", cls: "border-primary-gold/15 text-primary-gold/60", icon: <LuX size={11} /> },
};

function JobChip({ job, services }: { job: PrintJob; services: LiveServices }) {
  const { addAlert } = useAlert();
  const [busy, setBusy] = useState(false);
  const look = LOOK[job.status];
  const run = async (action: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await action();
      addAlert(ok);
    } catch (e) {
      console.error("Erro na impressão:", e);
      addAlert("Não deu certo. Tente de novo.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <span className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] ${look.cls}`} title={job.error || undefined}>
      {look.icon}
      <span className="font-semibold">{job.sector}</span> {look.label}
      {(job.status === "erro" || job.status === "impresso" || job.status === "cancelado") && (
        <button
          type="button"
          disabled={busy}
          onClick={() => run(() => services.resendJob(job), `Reenviado para ${job.sector}.`)}
          className="ml-0.5 flex cursor-pointer items-center gap-0.5 rounded px-1 text-primary-gold/70 hover:bg-primary-gold/10 hover:text-primary-gold disabled:opacity-40"
        >
          <LuRotateCcw size={10} /> Reenviar
        </button>
      )}
      {canCancelJob(job) && (
        <button
          type="button"
          disabled={busy}
          onClick={() => run(() => services.cancelJob(job.id), `Impressão de ${job.sector} cancelada.`)}
          className="ml-0.5 cursor-pointer rounded px-1 text-primary-gold/65 hover:bg-invalid-color/10 hover:text-invalid-color disabled:opacity-40"
        >
          Cancelar
        </button>
      )}
    </span>
  );
}

/** Total do envio com o que ainda vale (o original riscado ao lado, se mudou). */
function OrderTotal({ order }: { order: ComandaOrder }) {
  const live = orderTotalCents(liveLines(order));
  return (
    <span className="font-semibold text-primary-gold/80 tabular-nums">
      {live !== order.totalCents && <span className="mr-1.5 font-normal text-primary-gold/60 line-through">{formatBRL(order.totalCents)}</span>}
      {formatBRL(live)}
    </span>
  );
}

type Props = {
  comanda: Comanda;
  services: LiveServices;
  onCloseBill?: () => void;
  /** Cancelar a comanda inteira (quem pode dar desconto). */
  onCancel?: (orders: ComandaOrder[]) => void;
  /** Cancelar (gerente) ou transferir (quem fecha conta) um item lançado. */
  onLineAction?: (order: ComandaOrder, line: OrderLine, mode: LineActionMode) => void;
  lineActions?: { cancel: boolean; move: boolean };
  /** Mover a comanda para outra conta (o mesmo que arrastar). */
  onMove?: () => void;
  /** Passar todos os itens para outra comanda (quem fecha conta). */
  onMoveAll?: (orders: ComandaOrder[]) => void;
  /** Nome do cliente (Regras → Nome do cliente ligado): pôr, trocar ou tirar. */
  onSaveName?: (name: string) => Promise<unknown>;
};

const actionBtn =
  "flex h-9 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-primary-gold/60 sm:h-7 sm:w-7 transition-colors hover:bg-primary-gold/10 hover:text-primary-gold focus-visible:text-primary-gold focus-visible:outline focus-visible:outline-1 focus-visible:outline-primary-gold/60";

export default function ComandaDetail({ comanda, services, onCloseBill, onCancel, onLineAction, lineActions, onMove, onMoveAll, onSaveName }: Props) {
  const [orders, setOrders] = useState<ComandaOrder[] | null>(null);
  const [jobs, setJobs] = useState<PrintJob[]>([]);
  const [failed, setFailed] = useState(false);
  // Quem lançou: só os envios deste garçom (null = todos)
  const [waiter, setWaiter] = useState<string | null>(null);

  useEffect(
    () =>
      services.subscribeComandaOrders(comanda.id, setOrders, (e) => {
        console.error("Erro ao ler os pedidos da comanda:", e);
        setFailed(true);
      }),
    [comanda.id, services],
  );
  const jobIds = useMemo(() => (orders ?? []).flatMap((o) => o.printJobIds), [orders]);
  const jobKey = jobIds.join(",");
  useEffect(
    () =>
      services.subscribeJobs(jobIds, setJobs, (e) => {
        console.error("Erro ao ler as impressões:", e);
      }),
    // Só quando a lista de ids muda de verdade (jobKey)
    [jobKey, services],
  );

  // Reenvio cria uma impressão nova, que aparece na aba Impressão (aqui fica a original)
  const jobsFor = (o: ComandaOrder) => jobs.filter((j) => o.printJobIds.includes(j.id));

  return (
    <div className="flex flex-col gap-3 border-t border-primary-gold/10 px-3.5 pb-3.5 pt-3">
      {onSaveName && <CustomerNameField name={comanda.customerName} onSave={onSaveName} />}
      {failed ? (
        <p className="text-xs text-orange-300/90">Não deu para carregar os pedidos desta comanda.</p>
      ) : !orders ? (
        <div className="h-16 animate-pulse rounded-lg bg-primary-gold/5" />
      ) : (
        <>
        {waiterGroups(orders).length > 1 && <WaiterFilter orders={orders} value={waiter} onChange={setWaiter} />}
        <ol className="flex flex-col gap-2">
          {ordersOf(orders, waiter).map((o) => (
            <li key={o.id} className="flex flex-col gap-1.5 rounded-lg border border-primary-gold/10 bg-primary-black/30 px-3 py-2">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-[11px] text-primary-gold/65">
                <span>
                  <strong className="text-primary-gold/75">{orders.indexOf(o) + 1}º envio</strong>
                  {o.transfer && <span className="ml-1.5 rounded bg-sky-400/10 px-1.5 py-px font-semibold text-sky-200/85">veio da {o.transfer.fromNumber}</span>} · {hour(o.createdAt)} · mesa {o.table} ·{" "}
                  <strong className="text-primary-gold/85">{o.transfer ? `por ${o.waiterName}` : o.waiterName || "garçom"}</strong>
                </span>
                <OrderTotal order={o} />
              </div>
              <ul className="flex flex-col gap-0.5 text-[13px] text-primary-gold/85">
                {o.items.map((l, k) => {
                  const live = l.tag === "obs" ? l.qty : liveQty(o, l);
                  const gone = l.tag !== "obs" && live === 0;
                  const events = [
                    ...(o.canceled?.[l.key] ?? []).map((e) => ({ ...e, kind: "cancelado" as const })),
                    ...(o.moved?.[l.key] ?? []).map((e) => ({ ...e, kind: "transferido" as const })),
                  ].sort((a, b) => a.at - b.at);
                  const actions = !!onLineAction && l.tag !== "obs" && live > 0 && (lineActions?.cancel || lineActions?.move);
                  return (
                  <li key={l.key || k} className="flex flex-col">
                  <div className="flex items-center justify-between gap-3">
                    <span className={`min-w-0 ${l.tag === "obs" ? "italic text-sky-100/80" : ""} ${gone ? "text-primary-gold/60 line-through decoration-primary-gold/30" : ""}`}>
                      {l.tag === "obs" ? <LineTagChip tag="obs" /> : `${gone ? l.qty : live}x `}
                      {l.name}
                      {l.tag === "avulso" && <LineTagChip tag="avulso" />}
                      {l.kind === "combo" && <span className="text-primary-gold/60"> ({l.parts.map((p) => p.name).join(", ")})</span>}
                      {l.side && <span className="text-primary-gold/70"> · {l.side}</span>}
                  {l.addons.length > 0 && <span className="text-primary-gold/70"> {addonLabels(l).join(" · ")}</span>}
                      {l.notes && <span className="italic text-sky-200/70"> · {l.notes}</span>}
                    </span>
                    <span className="flex shrink-0 items-center gap-1">
                      {actions && lineActions?.move && (
                        <button type="button" onClick={() => onLineAction(o, l, "transferir")} aria-label={`Transferir ${l.name} para outra comanda`} title="Transferir para outra comanda" className={actionBtn}>
                          <LuArrowRightLeft size={13} />
                        </button>
                      )}
                      {actions && lineActions?.cancel && (
                        <button type="button" onClick={() => onLineAction(o, l, "cancelar")} aria-label={`Cancelar ${l.name}`} title="Cancelar item" className={`${actionBtn} hover:!bg-invalid-color/10 hover:!text-invalid-color`}>
                          <LuBan size={13} />
                        </button>
                      )}
                      <span className={`min-w-[4.75rem] text-right text-primary-gold/70 tabular-nums ${gone ? "line-through opacity-60" : ""}`}>{l.tag === "obs" ? "" : formatBRL(lineTotalCents({ ...l, qty: gone ? l.qty : live }))}</span>
                    </span>
                  </div>
                  {events.map((e, j) => (
                    <span key={j} className={`pl-5 text-[11px] ${e.kind === "cancelado" ? "text-invalid-color/75" : "text-sky-200/75"}`}>
                      {e.kind === "cancelado" ? `${e.qty} cancelado${e.qty > 1 ? "s" : ""} · ${e.reason ?? "sem motivo"}` : `${e.qty} transferido${e.qty > 1 ? "s" : ""} para a ${e.toNumber}`} · {e.byName} {hour(e.at)}
                    </span>
                  ))}
                  </li>
                  );
                })}
              </ul>
              {(o.printJobIds.length > 0 || unprintedItems(o.items).length > 0) && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  {jobsFor(o).map((j) => (
                    <JobChip key={j.id} job={j} services={services} />
                  ))}
                  {unprintedItems(o.items).length > 0 && (
                    <span className="rounded-full border border-primary-gold/15 px-2 py-0.5 text-[11px] text-primary-gold/65">sem papel: {unprintedItems(o.items).join(", ")}</span>
                  )}
                </div>
              )}
            </li>
          ))}
        </ol>
        </>
      )}

      {(onCloseBill || onCancel || onMove || onMoveAll) && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {onCancel && orders && (
            <button
              type="button"
              onClick={() => onCancel(orders)}
              className="mr-auto flex h-9 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-xs text-invalid-color/80 transition-colors hover:bg-invalid-color/10 hover:text-invalid-color"
            >
              <LuBan size={13} aria-hidden /> Cancelar comanda
            </button>
          )}
          {onMoveAll && orders && orders.some((o) => o.items.some((l) => l.tag !== "obs" && liveQty(o, l) > 0)) && (
            <button
              type="button"
              onClick={() => onMoveAll(orders)}
              title="Passar todos os itens desta comanda para outra (aberta ou não)"
              className="flex h-9 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-xs text-primary-gold/70 transition-colors hover:bg-primary-gold/10 hover:text-primary-gold"
            >
              <LuArrowRightLeft size={13} aria-hidden /> Passar itens para…
            </button>
          )}
          {onMove && (
            <button
              type="button"
              onClick={onMove}
              aria-keyshortcuts="M"
              title="Juntar com outra conta ou separar (atalho: M na comanda)"
              className="flex h-9 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-xs text-primary-gold/70 transition-colors hover:bg-primary-gold/10 hover:text-primary-gold"
            >
              <LuArrowRightLeft size={13} aria-hidden /> Mover para…
            </button>
          )}
          {onCloseBill && (
            <button
              type="button"
              onClick={onCloseBill}
              className="flex h-10 cursor-pointer items-center gap-1.5 rounded-lg bg-gradient-to-b from-[#f0d382] to-primary-gold px-4 text-sm font-semibold text-primary-black transition hover:brightness-105"
            >
              <LuReceiptText size={15} /> Abrir conta
            </button>
          )}
        </div>
      )}
    </div>
  );
}
