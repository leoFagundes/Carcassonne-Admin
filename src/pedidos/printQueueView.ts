/**
 * Aba Impressão (Pedidos): o que precisa de atenção agora e o histórico por
 * dia de trabalho, com filtros. Só cálculo, sem banco.
 */
import { businessDate } from "@/caixa/dates";
import { addDays } from "@/rental/dates";
import { WORKDAY_TURN_HOUR } from "./closingRules";
import { canCancelJob, isJobExpired, type PrintJob } from "./printJobs";

export type QueuePeriod = "hoje" | "ontem" | "7dias";
/** Situação na tela: "antigo" = não saiu e já passou de 6 h (o programa não imprime mais). */
export type JobState = "aguardando" | "imprimindo" | "erro" | "antigo" | "impresso" | "cancelado";
export type JobType = "pedido" | "conta" | "teste";
export type JobFilter = { state: JobState | ""; sector: string; type: JobType | ""; search: string };

/** Início (ms) do dia de trabalho: a virada é às 6h em Brasília (UTC−3, sem horário de verão). */
const workdayStartMs = (date: string) => Date.parse(`${date}T${String(WORKDAY_TURN_HOUR).padStart(2, "0")}:00:00-03:00`);

export function periodRange(period: QueuePeriod, now: number): { startMs: number; endMs: number | null } {
  const today = businessDate(new Date(now), WORKDAY_TURN_HOUR);
  if (period === "ontem") return { startMs: workdayStartMs(addDays(today, -1)), endMs: workdayStartMs(today) };
  if (period === "7dias") return { startMs: workdayStartMs(addDays(today, -6)), endMs: null };
  return { startMs: workdayStartMs(today), endMs: null };
}

export function jobState(job: PrintJob, now: number): JobState {
  if (job.status === "impresso" || job.status === "cancelado") return job.status;
  if (isJobExpired(job, now)) return "antigo";
  return job.status === "pendente" ? "aguardando" : job.status;
}

export function jobType(job: PrintJob): JobType {
  if (job.bill?.length) return "conta";
  if (job.orderId || job.kind === "comanda") return "pedido";
  return "teste";
}

const byOldest = (a: PrintJob, b: PrintJob) => (a.createdAt ?? Infinity) - (b.createdAt ?? Infinity);

/** Aguardando, imprimindo ou com erro, ainda no prazo: o mais velho primeiro. */
export function needsAttention(jobs: PrintJob[], now: number): PrintJob[] {
  return jobs.filter((j) => ["aguardando", "imprimindo", "erro"].includes(jobState(j, now))).sort(byOldest);
}

/** Antigos que ficaram parados na fila e ainda dá para tirar (cancelar). */
export function staleOpenJobs(jobs: PrintJob[], now: number): PrintJob[] {
  return jobs.filter((j) => jobState(j, now) === "antigo" && canCancelJob(j));
}

export function countByState(jobs: PrintJob[], now: number): Record<JobState | "todos", number> {
  const out = { todos: jobs.length, aguardando: 0, imprimindo: 0, erro: 0, antigo: 0, impresso: 0, cancelado: 0 };
  for (const j of jobs) out[jobState(j, now)]++;
  return out;
}

export function filterJobs(jobs: PrintJob[], f: JobFilter, now: number): PrintJob[] {
  const search = f.search.trim();
  return jobs.filter(
    (j) =>
      (!f.state || jobState(j, now) === f.state) &&
      (!f.sector || j.sector === f.sector) &&
      (!f.type || jobType(j) === f.type) &&
      (!search || (j.comanda ?? "").includes(search) || (j.table ?? "") === search),
  );
}
