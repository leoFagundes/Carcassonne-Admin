"use client";

/**
 * Fechamento da noite (Pedidos → botão no topo): confere o que ficou pendurado no
 * dia de trabalho — comandas abertas, impressões, contas não passadas no Resumo
 * do dia — e mostra os números para conferir o Caixa. Só confere e leva até o
 * lugar; não fecha nada sozinho.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { LuArrowRight, LuCircleAlert, LuCircleCheck, LuClipboardList, LuPrinter, LuRadio, LuWallet } from "react-icons/lu";
import type { CashMethod } from "@/caixa/types";
import { cashPrefill, storePrefill } from "@/pedidos/cashPrefill";
import BottomSheet from "../lancar/bottomSheet";
import { businessDate } from "@/caixa/dates";
import { useWorkdayTurnHour } from "@/pedidos/turnHour";
import type { Conta } from "@/pedidos/contas";
import { nightReport } from "@/pedidos/nightClose";
import type { Comanda } from "@/pedidos/orders";
import type { PendingConta } from "@/pedidos/pendingConta";
import type { PrintJob } from "@/pedidos/printJobs";
import { dayLabel } from "@/pedidos/workday";
import { formatBRL } from "@/rental/money";
import type { subscribeOpenComandas } from "@/services/repositories/ComandaRepository";
import type { setContaCatedral, subscribeContasOfDay, subscribePaymentMethods, subscribePendingContas } from "@/services/repositories/ContaRepository";
import type { subscribeOpenJobs } from "@/services/repositories/PrintJobRepository";
import DayListingModal from "./dayListingModal";

export type NightCloseServices = {
  subscribeOpenComandas: typeof subscribeOpenComandas;
  subscribePendingContas: typeof subscribePendingContas;
  subscribeOpenJobs: typeof subscribeOpenJobs;
  subscribeContasOfDay: typeof subscribeContasOfDay;
  subscribePaymentMethods: typeof subscribePaymentMethods;
  /** Lançada no Catedral (pelo Resumo do dia aberto daqui). */
  setContaCatedral?: typeof setContaCatedral;
};

const JOBS_MAX = 200;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function Check({ ok, icon, title, children, action }: { ok: boolean | null; icon: ReactNode; title: string; children: ReactNode; action?: ReactNode }) {
  const tone = ok === null ? "border-primary-gold/15" : ok ? "border-emerald-300/25 bg-emerald-300/[0.03]" : "border-orange-300/40 bg-orange-300/[0.05]";
  return (
    <section className={`flex flex-col gap-2.5 rounded-xl border p-3.5 ${tone}`}>
      <div className="flex items-start gap-2.5">
        <span className="mt-0.5 shrink-0" aria-hidden>
          {ok === null ? <span className="block h-[18px] w-[18px] animate-pulse rounded-full bg-primary-gold/15" /> : ok ? <LuCircleCheck size={18} className="text-emerald-300" /> : <LuCircleAlert size={18} className="text-orange-300" />}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-primary-gold">
            <span className="text-primary-gold/65">{icon}</span>
            {title}
            <span className="sr-only">{ok === null ? " (carregando)" : ok ? " (ok)" : " (falta resolver)"}</span>
          </h3>
          <div className="text-sm text-primary-gold/70">{children}</div>
        </div>
      </div>
      {action && <div className="flex justify-end">{action}</div>}
    </section>
  );
}

const actionBtn =
  "flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-primary-gold/35 px-3 text-xs font-semibold text-primary-gold transition-colors hover:border-primary-gold";

export default function NightCloseModal({
  services,
  onClose,
  onGoLive,
  onGoQueue,
  canCash = false,
  queueMaxAgeMs,
}: {
  services: NightCloseServices;
  onClose: () => void;
  onGoLive: () => void;
  onGoQueue: () => void;
  /** Pode lançar no Caixa (Fechar o dia): mostra "Levar para o Caixa". */
  canCash?: boolean;
  /** Regras → Fila de impressão (null = sem limite). */
  queueMaxAgeMs?: number | null;
}) {
  const router = useRouter();
  const turnHour = useWorkdayTurnHour();
  const today = businessDate(new Date(), turnHour);
  const [methods, setMethods] = useState<CashMethod[] | null>(null);
  const [open, setOpen] = useState<Comanda[] | null>(null);
  const [pending, setPending] = useState<PendingConta[] | null>(null);
  const [jobs, setJobs] = useState<PrintJob[] | null>(null);
  const [contas, setContas] = useState<Conta[] | null>(null);
  const [failed, setFailed] = useState<string[]>([]);
  const [listing, setListing] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const fail = (what: string) => (e: Error) => {
      console.error(`Erro ao ler ${what}:`, e);
      setFailed((l) => (l.includes(what) ? l : [...l, what]));
    };
    const offs = [
      services.subscribeOpenComandas(setOpen, fail("as comandas abertas")),
      services.subscribePendingContas(setPending, fail("as contas impressas")),
      services.subscribeOpenJobs(JOBS_MAX, setJobs, fail("a fila de impressão")),
      services.subscribeContasOfDay(today, setContas, fail("as contas do dia")),
      ...(canCash ? [services.subscribePaymentMethods(setMethods, fail("as formas de pagamento do Caixa"))] : []),
    ];
    return () => offs.forEach((off) => off());
  }, [services, today, canCash]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  const ready = open !== null && pending !== null && jobs !== null && contas !== null;
  const r = useMemo(() => nightReport({ today, now, open: open ?? [], pending: pending ?? [], jobs: jobs ?? [], contas: contas ?? [], maxAgeMs: queueMaxAgeMs }), [today, now, open, pending, jobs, contas, queueMaxAgeMs]);
  const pendingCount = [!r.comandas.ok, !r.impressao.ok, !r.notas.ok].filter(Boolean).length;
  const dayName = dayLabel(today);
  const toCash = () => {
    if (!contas || !methods) return;
    storePrefill(cashPrefill(today, contas, methods, open?.length ?? 0));
    router.push(`/caixa?tab=dia&data=${today}`);
  };

  return (
    <>
      <BottomSheet wide tall title="Fechamento da noite" subtitle={<>Dia de trabalho de {dayName} · vira às {turnHour}h</>} onClose={onClose}>
        <div className="flex flex-col gap-3">
          {failed.length > 0 && (
            <p role="alert" className="rounded-xl border border-orange-300/30 px-3 py-2 text-xs text-orange-200">
              Não foi possível ler {failed.join(", ")}. Confira a internet; o que não carregou pode estar faltando abaixo.
            </p>
          )}
          <p
            role="status"
            className={`rounded-xl px-3.5 py-3 text-sm font-semibold ${
              !ready ? "bg-primary-gold/5 text-primary-gold/65" : r.allOk ? "bg-emerald-300/10 text-emerald-200" : "bg-orange-300/10 text-orange-200"
            }`}
          >
            {!ready ? "Conferindo…" : r.allOk ? "Tudo certo para fechar a noite." : `Falta resolver ${pendingCount === 1 ? "1 coisa" : `${pendingCount} coisas`} antes de ir embora.`}
          </p>

          <Check
            ok={open === null || pending === null ? null : r.comandas.ok}
            icon={<LuRadio size={14} />}
            title="Comandas abertas"
            action={
              !r.comandas.ok && (
                <button type="button" onClick={onGoLive} className={actionBtn}>
                  Ir para Ao vivo
                </button>
              )
            }
          >
            {r.comandas.ok ? (
              "Nenhuma comanda aberta."
            ) : (
              <div className="flex flex-col gap-2">
                <span>
                  {plural(r.comandas.list.length, "comanda aberta", "comandas abertas")}
                  {r.comandas.printedCount > 0 && ` · ${plural(r.comandas.printedCount, "com conta impressa esperando pagamento", "com conta impressa esperando pagamento")}`}
                  {r.comandas.oldCount > 0 && ` · ${plural(r.comandas.oldCount, "de dia anterior", "de dias anteriores")}`}
                </span>
                <ul className="flex flex-wrap gap-1.5">
                  {r.comandas.list.map((c) => (
                    <li key={c.id} className="flex items-center gap-1.5 rounded-lg border border-primary-gold/15 bg-primary-black/30 px-2 py-1 text-xs">
                      <span className="font-mono font-bold text-primary-gold">{c.number}</span>
                      <span className="text-primary-gold/65">mesa {c.table}</span>
                      <span className="tabular-nums text-primary-gold/70">{formatBRL(c.totalCents)}</span>
                      {c.printed && <span className="rounded bg-amber-300/15 px-1 text-[9px] font-bold uppercase tracking-wider text-amber-200">conta impressa</span>}
                      {c.oldDay && <span className="rounded bg-orange-300/15 px-1 text-[9px] font-bold uppercase tracking-wider text-orange-200">dia anterior</span>}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Check>

          <Check
            ok={jobs === null ? null : r.impressao.ok}
            icon={<LuPrinter size={14} />}
            title="Impressões"
            action={
              !r.impressao.ok && (
                <button type="button" onClick={onGoQueue} className={actionBtn}>
                  Abrir a fila
                </button>
              )
            }
          >
            {r.impressao.ok
              ? "Tudo impresso."
              : [
                  r.impressao.waiting > 0 && plural(r.impressao.waiting, "aguardando ou imprimindo", "aguardando ou imprimindo"),
                  r.impressao.errors > 0 && plural(r.impressao.errors, "com erro", "com erro"),
                  r.impressao.stale > 0 && plural(r.impressao.stale, "parada na fila há mais de 6 h (cancelar)", "paradas na fila há mais de 6 h (cancelar)"),
                ]
                  .filter(Boolean)
                  .join(" · ")}
          </Check>

          <Check
            ok={contas === null ? null : r.notas.ok}
            icon={<LuClipboardList size={14} />}
            title="Notas no Catedral (Resumo do dia)"
            action={
              (r.notas.total > 0 || r.notas.fix > 0) && (
                <button type="button" onClick={() => setListing(true)} className={actionBtn}>
                  Abrir o Resumo do dia
                </button>
              )
            }
          >
            {r.notas.total === 0 && !r.notas.fix
              ? "Nenhuma conta fechada hoje."
              : r.notas.ok
                ? `Todas as ${r.notas.total} contas lançadas no Catedral.`
                : [
                    `${r.notas.done} de ${r.notas.total} contas lançadas${r.notas.missingWithCpf ? ` · ${plural(r.notas.missingWithCpf, "das que faltam tem CPF", "das que faltam têm CPF")}` : ""}.`,
                    r.notas.fix ? ` ${plural(r.notas.fix, "lançada mudou depois: corrigir no Catedral.", "lançadas mudaram depois: corrigir no Catedral.")}` : "",
                  ].join("")}
            <span className="mt-0.5 block text-[11px] text-primary-gold/60">A marca &ldquo;Lançada no Catedral&rdquo; fica gravada na conta, pelo Resumo do dia, e vale em qualquer computador.</span>
          </Check>

          <section className="flex flex-col gap-2 rounded-xl border border-primary-gold/15 bg-primary-black/30 p-3.5">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold text-primary-gold">
              <LuWallet size={14} className="text-primary-gold/65" aria-hidden /> Para conferir o Caixa
              {contas !== null && <span className="ml-auto text-xs font-normal text-primary-gold/65">{plural(r.caixa.contas, "conta", "contas")}</span>}
            </h3>
            {contas === null ? (
              <div className="h-16 animate-pulse rounded-lg bg-primary-gold/5" />
            ) : (
              <div className="flex flex-col gap-0.5 text-sm text-primary-gold/70">
                <span className="flex justify-between text-base font-bold text-primary-gold">
                  Total do dia <span className="tabular-nums">{formatBRL(r.caixa.totalCents)}</span>
                </span>
                <span className="flex justify-between text-xs">
                  Serviço (já no total) <span className="tabular-nums">{formatBRL(r.caixa.serviceCents)}</span>
                </span>
                {r.caixa.payments.length > 0 && (
                  <ul className="mt-1.5 flex flex-col gap-0.5 border-t border-primary-gold/10 pt-1.5 text-xs">
                    {r.caixa.payments.map((p) => (
                      <li key={p.name} className="flex justify-between">
                        <span>
                          {p.name} <span className="text-primary-gold/60">· {p.count}×</span>
                        </span>
                        <span className="tabular-nums">{formatBRL(p.cents)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            {canCash && contas !== null && r.caixa.contas > 0 && (
              <div className="mt-1 flex flex-col items-end gap-1 border-t border-primary-gold/10 pt-2.5">
                <button
                  type="button"
                  disabled={!methods}
                  onClick={toCash}
                  className="flex h-10 cursor-pointer items-center gap-2 rounded-lg bg-gradient-to-b from-[#f0d382] to-primary-gold px-4 text-sm font-semibold text-primary-black transition hover:brightness-105 disabled:cursor-wait disabled:opacity-50"
                >
                  Levar para o Caixa <LuArrowRight size={15} />
                </button>
                <span className="text-right text-[11px] text-primary-gold/60">
                  Abre o Caixa → Fechar dia já preenchido (formas, repique = serviço, clientes = comandas). Nada é salvo antes de conferir.
                  {!r.comandas.ok && " Comandas ainda abertas ficam de fora."}
                </span>
              </div>
            )}
          </section>
        </div>
      </BottomSheet>
      {listing && contas !== null && (
        <DayListingModal
          contas={contas}
          dayName={dayName.replace(/^./, (ch) => ch.toUpperCase())}
          onClose={() => setListing(false)}
          onMark={services.setContaCatedral ? (c, on) => services.setContaCatedral!(c.id, on, c.cpf) : undefined}
        />
      )}
    </>
  );
}
