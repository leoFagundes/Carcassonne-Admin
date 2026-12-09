/**
 * Comandas de teste: o gerente marca a conta como teste ao fechar (ou depois,
 * em Contas). Ficam fora do total do dia e das estatísticas, e dá para apagar
 * todas de uma vez (Contas → Comandas de teste).
 */
import type { Conta } from "./contas";

export type TestCleanup = { contaId: string; comandaIds: string[] };

/**
 * O que apagar de cada conta de teste: a conta e as comandas dela (com os
 * envios). Conta reaberta: as comandas já são de outra conta, só a conta sai.
 */
export function testCleanupPlan(contas: Conta[]): TestCleanup[] {
  return contas.filter((c) => c.teste).map((c) => ({ contaId: c.id, comandaIds: c.reopenedAt === null ? [...c.comandaIds] : [] }));
}
