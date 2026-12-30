"use client";

/**
 * Pedidos → computadores com o programa de impressão (ligado ou não), o que
 * está na fila agora (aguardando, imprimindo, com erro) e o histórico por dia
 * de trabalho, com filtros. A comanda de teste sai daqui.
 */
import { useEffect, useMemo, useState } from "react";
import { LuBan, LuCircleAlert, LuCircleCheck, LuClock, LuHistory, LuLoader, LuMonitor, LuPause, LuPrinter, LuRotateCw, LuSearch, LuSend, LuSettings2, LuTrash2 } from "react-icons/lu";
import { useAlert } from "@/contexts/alertProvider";
import { usePermissions } from "@/permissions/PermissionsProvider";
import { canCancelJob, isAgentOnline, isJobExpired, JOB_MAX_AGE_MS, ticketLayout, ticketText, type PrintAgentInfo, type PrintJob, type PrintJobStatus } from "@/pedidos/printJobs";
import { countByState, filterJobs, jobType, needsAttention, periodRange, staleOpenJobs, type JobFilter, type JobState, type JobType, type QueuePeriod } from "@/pedidos/printQueueView";
import * as PrintJobRepository from "@/services/repositories/PrintJobRepository";
import { MANAGE_MIN_VERSION, olderVersion, type PrinterCommand, type RemotePrinter } from "@/pedidos/agentPrinters";
import AgentPrintersEditor from "./agentPrintersEditor";

/** O que a fila usa do banco (trocável para testar a tela sem banco). */
export type PrintQueueServices = Pick<
  typeof PrintJobRepository,
  | "cancelJob"
  | "cancelJobs"
  | "resendJob"
  | "sendTestJob"
  | "subscribeAgents"
  | "subscribeJobsBetween"
  | "subscribeOpenJobs"
  | "subscribeAgentCommands"
  | "sendPrinterCommand"
  | "cancelPrinterCommand"
  | "forgetAgent"
>;

/** Computador desligado há mais que isso pode sair da lista (o banco confere 5 min). */
const FORGET_AFTER_MS = 6 * 60_000;
/** Resposta do programa ao pedido do site aparece por este tempo. */
const RESULT_SHOWN_MS = 30 * 60_000;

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
  pendente: { label: "Aguardando", className: "border-primary-gold/25 text-primary-gold/70", icon: LuClock },
  imprimindo: { label: "Imprimindo", className: "border-sky-400/30 text-sky-300", icon: LuLoader },
  impresso: { label: "Impresso", className: "border-emerald-400/30 text-emerald-300", icon: LuCircleCheck },
  erro: { label: "Erro na impressora", className: "border-orange-400/35 text-orange-300", icon: LuCircleAlert },
  cancelado: { label: "Cancelado", className: "border-primary-gold/15 text-primary-gold/60", icon: LuBan },
};

function AgentManagePanel({
  agent,
  now,
  online,
  command,
  sectors,
  services,
}: {
  agent: PrintAgentInfo;
  now: number;
  online: boolean;
  command: PrinterCommand | undefined;
  sectors: string[];
  services: PrintQueueServices;
}) {
  const { addAlert } = useAlert();
  const { me } = usePermissions();
  const [editing, setEditing] = useState(false);
  const [sending, setSending] = useState(false);
  const [confirmForget, setConfirmForget] = useState(false);
  const manage = agent.manage ?? null;
  const last = manage?.lastCommand ?? null;
  const showLast = !command && last !== null && now - last.sentAt < RESULT_SHOWN_MS;
  const canForget = !online && agent.lastSeen !== null && now - agent.lastSeen > FORGET_AFTER_MS;

  useEffect(() => {
    if (!confirmForget) return;
    const t = setTimeout(() => setConfirmForget(false), 4000);
    return () => clearTimeout(t);
  }, [confirmForget]);

  const send = async (change: { baseKey: string; printers: RemotePrinter[]; paused: boolean }) => {
    setSending(true);
    try {
      await services.sendPrinterCommand(agent.id, { ...change, by: me.name || me.email || "Admin" });
      setEditing(false);
      addAlert(online ? "Mudança mandada. O computador aplica em alguns segundos." : "Mudança mandada. O computador aplica quando o programa abrir.");
    } catch (error) {
      console.error("Erro ao mandar a mudança de impressoras:", error);
      addAlert("Não foi possível mandar a mudança. As regras do banco já foram publicadas?");
    } finally {
      setSending(false);
    }
  };

  const giveUp = async () => {
    try {
      await services.cancelPrinterCommand(agent.id);
      addAlert("Mudança desfeita antes de chegar ao computador.");
    } catch (error) {
      console.error("Erro ao desistir da mudança:", error);
      addAlert("Não deu para desistir: o computador pode já ter aplicado.");
    }
  };

  const forget = async () => {
    if (!confirmForget) return setConfirmForget(true);
    setConfirmForget(false);
    try {
      await services.forgetAgent(agent.id);
      addAlert(`${agent.computer} saiu da lista.`);
    } catch (error) {
      console.error("Erro ao tirar o computador da lista:", error);
      addAlert("Não deu para tirar da lista. As regras do banco já foram publicadas?");
    }
  };

  const small = "flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors";

  return (
    <div className="flex flex-col gap-2">
      {command && (
        <div role="status" className="flex flex-wrap items-center gap-2 rounded-lg border border-sky-400/25 bg-sky-400/[0.06] px-3 py-2 text-xs text-sky-200/90">
          <LuClock size={13} className="shrink-0" />
          <span className="min-w-0 flex-1">
            Mudança nas impressoras mandada{command.by ? ` por ${command.by}` : ""} {ago(command.sentAt, now)}: esperando o computador aplicar
            {online ? "." : " (ele está desligado; aplica quando o programa abrir)."}
          </span>
          <button type="button" onClick={giveUp} className={`${small} border-sky-300/30 text-sky-100/90 hover:border-sky-200/60`}>
            Desistir
          </button>
        </div>
      )}
      {showLast && last && (
        <p role="status" className={`rounded-lg border px-3 py-2 text-xs ${last.ok ? "border-emerald-400/25 text-emerald-200/90" : "border-orange-400/30 text-orange-200/90"}`}>
          {last.ok ? `Mudança nas impressoras aplicada no computador (${ago(last.sentAt, now)}).` : `O computador não aplicou a última mudança: ${last.message}`}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {manage ? (
          !editing && (
            <button type="button" onClick={() => setEditing(true)} disabled={!!command} className={`${small} border-primary-gold/25 text-primary-gold/85 hover:border-primary-gold/55 disabled:cursor-default disabled:opacity-40`}>
              <LuSettings2 size={13} /> Gerenciar impressoras
            </button>
          )
        ) : (
          online &&
          agent.version &&
          olderVersion(agent.version, MANAGE_MIN_VERSION) && (
            <span className="text-[11px] text-primary-gold/55">
              Para gerenciar as impressoras por aqui, atualize o programa deste computador para a versão {MANAGE_MIN_VERSION}.
            </span>
          )
        )}
        {canForget && (
          <button type="button" onClick={forget} className={`${small} ${confirmForget ? "border-invalid-color/60 text-invalid-color" : "border-primary-gold/15 text-primary-gold/60 hover:text-primary-gold"}`}>
            <LuTrash2 size={13} /> {confirmForget ? "Confirmar: tirar da lista" : "Tirar da lista"}
          </button>
        )}
      </div>
      {editing && manage && (
        <AgentPrintersEditor manage={manage} paused={agent.paused} sectors={sectors} sending={sending} onSend={send} onClose={() => setEditing(false)} />
      )}
    </div>
  );
}

function AgentsCard({
  agents,
  now,
  commands,
  canManage,
  sectors,
  services,
}: {
  agents: PrintAgentInfo[] | null;
  now: number;
  commands: Record<string, PrinterCommand>;
  canManage: boolean;
  sectors: string[];
  services: PrintQueueServices;
}) {
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-primary-gold/15 bg-secondary-black/50 p-4 sm:p-5">
      <h2 className="flex items-center gap-2 text-base font-semibold text-primary-gold">
        <LuMonitor size={18} className="text-primary-gold/70" /> Computadores do pub
      </h2>
      {agents === null ? (
        <div className="h-12 animate-pulse rounded-xl bg-primary-gold/5" />
      ) : agents.length === 0 ? (
        <p className="rounded-xl border border-dashed border-primary-gold/20 px-4 py-3 text-sm leading-relaxed text-primary-gold/70">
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
                  <span className="text-xs text-primary-gold/60">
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
                        <span className="text-primary-gold/60">· {p.sectors.map((s) => (s === "*" ? "todos" : s)).join(", ") || "sem setor"}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <span className="text-[11px] text-orange-300/80">Nenhuma impressora configurada no programa.</span>
                )}
                {canManage && (
                  <AgentManagePanel agent={agent} now={now} online={online} command={commands[agent.id]} sectors={sectors} services={services} />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

const TYPE_LABEL: Record<JobType, string> = { pedido: " · comanda", conta: " · conta da comanda", aviso: " · aviso", teste: " · teste" };

const actionClass =
  "flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:cursor-default disabled:opacity-40";

function JobRow({ job, now, services, maxAgeMs }: { job: PrintJob; now: number; services: PrintQueueServices; maxAgeMs: number | null }) {
  const { addAlert } = useAlert();
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [working, setWorking] = useState(false);
  const expired = job.status !== "impresso" && job.status !== "cancelado" && isJobExpired(job, now, maxAgeMs);
  const s = expired ? { label: "Não impresso: pedido antigo", className: "border-primary-gold/15 text-primary-gold/60", icon: LuClock } : STATUS[job.status];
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
      await services.cancelJob(job.id);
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
      await services.resendJob(job);
      addAlert(`Reenviada para ${job.sector}. Sai marcada como REENVIO.`);
    } catch (error) {
      console.error("Erro ao reenviar:", error);
      addAlert("Não foi possível reenviar.");
    } finally {
      setWorking(false);
    }
  };

  return (
    <li className="flex flex-col gap-1.5 rounded-xl border border-primary-gold/10 bg-primary-black/30 px-3 py-2">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex min-w-0 flex-1 cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 text-left">
          <span className={`flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] ${s.className}`}>
            <Icon size={12} className={job.status === "imprimindo" ? "animate-spin" : ""} /> {s.label}
          </span>
          <span className="min-w-0 text-sm text-primary-gold/85">
            {job.sector}
            {TYPE_LABEL[jobType(job)]}
            {job.comanda && job.comanda !== "000" ? ` ${job.comanda}` : ""}
            {job.table && job.table !== "Teste" ? <span className="whitespace-nowrap text-primary-gold/65"> · mesa {job.table}</span> : null}
            {job.resentFrom ? <span className="text-primary-gold/65"> · reenvio</span> : null}
          </span>
          <span className="ml-auto whitespace-nowrap text-xs text-primary-gold/60">{ago(job.createdAt, now)}</span>
        </button>
        {showCancel && (
          <button
            type="button"
            onClick={() => void cancel()}
            disabled={working}
            className={`${actionClass} ${confirming ? "border-invalid-color/60 bg-invalid-color/15 text-invalid-color" : "border-primary-gold/20 text-primary-gold/70 hover:border-invalid-color/50 hover:text-invalid-color"}`}
          >
            <LuBan size={12} /> {confirming ? "Confirmar o cancelamento" : "Cancelar"}
          </button>
        )}
        {showResend && (
          <button type="button" onClick={() => void resend()} disabled={working} className={`${actionClass} border-primary-gold/25 text-primary-gold/80 hover:bg-primary-gold/10 hover:text-primary-gold`}>
            <LuRotateCw size={12} /> Reenviar
          </button>
        )}
      </div>
      {job.status === "erro" && !expired && (
        <span className="text-[11px] leading-relaxed text-orange-200/80">
          {job.error || "Falhou"} · {job.attempts} {job.attempts === 1 ? "tentativa" : "tentativas"}; o programa tenta de novo sozinho.
        </span>
      )}
      {open && (job.printer || job.status === "cancelado" || job.createdByName) && (
        <span className="text-[11px] text-primary-gold/65">
          {job.createdByName ? `Pedido por ${job.createdByName}` : ""}
          {job.status === "impresso" && job.printer ? `${job.createdByName ? " · " : ""}saiu em ${job.printer}` : ""}
          {job.status === "cancelado" ? `${job.createdByName ? " · " : ""}cancelado${job.canceledByName ? ` por ${job.canceledByName}` : ""}${job.canceledAt ? ` ${ago(job.canceledAt, now)}` : ""}` : ""}
        </span>
      )}
      {open && (
        <pre className="w-fit max-w-full overflow-x-auto rounded-lg bg-white/95 p-3 font-mono text-[11px] leading-snug text-black">{ticketText(ticketLayout(job, 32), 32)}</pre>
      )}
    </li>
  );
}

const PERIODS: { id: QueuePeriod; label: string }[] = [
  { id: "hoje", label: "Hoje" },
  { id: "ontem", label: "Ontem" },
  { id: "7dias", label: "7 dias" },
];
const STATE_CHIPS: { id: JobState | ""; label: string }[] = [
  { id: "", label: "Todas" },
  { id: "impresso", label: "Impressas" },
  { id: "aguardando", label: "Aguardando" },
  { id: "imprimindo", label: "Imprimindo" },
  { id: "erro", label: "Com erro" },
  { id: "antigo", label: "Não impressas" },
  { id: "cancelado", label: "Canceladas" },
];
/** Quantas o banco devolve por período (o resto fica avisado). */
const PERIOD_MAX: Record<QueuePeriod, number> = { hoje: 800, ontem: 800, "7dias": 1500 };
const PAGE = 30;
const OPEN_MAX = 300;

const selectCls = "h-9 rounded-lg border border-primary-gold/25 bg-secondary-black/70 px-2 text-xs text-primary-gold outline-none focus:border-primary-gold";

/** Botão que pede confirmação no próprio botão (volta sozinho depois de uns segundos). */
function ConfirmButton({ label, confirmLabel, onConfirm, disabled, className }: { label: string; confirmLabel: string; onConfirm: () => void; disabled?: boolean; className: string }) {
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    if (!confirming) return;
    const t = setTimeout(() => setConfirming(false), 4000);
    return () => clearTimeout(t);
  }, [confirming]);
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => {
        if (!confirming) return setConfirming(true);
        setConfirming(false);
        onConfirm();
      }}
      className={`${actionClass} ${confirming ? "border-invalid-color/60 bg-invalid-color/15 text-invalid-color" : className}`}
    >
      <LuBan size={12} /> {confirming ? confirmLabel : label}
    </button>
  );
}

export default function PrintQueue({
  sectors,
  active = true,
  services = PrintJobRepository,
  maxAgeMs = JOB_MAX_AGE_MS,
}: {
  sectors: string[];
  active?: boolean;
  services?: PrintQueueServices;
  /** Regras → Fila de impressão (null = sem limite). */
  maxAgeMs?: number | null;
}) {
  const { addAlert } = useAlert();
  const { can } = usePermissions();
  const now = useNow();
  const [agents, setAgents] = useState<PrintAgentInfo[] | null>(null);
  const [commands, setCommands] = useState<Record<string, PrinterCommand>>({});
  const [open, setOpen] = useState<PrintJob[] | null>(null);
  const [history, setHistory] = useState<PrintJob[] | null>(null);
  const [period, setPeriod] = useState<QueuePeriod>("hoje");
  const [filter, setFilter] = useState<JobFilter>({ state: "", sector: "", type: "", search: "" });
  const [shown, setShown] = useState(PAGE);
  const [chosen, setSector] = useState<string>(sectors[0] ?? "Bar");
  // Setor tirado na aba Setores: volta para o primeiro
  const sector = sectors.includes(chosen) ? chosen : (sectors[0] ?? "Bar");
  const [sending, setSending] = useState(false);
  const [bulk, setBulk] = useState(false);

  const fail = (what: string) => (e: Error) => {
    console.error(`Erro ao ler ${what}:`, e);
    addAlert(`Não foi possível ler ${what}. As regras do banco já foram publicadas?`);
  };

  // Computadores e o que está na fila: só com a aba aberta
  useEffect(() => {
    if (!active) return;
    const offAgents = services.subscribeAgents(setAgents, (e) => (setAgents([]), fail("os computadores do pub")(e)));
    const offOpen = services.subscribeOpenJobs(OPEN_MAX, setOpen, (e) => (setOpen([]), fail("a fila de impressão")(e)));
    return () => {
      offAgents();
      offOpen();
    };
    // fail só mostra o aviso; não precisa reassinar
  }, [active, services]);

  // Mudanças de impressora mandadas pelo site e ainda não aplicadas pelo computador
  const canManage = can("pedidos.cardapio");
  useEffect(() => {
    if (!active || !canManage) return;
    // Sem aviso na tela: antes das regras novas publicadas, isso só falha em silêncio
    return services.subscribeAgentCommands(setCommands, (e) => (setCommands({}), console.error("Erro ao ler as mudanças de impressora:", e)));
  }, [active, canManage, services]);

  // Histórico do período (o dia de trabalho vira às 6h; recalcula quando o relógio passa da virada)
  const range = periodRange(period, now);
  useEffect(() => {
    if (!active) return;
    setHistory(null);
    return services.subscribeJobsBetween(range.startMs, range.endMs, PERIOD_MAX[period], setHistory, (e) => (setHistory([]), fail("o histórico de impressão")(e)));
  }, [active, services, period, range.startMs, range.endMs]);

  useEffect(() => setShown(PAGE), [period, filter]);

  const attention = useMemo(() => needsAttention(open ?? [], now, maxAgeMs), [open, now, maxAgeMs]);
  const stale = useMemo(() => staleOpenJobs(open ?? [], now, maxAgeMs), [open, now, maxAgeMs]);
  const cancellable = attention.filter(canCancelJob);
  const counts = useMemo(() => countByState(history ?? [], now, maxAgeMs), [history, now, maxAgeMs]);
  const filtered = useMemo(() => filterJobs(history ?? [], filter, now, maxAgeMs), [history, filter, now, maxAgeMs]);
  const historySectors = useMemo(() => [...new Set([...sectors, ...(history ?? []).map((j) => j.sector)])], [sectors, history]);

  const send = async () => {
    setSending(true);
    try {
      await services.sendTestJob(sector);
      addAlert(`Comanda de teste enviada para ${sector}.`);
    } catch (error) {
      console.error("Erro ao enviar a comanda de teste:", error);
      addAlert("Não foi possível enviar a comanda de teste.");
    } finally {
      setSending(false);
    }
  };

  const cancelMany = async (jobs: PrintJob[], done: string) => {
    setBulk(true);
    try {
      const { ok, failed } = await services.cancelJobs(jobs.map((j) => j.id));
      addAlert(failed ? `${ok} cancelada(s); ${failed} não deu (pode já estar saindo na impressora).` : done.replace("{n}", String(ok)));
    } finally {
      setBulk(false);
    }
  };

  return (
    <>
      <AgentsCard agents={agents} now={now} commands={commands} canManage={canManage} sectors={sectors} services={services} />

      <section className="flex flex-col gap-3 rounded-2xl border border-primary-gold/15 bg-secondary-black/50 p-4 sm:p-5">
        <h2 className="flex items-center gap-2 text-base font-semibold text-primary-gold">
          <LuPrinter size={18} className="text-primary-gold/70" /> Na fila agora
          {attention.length > 0 && <span className="rounded-full bg-primary-gold px-2 py-0.5 text-xs font-bold text-primary-black">{attention.length}</span>}
        </h2>
        {open === null ? (
          <div className="h-12 animate-pulse rounded-xl bg-primary-gold/5" />
        ) : attention.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-emerald-300/85">
            <LuCircleCheck size={15} /> Nada esperando: tudo que foi pedido já saiu.
          </p>
        ) : (
          <>
            <ul className="flex flex-col gap-1.5" aria-label="Na fila agora">
              {attention.map((job) => (
                <JobRow key={job.id} job={job} now={now} services={services} maxAgeMs={maxAgeMs} />
              ))}
            </ul>
            {cancellable.length > 1 && (
              <div className="flex">
                <ConfirmButton
                  label={`Cancelar as ${cancellable.length} que não saíram`}
                  confirmLabel={`Confirmar: cancelar ${cancellable.length}`}
                  disabled={bulk}
                  onConfirm={() => void cancelMany(cancellable, "{n} impressões canceladas.")}
                  className="border-primary-gold/20 text-primary-gold/70 hover:border-invalid-color/50 hover:text-invalid-color"
                />
              </div>
            )}
          </>
        )}
        {stale.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-orange-300/25 px-3 py-2 text-xs text-orange-200/90">
            <span className="flex-1">
              {stale.length === 1 ? "1 impressão antiga ficou parada" : `${stale.length} impressões antigas ficaram paradas`} (mais de 6 h; o programa não imprime mais).
            </span>
            <ConfirmButton
              label="Tirar da fila"
              confirmLabel="Confirmar"
              disabled={bulk}
              onConfirm={() => void cancelMany(stale, "{n} impressões antigas tiradas da fila.")}
              className="border-orange-300/40 text-orange-200 hover:bg-orange-300/10"
            />
          </div>
        )}
        {can("pedidos.ver") && (
          <div className="flex flex-wrap items-center gap-2 border-t border-primary-gold/10 pt-3">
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
      </section>

      <section className="flex flex-col gap-3 rounded-2xl border border-primary-gold/15 bg-secondary-black/50 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-semibold text-primary-gold">
            <LuHistory size={18} className="text-primary-gold/70" /> Histórico de impressão
          </h2>
          <div role="radiogroup" aria-label="Período" className="flex gap-1 rounded-xl border border-primary-gold/20 bg-primary-black/40 p-1">
            {PERIODS.map((p) => (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={period === p.id}
                onClick={() => setPeriod(p.id)}
                className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs transition-colors ${period === p.id ? "bg-primary-gold font-semibold text-primary-black" : "text-primary-gold/60 hover:text-primary-gold"}`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div role="radiogroup" aria-label="Situação" className="flex flex-wrap gap-1.5">
          {STATE_CHIPS.filter((c) => c.id === "" || c.id === filter.state || counts[c.id] > 0).map((c) => {
            const on = filter.state === c.id;
            const n = c.id === "" ? counts.todos : counts[c.id];
            const warn = (c.id === "erro" || c.id === "antigo") && n > 0;
            return (
              <button
                key={c.id || "todas"}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setFilter((f) => ({ ...f, state: c.id }))}
                className={`cursor-pointer rounded-full border px-3 py-1 text-xs transition-colors ${
                  on ? "border-primary-gold bg-primary-gold font-semibold text-primary-black" : warn ? "border-orange-300/40 text-orange-200 hover:border-orange-300" : "border-primary-gold/20 text-primary-gold/70 hover:border-primary-gold/50"
                }`}
              >
                {c.label} <span className="tabular-nums opacity-70">{history === null ? "…" : n}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select value={filter.sector} onChange={(e) => setFilter((f) => ({ ...f, sector: e.target.value }))} aria-label="Setor" className={selectCls}>
            <option value="">Todos os setores</option>
            {historySectors.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <select value={filter.type} onChange={(e) => setFilter((f) => ({ ...f, type: e.target.value as JobType | "" }))} aria-label="Tipo" className={selectCls}>
            <option value="">Comandas, contas e testes</option>
            <option value="pedido">Só comandas</option>
            <option value="conta">Só contas</option>
            <option value="aviso">Só avisos</option>
            <option value="teste">Só testes</option>
          </select>
          <label className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-lg border border-primary-gold/25 bg-secondary-black/70 px-2.5 focus-within:border-primary-gold sm:max-w-56">
            <LuSearch size={13} className="shrink-0 text-primary-gold/60" />
            <input
              value={filter.search}
              onChange={(e) => setFilter((f) => ({ ...f, search: e.target.value.replace(/\D/g, "").slice(0, 6) }))}
              inputMode="numeric"
              placeholder="Comanda ou mesa"
              aria-label="Buscar pelo número da comanda ou da mesa"
              className="min-w-0 flex-1 bg-transparent text-xs text-primary-gold outline-none placeholder:text-primary-gold/45"
            />
          </label>
        </div>

        {history === null ? (
          <div className="h-12 animate-pulse rounded-xl bg-primary-gold/5" />
        ) : filtered.length === 0 ? (
          <p className="text-sm text-primary-gold/65">{history.length ? "Nenhuma impressão com esse filtro." : "Nenhuma impressão nesse período."}</p>
        ) : (
          <ul className="flex flex-col gap-1.5" aria-label="Histórico de impressão">
            {filtered.slice(0, shown).map((job) => (
              <JobRow key={job.id} job={job} now={now} services={services} maxAgeMs={maxAgeMs} />
            ))}
          </ul>
        )}
        {filtered.length > shown && (
          <button
            type="button"
            onClick={() => setShown((n) => n + PAGE)}
            className="cursor-pointer self-center rounded-xl border border-primary-gold/25 px-4 py-2 text-xs font-semibold text-primary-gold/80 hover:border-primary-gold/50 hover:text-primary-gold"
          >
            Mostrar mais ({filtered.length - shown} restantes)
          </button>
        )}
        {history !== null && history.length >= PERIOD_MAX[period] && (
          <p className="text-[11px] text-orange-200/80">Mostrando as {PERIOD_MAX[period]} mais recentes do período.</p>
        )}
        <p className="text-[11px] leading-relaxed text-primary-gold/60">
          O dia vira às 6h. Toque numa impressão para ver como ela sai no papel (sem acentos). Se a impressora falhar, o programa tenta de novo sozinho, esperando um pouco mais a cada vez. Reenviar cria uma cópia marcada como REENVIO.
        </p>
      </section>
    </>
  );
}
