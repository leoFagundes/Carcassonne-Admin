/**
 * Fechamento da noite (Pedidos → botão no topo): o que ficou pendurado no dia de
 * trabalho — comandas abertas, impressões que não saíram, contas não passadas
 * no Resumo do dia — e os números para conferir o Caixa. Só cálculo.
 */
import type { Conta } from "./contas";
import { daySummary, type DaySummary } from "./daySummary";
import { listingContas } from "./dayListing";
import type { Comanda } from "./orders";
import type { PrintJob } from "./printJobs";
import { jobState } from "./printQueueView";
import { workdayDate } from "./workday";

export type NightInput = {
  today: string;
  now: number;
  open: Pick<Comanda, "id" | "number" | "table" | "openedAt" | "totalCents">[];
  pending: { comandaIds: string[] }[];
  /** Fila aberta (pendente, imprimindo, erro). */
  jobs: PrintJob[];
  /** Contas do dia de trabalho. */
  contas: Conta[];
  /** Contas marcadas como passadas no Resumo do dia (este computador). */
  done: Set<string>;
  /** Regras → Fila de impressão (null = sem limite). Padrão: 6 h. */
  maxAgeMs?: number | null;
};

export type NightReport = {
  comandas: {
    ok: boolean;
    list: { id: string; number: number; table: number; totalCents: number; printed: boolean; oldDay: boolean }[];
    printedCount: number;
    oldCount: number;
  };
  impressao: { ok: boolean; waiting: number; errors: number; stale: number };
  notas: { ok: boolean; total: number; done: number; missingWithCpf: number };
  caixa: { totalCents: number; serviceCents: number; contas: number; payments: DaySummary["payments"] };
  allOk: boolean;
};

export function nightReport({ today, now, open, pending, jobs, contas, done, maxAgeMs }: NightInput): NightReport {
  const printedIds = new Set(pending.flatMap((p) => p.comandaIds));
  const list = open
    .map((c) => ({ id: c.id, number: c.number, table: c.table, totalCents: c.totalCents, printed: printedIds.has(c.id), oldDay: c.openedAt !== null && workdayDate(c.openedAt) < today }))
    .sort((a, b) => a.number - b.number);

  const states = jobs.map((j) => jobState(j, now, maxAgeMs));
  const impressao = {
    waiting: states.filter((s) => s === "aguardando" || s === "imprimindo").length,
    errors: states.filter((s) => s === "erro").length,
    stale: states.filter((s) => s === "antigo").length,
  };

  const valid = listingContas(contas);
  const missing = valid.filter((c) => !done.has(c.id));
  const notas = { total: valid.length, done: valid.length - missing.length, missingWithCpf: missing.filter((c) => c.cpf).length };

  const s = daySummary(contas);
  const report = {
    comandas: { ok: list.length === 0, list, printedCount: list.filter((c) => c.printed).length, oldCount: list.filter((c) => c.oldDay).length },
    impressao: { ok: impressao.waiting + impressao.errors + impressao.stale === 0, ...impressao },
    notas: { ok: missing.length === 0, ...notas },
    caixa: { totalCents: s.totalCents, serviceCents: s.serviceCents, contas: s.contas, payments: s.payments },
  };
  return { ...report, allOk: report.comandas.ok && report.impressao.ok && report.notas.ok };
}
