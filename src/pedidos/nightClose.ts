/**
 * Fechamento da noite (Pedidos → botão no topo): o que ficou pendurado no dia de
 * trabalho — comandas abertas, impressões que não saíram, contas que faltam
 * lançar no Catedral (ou que mudaram depois) — e os números para conferir o Caixa. Só cálculo.
 */
import type { Conta } from "./contas";
import { catedralSummary } from "./catedral";
import { daySummary, type DaySummary } from "./daySummary";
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
  /** Contas do dia de trabalho (com a marca de lançada no Catedral). */
  contas: Conta[];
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
  /** `fix`: lançadas que mudaram depois (corrigir no Catedral). */
  notas: { ok: boolean; total: number; done: number; missingWithCpf: number; fix: number };
  caixa: { totalCents: number; serviceCents: number; contas: number; payments: DaySummary["payments"] };
  allOk: boolean;
};

export function nightReport({ today, now, open, pending, jobs, contas, maxAgeMs }: NightInput): NightReport {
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

  const cat = catedralSummary(contas);
  const notas = { total: cat.total, done: cat.done, missingWithCpf: cat.missingWithCpf, fix: cat.fix.length };

  const s = daySummary(contas);
  const report = {
    comandas: { ok: list.length === 0, list, printedCount: list.filter((c) => c.printed).length, oldCount: list.filter((c) => c.oldDay).length },
    impressao: { ok: impressao.waiting + impressao.errors + impressao.stale === 0, ...impressao },
    notas: { ok: cat.missing.length === 0 && cat.fix.length === 0, ...notas },
    caixa: { totalCents: s.totalCents, serviceCents: s.serviceCents, contas: s.contas, payments: s.payments },
  };
  return { ...report, allOk: report.comandas.ok && report.impressao.ok && report.notas.ok };
}
