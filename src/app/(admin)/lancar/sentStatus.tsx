"use client";

/**
 * Depois de enviar: a situação de cada impressora (esperando, saiu, erro), ao vivo.
 */
import { useEffect, useState } from "react";
import { LuCheck, LuClock, LuPrinter, LuTriangleAlert, LuX } from "react-icons/lu";
import type { PrintJob, PrintJobStatus } from "@/pedidos/printJobs";
import { formatBRL } from "@/rental/money";
import { subscribeJobs } from "@/services/repositories/ComandaRepository";

/** `unprinted`: o que ficou sem papel ("Não imprimir"), ex.: ["2x Coca"]. */
/** printWarning: setor do pedido sem imprimir agora (programa desligado, impressora fora). */
export type SentOrder = { number: number; table: number; totalCents: number; printJobIds: string[]; unprinted: string[]; printWarning?: string | null; /** Mesa: "mesa 42 · comandas 1001, 1002" no lugar de "comanda 1001 · mesa 42". */ label?: string };

const LOOK: Record<PrintJobStatus, { label: string; cls: string; icon: React.ReactNode }> = {
  pendente: { label: "esperando", cls: "text-primary-gold/60", icon: <LuClock size={12} /> },
  imprimindo: { label: "imprimindo", cls: "text-sky-300", icon: <LuPrinter size={12} /> },
  impresso: { label: "saiu", cls: "text-emerald-300", icon: <LuCheck size={12} /> },
  erro: { label: "erro, tentando de novo", cls: "text-orange-300", icon: <LuTriangleAlert size={12} /> },
  cancelado: { label: "cancelado", cls: "text-primary-gold/60", icon: <LuX size={12} /> },
};

export default function SentStatus({ sent, onClose }: { sent: SentOrder; onClose: () => void }) {
  const [jobs, setJobs] = useState<PrintJob[] | null>(null);

  useEffect(
    () =>
      subscribeJobs(sent.printJobIds, setJobs, (e) => {
        console.error("Erro ao acompanhar a impressão:", e);
        setJobs([]);
      }),
    [sent.printJobIds],
  );

  return (
    <div role="status" className="flex flex-col gap-2 rounded-xl border border-emerald-400/25 bg-emerald-400/[0.05] px-3 py-2.5">
      <div className="flex items-center gap-2">
        <LuCheck size={15} className="shrink-0 text-emerald-300" />
        <span className="min-w-0 flex-1 text-sm text-primary-gold/90">
          Enviado:{" "}
          {sent.label ? (
            <strong>{sent.label}</strong>
          ) : (
            <>
              comanda <strong>{sent.number}</strong> · mesa {sent.table}
            </>
          )}{" "}
          · {formatBRL(sent.totalCents)}
        </span>
        <button type="button" onClick={onClose} aria-label="Fechar aviso" className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-primary-gold/60 hover:text-primary-gold">
          <LuX size={14} />
        </button>
      </div>
      {sent.printJobIds.length === 0 ? (
        <span className="pl-6 text-[11px] text-primary-gold/65">Nada para imprimir neste pedido{sent.unprinted.length ? `: o garçom pega (${sent.unprinted.join(", ")})` : "."}</span>
      ) : (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 pl-6">
          {(jobs ?? []).map((job) => {
            const look = LOOK[job.status];
            return (
              <li key={job.id} className={`flex items-center gap-1 text-xs ${look.cls}`}>
                {look.icon}
                <span className="font-semibold">{job.sector}</span>: {look.label}
              </li>
            );
          })}
          {jobs === null && <li className="text-xs text-primary-gold/60">Conferindo a impressão…</li>}
        </ul>
      )}
      {sent.printJobIds.length > 0 && sent.printWarning && (
        <span className="flex items-start gap-1.5 pl-6 text-xs text-orange-200">
          <LuTriangleAlert size={13} className="mt-0.5 shrink-0 text-orange-300" />
          {sent.printWarning}
        </span>
      )}
      {sent.printJobIds.length > 0 && sent.unprinted.length > 0 && <span className="pl-6 text-[11px] text-primary-gold/65">Sem papel, o garçom pega: {sent.unprinted.join(", ")}</span>}
    </div>
  );
}
