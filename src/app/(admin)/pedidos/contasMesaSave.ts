/**
 * Grava as contas da mesa (tela Contas da mesa e o "Separar" do Ao vivo): cada
 * grupo de comandas vira uma conta, calculada como no fechamento (regras,
 * combos e desconto de consumo só entre as comandas dela). Imprimir: cada
 * conta sai como "conta impressa"; só separar: contas de 2+ comandas ficam
 * "em montagem". Uma falha não para as outras.
 * Regras puras em src/pedidos/tableContas.ts.
 */
import { billLinesFromOrders, computeBill, type Adjustment, type BillComanda, type BillResult } from "@/pedidos/bill";
import type { AutoCombo, ClosingRules } from "@/pedidos/closingRules";
import { billPrintRows, MAX_COMANDAS_PER_CONTA, printableFromBill } from "@/pedidos/contas";
import type { Comanda, ComandaOrder } from "@/pedidos/orders";
import { pendingDocFrom, type PendingConta } from "@/pedidos/pendingConta";
import { carryIn, hasExtras, trimState, withCortesias, type GroupPlan } from "@/pedidos/tableContas";
import type { CloseServices } from "./fechar/closeBill";

export type ContasSaveServices = Pick<CloseServices, "savePrintedConta" | "saveDraftConta" | "saveDraftContaAt" | "deletePendingConta" | "printConta" | "updatePendingConta">;

/**
 * O que veio de fora da conta do grupo: `from`, as contas de onde as comandas
 * podem ter vindo (levam junto cortesias, itens postos e combos só delas);
 * `cortesias`, as escolhidas nas Contas da mesa (por comanda).
 */
export type GroupExtra = { from?: PendingConta[]; cortesias?: Record<string, Adjustment[]> };

/**
 * A conta de um grupo, calculada agora (o que a conta antiga tinha só das
 * comandas que saíram fica de fora; o que é das que chegaram vem junto).
 * `carried`: veio algo de fora (precisa gravar mesmo com as mesmas comandas).
 */
export function groupBill(
  ids: string[],
  pending: PendingConta | null,
  byId: Map<string, Comanda>,
  orders: Record<string, ComandaOrder[]>,
  rules: ClosingRules,
  combos: AutoCombo[],
  extra: GroupExtra = {},
): { bill: BillResult; state: ReturnType<typeof trimState>; comandas: Comanda[]; carried: boolean } {
  const lineIdsOf = (id: string) => new Set(billLinesFromOrders(orders[id] ?? []).map((l) => l.id));
  const gone = (pending?.comandaIds ?? []).filter((id) => !ids.includes(id));
  const dropLineIds = new Set(gone.flatMap((id) => [...lineIdsOf(id)]));
  const trimmed = trimState(pending, ids, dropLineIds);
  let state = carryIn(trimmed, ids, new Set(ids.flatMap((id) => [...lineIdsOf(id)])), extra.from ?? [], pending);
  const picks = Object.fromEntries(Object.entries(extra.cortesias ?? {}).filter(([id]) => ids.includes(id)));
  if (Object.keys(picks).length) state = { ...state, adjustments: withCortesias(state.adjustments, picks, lineIdsOf) };
  const carried = state !== trimmed;
  const comandas = ids.map((id) => byId.get(id)).filter((c): c is Comanda => !!c);
  const billComandas: BillComanda[] = comandas.map((c) => ({
    id: c.id,
    number: c.number,
    table: c.table,
    openedAt: c.openedAt ?? Date.now(),
    lines: billLinesFromOrders(orders[c.id] ?? []),
    aniversariante: c.aniversariante,
  }));
  const bill = computeBill(billComandas, { ...rules, combos: combos.filter((c) => c.active) }, state.adjustments, state.options);
  return { bill, state, comandas, carried };
}

export type SaveGroupsInput = {
  plans: GroupPlan[];
  drop: PendingConta[];
  byId: Map<string, Comanda>;
  orders: Record<string, ComandaOrder[]>;
  rules: ClosingRules;
  combos: AutoCombo[];
  byName: string;
  /** Impressora da conta. */
  sector: string;
  print: boolean;
  services: ContasSaveServices;
  /** Mesa separada (2+ contas): todas levam este grupo e o número da conta. Uma conta só: null (sai do grupo). */
  grupo?: string | null;
  /** Imprimir: conta já impressa e igual sai de novo quando isto diz (pedido novo depois, ou "imprimir tudo"). */
  reprint?: (p: PendingConta) => boolean;
  /** Contas de onde as comandas podem ter vindo (padrão: as dos planos e as que somem). */
  from?: PendingConta[];
  /** Cortesias escolhidas nas Contas da mesa, por comanda. */
  cortesias?: Record<string, Adjustment[]>;
};

export type SaveGroupsResult = { printed: number; failed: { numbers: number[]; message: string }[] };

export async function saveGroups(input: SaveGroupsInput): Promise<SaveGroupsResult> {
  const { plans, drop, byId, orders, rules, combos, byName, sector, print, services } = input;
  const grupo = input.grupo ?? null;
  const from = input.from ?? [...plans.flatMap((p) => (p.pending ? [p.pending] : [])), ...drop];
  const result: SaveGroupsResult = { printed: 0, failed: [] };
  // Primeiro as contas antigas que somem (assim nenhuma comanda fica em duas contas)
  for (const p of drop) {
    // Conta com pagamento não some por aqui (a tela já trava as comandas dela)
    if (p.payments.length) continue;
    try {
      await services.deletePendingConta(p.id);
    } catch (e) {
      console.error("Erro ao apagar a conta antiga:", e);
      result.failed.push({ numbers: p.numbers, message: "a conta antiga não foi apagada" });
    }
  }
  for (const [index, plan] of plans.entries()) {
    const { pending, status, ids } = plan;
    const grupoN = index + 1;
    // Conta que não precisa gravar de novo: só acerta o grupo, se mudou
    const keepGrupo = async () => {
      if (!pending || ((pending.grupo ?? null) === grupo && (!grupo || pending.grupoN === grupoN))) return;
      await services.updatePendingConta(pending.id, { grupo: grupo ?? "", grupoN: grupo ? grupoN : 0 });
    };
    const numbers = ids.map((id) => byId.get(id)?.number ?? 0);
    try {
      if (ids.length > MAX_COMANDAS_PER_CONTA) throw new Error(`No máximo ${MAX_COMANDAS_PER_CONTA} comandas numa conta.`);
      const { bill, state, comandas, carried } = groupBill(ids, pending, byId, orders, rules, combos, { from, cortesias: input.cortesias });
      const same = status === "igual" && !carried;
      const printedSame = same && !!pending && pending.printedAt !== null && !(print && input.reprint?.(pending));
      if (!print) {
        // Só separar: impressa que não mudou fica como está
        if (printedSame) {
          await keepGrupo();
          continue;
        }
        // Sozinha fora de grupo, sem nada de quem fecha, não precisa de conta; dentro do grupo fica gravada (a separação não se perde)
        if (ids.length === 1 && !grupo && !hasExtras(state)) {
          if (pending) await services.deletePendingConta(pending.id);
          continue;
        }
        if (same && pending?.printedAt === null) {
          await keepGrupo();
          continue;
        }
      } else if (printedSame) {
        await keepGrupo();
        continue;
      }

      const doc = pendingDocFrom({
        treino: comandas.every((c) => c.treino),
        comandas: comandas.map((c) => ({ id: c.id, number: c.number, table: c.table, orderCount: orders[c.id]?.length ?? c.orderCount })),
        options: state.options,
        adjustments: state.adjustments,
        split: state.split,
        payments: state.payments,
        bill,
        byName,
        grupo,
        grupoN,
      });
      if (!print) {
        if (pending) await services.saveDraftContaAt(pending.id, doc);
        else await services.saveDraftConta(doc);
        continue;
      }
      await services.savePrintedConta(pending?.id ?? null, doc);
      await services.printConta({
        sector,
        numbers: comandas.map((c) => c.number),
        tables: comandas.map((c) => c.table),
        rows: billPrintRows(printableFromBill(bill), { serviceOn: state.options.service }),
      });
      result.printed++;
    } catch (e) {
      console.error("Erro ao gravar a conta da mesa:", e);
      result.failed.push({ numbers, message: e instanceof Error && /^No máximo/.test(e.message) ? e.message : "não foi possível gravar (confira a internet)" });
    }
  }
  return result;
}

/** Os pedidos de uma comanda, uma vez (para o Separar, que não fica escutando). */
export function ordersOnce(subscribe: CloseServices["subscribeComandaOrders"], comandaId: string): Promise<ComandaOrder[]> {
  return new Promise((resolve, reject) => {
    let stop: (() => void) | null = null;
    let done = false;
    stop = subscribe(
      comandaId,
      (list) => {
        if (done) return;
        done = true;
        resolve(list);
        setTimeout(() => stop?.(), 0);
      },
      (e) => {
        if (done) return;
        done = true;
        reject(e);
      },
    );
  });
}
