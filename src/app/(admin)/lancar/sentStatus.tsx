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
  pendente: { label: "esperando", cls: "border-primary-gold/25 text-primary-gold/80", icon: <LuClock size={13} /> },
  imprimindo: { label: "imprimindo", cls: "border-sky-300/35 bg-sky-300/[0.07] text-sky-200", icon: <LuPrinter size={13} /> },
  impresso: { label: "saiu", cls: "border-emerald-300/35 bg-emerald-300/[0.07] text-emerald-200", icon: <LuCheck size={13} /> },
  erro: { label: "erro, tentando de novo", cls: "border-orange-300/40 bg-orange-300/10 text-orange-200", icon: <LuTriangleAlert size={13} /> },
  cancelado: { label: "cancelado", cls: "border-primary-gold/20 text-primary-gold/80", icon: <LuX size={13} /> },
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
    <div role="status" className="mx-auto flex w-full max-w-xl flex-col gap-2.5 rounded-2xl border border-emerald-400/30 bg-secondary-black/85 p-3 shadow-[0_6px_20px_rgba(0,0,0,0.35)] backdrop-blur-sm">
      <div className="flex items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-400/15 text-emerald-300" aria-hidden>
          <LuCheck size={19} strokeWidth={2.5} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col leading-tight">
          <span className="text-sm font-semibold text-emerald-200">Pedido enviado</span>
          <span className="mt-0.5 text-[13px] text-primary-gold/85 [overflow-wrap:anywhere]">
            {sent.label ? (
              sent.label
            ) : (
              <>
                Comanda <strong className="text-primary-gold">{sent.number}</strong> · mesa {sent.table}
              </>
            )}{" "}
            · <strong className="whitespace-nowrap text-primary-gold tabular-nums">{formatBRL(sent.totalCents)}</strong>
          </span>
        </div>
        <button type="button" onClick={onClose} aria-label="Fechar aviso" className="-mr-1 flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-primary-gold/80 transition-colors hover:bg-primary-gold/10 hover:text-primary-gold">
          <LuX size={16} />
        </button>
      </div>
      {sent.printJobIds.length === 0 ? (
        <span className="text-[13px] text-primary-gold/80">Nada para imprimir neste pedido{sent.unprinted.length ? `: o garçom pega (${sent.unprinted.join(", ")})` : "."}</span>
      ) : (
        <ul className="flex flex-wrap gap-1.5" aria-label="Impressão">
          {(jobs ?? []).map((job) => {
            const look = LOOK[job.status];
            return (
              <li key={job.id} className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[13px] ${look.cls}`}>
                {look.icon}
                <span className="font-semibold">{job.sector}</span>
                <span className="opacity-80">{look.label}</span>
              </li>
            );
          })}
          {jobs === null && <li className="py-1 text-[13px] text-primary-gold/80">Conferindo a impressão…</li>}
        </ul>
      )}
      {sent.printJobIds.length > 0 && sent.printWarning && (
        <span className="flex items-start gap-2 rounded-lg border border-orange-300/25 bg-orange-300/[0.08] px-2.5 py-2 text-[13px] leading-snug text-orange-100">
          <LuTriangleAlert size={14} className="mt-px shrink-0 text-orange-300" />
          {sent.printWarning}
        </span>
      )}
      {sent.printJobIds.length > 0 && sent.unprinted.length > 0 && <span className="text-[13px] text-primary-gold/80">Sem papel, o garçom pega: {sent.unprinted.join(", ")}</span>}
    </div>
  );
}
