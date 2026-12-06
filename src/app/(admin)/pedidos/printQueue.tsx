"use client";

/**
 * Pedidos → computadores com o programa de impressão (ligado ou não) e a fila
 * de impressão ao vivo, com a comanda de teste.
 */
import { useEffect, useState } from "react";
import { LuBan, LuCircleAlert, LuCircleCheck, LuClock, LuLoader, LuMonitor, LuPause, LuPrinter, LuRotateCw, LuSend } from "react-icons/lu";
import { useAlert } from "@/contexts/alertProvider";
import { usePermissions } from "@/permissions/PermissionsProvider";
import { canCancelJob, isAgentOnline, isJobExpired, ticketLayout, ticketText, type PrintAgentInfo, type PrintJob, type PrintJobStatus } from "@/pedidos/printJobs";
import { cancelJob, resendJob, sendTestJob, subscribeAgents, subscribeRecentJobs } from "@/services/repositories/PrintJobRepository";

/** "agora", "há 3 min", "há 2 h", "06/12 21:30". */
function ago(value: number | null, now: number): string {
  if (value === null) return "agora";
  const diff = Math.max(0, now - value);
  if (diff < 60_000) return "agora";
  if (diff < 3_600_000) return `há ${Math.floor(diff / 60_000)} min`;
  if (diff < 12 * 3_600_000) return `há ${Math.floor(diff / 3_600_000)} h`;
  return new Date(value).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

/** Relógio da tela (para "há X min" andar sozinho). */
function useNow(stepMs = 15_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), stepMs);
    return () => clearInterval(t);
  }, [stepMs]);
  return now;
}

const STATUS: Record<PrintJobStatus, { label: string; className: string; icon: typeof LuClock }> = {
  pendente: { label: "Aguardando o computador do pub", className: "border-primary-gold/25 text-primary-gold/70", icon: LuClock },
  imprimindo: { label: "Imprimindo", className: "border-sky-400/30 text-sky-300", icon: LuLoader },
  impresso: { label: "Impresso", className: "border-emerald-400/30 text-emerald-300", icon: LuCircleCheck },
  erro: { label: "Erro na impressora", className: "border-orange-400/35 text-orange-300", icon: LuCircleAlert },
  cancelado: { label: "Cancelado", className: "border-primary-gold/15 text-primary-gold/45", icon: LuBan },
};

function AgentsCard({ agents, now }: { agents: PrintAgentInfo[] | null; now: number }) {
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-primary-gold/15 bg-secondary-black/50 p-4 sm:p-5">
      <h2 className="flex items-center gap-2 text-base font-semibold text-primary-gold">
        <LuMonitor size={18} className="text-primary-gold/70" /> Computadores do pub
      </h2>
      {agents === null ? (
        <div className="h-12 animate-pulse rounded-xl bg-primary-gold/5" />
      ) : agents.length === 0 ? (
        <p className="rounded-xl border border-dashed border-primary-gold/20 px-4 py-3 text-sm leading-relaxed text-primary-gold/55">
          Nenhum computador conectado ainda. Abra o programa no computador do pub e entre com a conta do pub.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {agents.map((agent) => {
            const online = isAgentOnline(agent, now);
            return (
              <li key={agent.id} className="flex flex-col gap-2 rounded-xl border border-primary-gold/10 bg-primary-black/30 px-3.5 py-3">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${online ? (agent.paused ? "bg-orange-300" : "bg-emerald-400") : "bg-invalid-color/80"}`} />
                  <span className="text-sm font-medium text-primary-gold/90">{agent.computer}</span>
                  <span className="text-xs text-primary-gold/45">
                    {online ? (agent.paused ? "Ligado, impressão pausada" : "Ligado") : `Desligado · último sinal ${ago(agent.lastSeen, now)}`}
                    {agent.version ? ` · versão ${agent.version}` : ""}
                  </span>
                  {agent.paused && online && <LuPause size={13} className="text-orange-300" />}
                </div>
                {agent.printers.length ? (
                  <ul className="flex flex-wrap gap-1.5">
                    {agent.printers.map((p) => (
                      <li
                        key={p.name}
                        title={p.error}
                        className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] ${p.ok ? "border-primary-gold/15 text-primary-gold/65" : "border-orange-400/35 text-orange-300"}`}
                      >
                        <LuPrinter size={11} /> {p.name}
                        <span className="text-primary-gold/40">· {p.sectors.map((s) => (s === "*" ? "todos" : s)).join(", ") || "sem setor"}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <span className="text-[11px] text-orange-300/80">Nenhuma impressora configurada no programa.</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

const actionClass =
  "flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:cursor-default disabled:opacity-40";

function JobRow({ job, now }: { job: PrintJob; now: number }) {
  const { addAlert } = useAlert();
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [working, setWorking] = useState(false);
  const expired = job.status !== "impresso" && job.status !== "cancelado" && isJobExpired(job, now);
  const s = expired ? { label: "Não impresso: pedido antigo", className: "border-primary-gold/15 text-primary-gold/45", icon: LuClock } : STATUS[job.status];
  const Icon = s.icon;
  // Aguardando/erro: cancelar (o programa tenta de novo sozinho). Já saiu, cancelado ou antigo: reenviar.
  const showCancel = canCancelJob(job) && !expired;
  const showResend = job.status === "impresso" || job.status === "cancelado" || expired;

  // "Cancelar" pede confirmação no próprio botão; volta sozinho depois de uns segundos
  useEffect(() => {
    if (!confirming) return;
    const t = setTimeout(() => setConfirming(false), 4000);
    return () => clearTimeout(t);
  }, [confirming]);

  const cancel = async () => {
    if (!confirming) return setConfirming(true);
    setConfirming(false);
    setWorking(true);
    try {
      await cancelJob(job.id);
      addAlert("Impressão cancelada.");
    } catch (error) {
      console.error("Erro ao cancelar a impressão:", error);
      addAlert("Não deu para cancelar: a comanda pode já estar saindo na impressora.");
    } finally {
      setWorking(false);
    }
  };

  const resend = async () => {
    setWorking(true);
    try {
      await resendJob(job);
      addAlert(`Reenviada para ${job.sector}. Sai marcada como REENVIO.`);
    } catch (error) {
      console.error("Erro ao reenviar:", error);
      addAlert("Não foi possível reenviar.");
    } finally {
      setWorking(false);
    }
  };

  return (
    <li className="flex flex-col gap-2 rounded-xl border border-primary-gold/10 bg-primary-black/30 px-3.5 py-2.5">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full cursor-pointer flex-wrap items-center gap-x-3 gap-y-1.5 text-left">
        <span className={`flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] ${s.className}`}>
          <Icon size={12} className={job.status === "imprimindo" ? "animate-spin" : ""} /> {s.label}
        </span>
        <span className="text-sm text-primary-gold/85">
          {job.sector}
          {job.kind === "teste" ? " · teste" : job.comanda ? ` · comanda ${job.comanda}` : ""}
          {job.resentFrom ? " · reenvio" : ""}
        </span>
        <span className="ml-auto text-xs text-primary-gold/40">{ago(job.createdAt, now)}</span>
      </button>
      {job.status === "impresso" && job.printer && <span className="text-[11px] text-primary-gold/45">Em {job.printer}</span>}
      {job.status === "cancelado" && (
        <span className="text-[11px] text-primary-gold/45">
          Cancelado{job.canceledByName ? ` por ${job.canceledByName}` : ""}
          {job.canceledAt ? ` ${ago(job.canceledAt, now)}` : ""}
        </span>
      )}
      {job.status === "erro" && !expired && (
        <span className="text-[11px] leading-relaxed text-orange-200/80">
          {job.error || "Falhou"} · {job.attempts} {job.attempts === 1 ? "tentativa" : "tentativas"}; o programa tenta de novo sozinho.
        </span>
      )}
      {(showCancel || showResend) && (
        <div className="flex flex-wrap gap-2">
          {showCancel && (
            <button
              type="button"
              onClick={() => void cancel()}
              disabled={working}
              className={`${actionClass} ${confirming ? "border-invalid-color/60 bg-invalid-color/15 text-invalid-color" : "border-primary-gold/20 text-primary-gold/70 hover:border-invalid-color/50 hover:text-invalid-color"}`}
            >
              <LuBan size={12} /> {confirming ? "Confirmar o cancelamento" : "Cancelar a impressão"}
            </button>
          )}
          {showResend && (
            <button type="button" onClick={() => void resend()} disabled={working} className={`${actionClass} border-primary-gold/30 text-primary-gold hover:bg-primary-gold/10`}>
              <LuRotateCw size={12} /> Reenviar
            </button>
          )}
        </div>
      )}
      {open && (
        <pre className="w-fit max-w-full overflow-x-auto rounded-lg bg-white/95 p-3 font-mono text-[11px] leading-snug text-black">{ticketText(ticketLayout(job, 32), 32)}</pre>
      )}
    </li>
  );
}

export default function PrintQueue({ sectors }: { sectors: string[] }) {
  const { addAlert } = useAlert();
  const { can } = usePermissions();
  const now = useNow();
  const [agents, setAgents] = useState<PrintAgentInfo[] | null>(null);
  const [jobs, setJobs] = useState<PrintJob[] | null>(null);
  const [chosen, setSector] = useState<string>(sectors[0] ?? "Bar");
  // Setor tirado na aba Setores: volta para o primeiro
  const sector = sectors.includes(chosen) ? chosen : (sectors[0] ?? "Bar");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    const fail = (what: string) => (e: Error) => {
      console.error(`Erro ao ler ${what}:`, e);
      addAlert(`Não foi possível ler ${what}. As regras do banco já foram publicadas?`);
    };
    const offAgents = subscribeAgents(setAgents, (e) => (setAgents([]), fail("os computadores do pub")(e)));
    const offJobs = subscribeRecentJobs(15, setJobs, (e) => (setJobs([]), fail("a fila de impressão")(e)));
    return () => {
      offAgents();
      offJobs();
    };
  }, []);

  const send = async () => {
    setSending(true);
    try {
      await sendTestJob(sector);
      addAlert(`Comanda de teste enviada para ${sector}.`);
    } catch (error) {
      console.error("Erro ao enviar a comanda de teste:", error);
      addAlert("Não foi possível enviar a comanda de teste.");
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <AgentsCard agents={agents} now={now} />

      <section className="flex flex-col gap-3 rounded-2xl border border-primary-gold/15 bg-secondary-black/50 p-4 sm:p-5">
        <h2 className="flex items-center gap-2 text-base font-semibold text-primary-gold">
          <LuPrinter size={18} className="text-primary-gold/70" /> Fila de impressão
        </h2>
        {can("pedidos.ver") && (
          <div className="flex flex-wrap items-center gap-2">
            <div role="radiogroup" aria-label="Setor da comanda de teste" className="flex flex-wrap gap-1 rounded-xl border border-primary-gold/20 bg-primary-black/40 p-1">
              {sectors.map((s) => (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={sector === s}
                  onClick={() => setSector(s)}
                  className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs transition-colors ${sector === s ? "bg-primary-gold font-semibold text-primary-black" : "text-primary-gold/60 hover:text-primary-gold"}`}
                >
                  {s}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => void send()}
              disabled={sending}
              className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-primary-gold/40 px-3.5 py-2 text-xs font-semibold text-primary-gold transition-colors hover:bg-primary-gold/10 disabled:opacity-40"
            >
              <LuSend size={13} /> Enviar comanda de teste
            </button>
          </div>
        )}
        {jobs === null ? (
          <div className="h-12 animate-pulse rounded-xl bg-primary-gold/5" />
        ) : jobs.length === 0 ? (
          <p className="text-sm text-primary-gold/50">Nada na fila ainda.</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {jobs.map((job) => (
              <JobRow key={job.id} job={job} now={now} />
            ))}
          </ul>
        )}
        <p className="text-[11px] leading-relaxed text-primary-gold/40">
          Toque num pedido para ver como a comanda sai impressa (sem acentos). Se a impressora falhar, o programa tenta de novo sozinho, esperando um pouco mais a cada vez. Reenviar cria uma cópia marcada como REENVIO.
        </p>
      </section>
    </>
  );
}
