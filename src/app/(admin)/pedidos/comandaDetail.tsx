"use client";

/**
 * Uma comanda aberta, por dentro (aba Ao vivo): cada envio com hora, garçom,
 * mesa e itens, e a situação de cada impressão (com Reenviar e Cancelar).
 * "Fechar conta" abre o fechamento (quem tem pedidos.fechar).
 */
import { useEffect, useMemo, useState } from "react";
import { LuCheck, LuClock, LuPrinter, LuReceiptText, LuRotateCcw, LuTriangleAlert, LuX } from "react-icons/lu";
import { useAlert } from "@/contexts/alertProvider";
import { lineTotalCents, unprintedItems, type Comanda, type ComandaOrder } from "@/pedidos/orders";
import { canCancelJob, type PrintJob, type PrintJobStatus } from "@/pedidos/printJobs";
import { formatBRL } from "@/rental/money";
import LineTagChip from "../lancar/lineTag";
import type { LiveServices } from "./liveComandas";

const hour = (ms: number | null) => (ms === null ? "agora" : new Date(ms).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }));

const LOOK: Record<PrintJobStatus, { label: string; cls: string; icon: React.ReactNode }> = {
  pendente: { label: "esperando", cls: "border-primary-gold/20 text-primary-gold/65", icon: <LuClock size={11} /> },
  imprimindo: { label: "imprimindo", cls: "border-sky-400/30 text-sky-300", icon: <LuPrinter size={11} /> },
  impresso: { label: "saiu", cls: "border-emerald-400/30 text-emerald-300", icon: <LuCheck size={11} /> },
  erro: { label: "erro", cls: "border-orange-300/40 text-orange-300", icon: <LuTriangleAlert size={11} /> },
  cancelado: { label: "cancelado", cls: "border-primary-gold/15 text-primary-gold/40", icon: <LuX size={11} /> },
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
          className="ml-0.5 cursor-pointer rounded px-1 text-primary-gold/50 hover:bg-invalid-color/10 hover:text-invalid-color disabled:opacity-40"
        >
          Cancelar
        </button>
      )}
    </span>
  );
}

type Props = { comanda: Comanda; services: LiveServices; canClose: boolean; onClosed: () => void; onCloseBill?: () => void };

export default function ComandaDetail({ comanda, services, canClose, onClosed, onCloseBill }: Props) {
  const { addAlert } = useAlert();
  const [orders, setOrders] = useState<ComandaOrder[] | null>(null);
  const [jobs, setJobs] = useState<PrintJob[]>([]);
  const [failed, setFailed] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [closing, setClosing] = useState(false);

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
  useEffect(() => {
    if (!confirmClose) return;
    const t = setTimeout(() => setConfirmClose(false), 4000);
    return () => clearTimeout(t);
  }, [confirmClose]);

  // Reenvio cria uma impressão nova, que aparece na aba Impressão (aqui fica a original)
  const jobsFor = (o: ComandaOrder) => jobs.filter((j) => o.printJobIds.includes(j.id));

  async function close() {
    if (!confirmClose) return setConfirmClose(true);
    setClosing(true);
    try {
      await services.closeComandas([comanda]);
      addAlert(`Comanda ${comanda.number} fechada.`);
      onClosed();
    } catch (e) {
      console.error("Erro ao fechar a comanda:", e);
      addAlert("Não foi possível fechar a comanda.");
      setClosing(false);
      setConfirmClose(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 border-t border-primary-gold/10 px-3.5 pb-3.5 pt-3">
      {failed ? (
        <p className="text-xs text-orange-300/90">Não deu para carregar os pedidos desta comanda.</p>
      ) : !orders ? (
        <div className="h-16 animate-pulse rounded-lg bg-primary-gold/5" />
      ) : (
        <ol className="flex flex-col gap-2">
          {orders.map((o, i) => (
            <li key={o.id} className="flex flex-col gap-1.5 rounded-lg border border-primary-gold/10 bg-primary-black/30 px-3 py-2">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-[11px] text-primary-gold/50">
                <span>
                  <strong className="text-primary-gold/75">{i + 1}º envio</strong> · {hour(o.createdAt)} · mesa {o.table} · {o.waiterName || "garçom"}
                </span>
                <span className="font-semibold text-primary-gold/80 tabular-nums">{formatBRL(o.totalCents)}</span>
              </div>
              <ul className="flex flex-col gap-0.5 text-[13px] text-primary-gold/85">
                {o.items.map((l, k) => (
                  <li key={l.key || k} className="flex justify-between gap-3">
                    <span className={`min-w-0 ${l.tag === "obs" ? "italic text-sky-100/80" : ""}`}>
                      {l.tag === "obs" ? <LineTagChip tag="obs" /> : `${l.qty}x `}
                      {l.name}
                      {l.tag === "avulso" && <LineTagChip tag="avulso" />}
                      {l.kind === "combo" && <span className="text-primary-gold/45"> ({l.parts.map((p) => p.name).join(", ")})</span>}
                      {l.side && <span className="text-primary-gold/55"> · {l.side}</span>}
                  {l.addons.length > 0 && <span className="text-primary-gold/55"> {l.addons.map((a) => `+ ${a.label}`).join(" ")}</span>}
                      {l.notes && <span className="italic text-sky-200/70"> · {l.notes}</span>}
                    </span>
                    <span className="shrink-0 text-primary-gold/55 tabular-nums">{l.tag === "obs" ? "" : formatBRL(lineTotalCents(l))}</span>
                  </li>
                ))}
              </ul>
              {(o.printJobIds.length > 0 || unprintedItems(o.items).length > 0) && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  {jobsFor(o).map((j) => (
                    <JobChip key={j.id} job={j} services={services} />
                  ))}
                  {unprintedItems(o.items).length > 0 && (
                    <span className="rounded-full border border-primary-gold/15 px-2 py-0.5 text-[11px] text-primary-gold/50">sem papel: {unprintedItems(o.items).join(", ")}</span>
                  )}
                </div>
              )}
            </li>
          ))}
        </ol>
      )}

      {((canClose && comanda.treino) || onCloseBill) && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {canClose && comanda.treino && (
            <button
              type="button"
              disabled={closing}
              onClick={close}
              className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                confirmClose ? "bg-invalid-color/15 text-invalid-color" : "border border-primary-gold/20 text-primary-gold/65 hover:text-primary-gold"
              }`}
            >
              {closing ? "Fechando…" : confirmClose ? `Confirmar: fechar sem conta a ${comanda.number}` : "Fechar sem conta (treino)"}
            </button>
          )}
          {onCloseBill && (
            <button
              type="button"
              onClick={onCloseBill}
              className="flex h-10 cursor-pointer items-center gap-1.5 rounded-lg bg-gradient-to-b from-[#f0d382] to-primary-gold px-4 text-sm font-semibold text-primary-black transition hover:brightness-105"
            >
              <LuReceiptText size={15} /> Fechar conta
            </button>
          )}
        </div>
      )}
    </div>
  );
}
