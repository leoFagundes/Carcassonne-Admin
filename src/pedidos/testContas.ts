/**
 * Comandas de teste: o gerente marca a conta como teste ao fechar (ou depois,
 * em Contas, só no mesmo dia de trabalho; o master em qualquer dia). Ficam fora
 * do total do dia e das estatísticas, e dá para apagar todas de uma vez
 * (Contas → Comandas de teste). Cada conta apagada deixa um registro mínimo
 * (contasExcluidas): números, valor, quem fechou, quem marcou e quem apagou.
 */
import type { Conta } from "./contas";
import { workdayTurnHour } from "./turnHour";
import { workdayDate } from "./workday";

export const CONTAS_EXCLUIDAS = "contasExcluidas";

/** O que fica gravado de uma conta de teste apagada (o id é o da conta). */
export type DeletedContaRecord = {
  numbers: number[];
  tables: number[];
  workday: string;
  totalCents: number;
  closedByName: string;
  closedAt: number | null;
  testeByName: string;
};

export type DeletedConta = DeletedContaRecord & { id: string; deletedByName: string; deletedAt: number | null };

export type TestCleanup = { contaId: string; comandaIds: string[]; record: DeletedContaRecord };

/**
 * O que apagar de cada conta de teste: a conta e as comandas dela (com os
 * envios). Conta reaberta: as comandas já são de outra conta, só a conta sai.
 */
export function testCleanupPlan(contas: Conta[]): TestCleanup[] {
  return contas
    .filter((c) => c.teste)
    .map((c) => ({
      contaId: c.id,
      comandaIds: c.reopenedAt === null ? [...c.comandaIds] : [],
      record: { numbers: [...c.numbers], tables: [...c.tables], workday: c.workday, totalCents: c.totalCents, closedByName: c.closedByName, closedAt: c.closedAt, testeByName: c.testeByName },
    }));
}

/**
 * Marcar ou desmarcar como teste depois de fechada: só no mesmo dia de trabalho
 * do fechamento (até a virada do Caixa). O master pode em qualquer dia.
 */
export function testeProblem(conta: Pick<Conta, "closedAt">, now: number, master: boolean): string | null {
  if (master) return null;
  if (conta.closedAt === null) return "A conta ainda está sendo gravada.";
  if (workdayDate(conta.closedAt) !== workdayDate(now)) return `Só no mesmo dia de trabalho do fechamento (até as ${workdayTurnHour()}h). Depois disso, só o master muda.`;
  return null;
}

const ints = (v: unknown) => (Array.isArray(v) ? v.filter((n): n is number => typeof n === "number" && Number.isInteger(n)) : []);
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const ms = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (v && typeof v === "object" && typeof (v as { toMillis?: unknown }).toMillis === "function") return (v as { toMillis: () => number }).toMillis();
  return null;
};

export function sanitizeDeletedConta(id: string, raw: unknown): DeletedConta {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    id,
    numbers: ints(r.numbers),
    tables: ints(r.tables),
    workday: str(r.workday, 10),
    totalCents: typeof r.totalCents === "number" && Number.isInteger(r.totalCents) ? r.totalCents : 0,
    closedByName: str(r.closedByName, 60),
    closedAt: ms(r.closedAt),
    testeByName: str(r.testeByName, 60),
    deletedByName: str(r.deletedByName, 60),
    deletedAt: ms(r.deletedAt),
  };
}
