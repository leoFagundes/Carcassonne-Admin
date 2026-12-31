/**
 * Grava as contas da mesa (tela Contas da mesa e o "Separar" do Ao vivo): cada
 * grupo de comandas vira uma conta, calculada como no fechamento (regras,
 * combos e desconto de consumo só entre as comandas dela). Imprimir: cada
 * conta sai como "conta impressa"; só separar: contas de 2+ comandas ficam
 * "em montagem". Uma falha não para as outras.
 * Regras puras em src/pedidos/tableContas.ts.
 */
import { billLinesFromOrders, computeBill, sharedOutOf, type Adjustment, type BillComanda, type BillOptions, type BillResult } from "@/pedidos/bill";
import type { AutoCombo, ClosingRules } from "@/pedidos/closingRules";
import { billPrintRows, MAX_COMANDAS_PER_CONTA, paidCents, printableFromBill } from "@/pedidos/contas";
import type { Comanda, ComandaOrder } from "@/pedidos/orders";
import { lockText, pendingDocFrom, type PendingConta } from "@/pedidos/pendingConta";
import { hasShared, syncShared, type SharedLine, type SharedOut } from "@/pedidos/sharedLines";
import { formatBRL } from "@/rental/money";
import { carryIn, hasExtras, trimState, withCortesias, type GroupPlan } from "@/pedidos/tableContas";
import type { CloseServices } from "./fechar/closeBill";

export type ContasSaveServices = Pick<CloseServices, "savePrintedConta" | "saveDraftConta" | "saveDraftContaAt" | "deletePendingConta" | "printConta" | "updatePendingConta">;

/**
 * O que veio de fora da conta do grupo: `from`, as contas de onde as comandas
 * podem ter vindo (levam junto cortesias, itens postos e combos só delas);
 * `cortesias`, as escolhidas nas Contas da mesa (por comanda); `was`, como as
 * contas eram (desfazer: a que volta às mesmas comandas recupera quem paga o
 * quê e a divisão de itens com outra conta).
 */
export type GroupExtra = { from?: PendingConta[]; cortesias?: Record<string, Adjustment[]>; was?: PendingConta[] };

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const sameIds = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
const withShared = (o: BillOptions, shared: SharedLine[]): BillOptions => {
  const next = { ...o, shared };
  if (!shared.length) delete (next as BillOptions).shared;
  return next;
};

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
): GroupResult {
  const lineIdsOf = (id: string) => new Set(billLinesFromOrders(orders[id] ?? []).map((l) => l.id));
  const gone = (pending?.comandaIds ?? []).filter((id) => !ids.includes(id));
  const dropLineIds = new Set(gone.flatMap((id) => [...lineIdsOf(id)]));
  const trimmed = trimState(pending, ids, dropLineIds);
  let state = carryIn(trimmed, ids, new Set(ids.flatMap((id) => [...lineIdsOf(id)])), extra.from ?? [], pending);
  const picks = Object.fromEntries(Object.entries(extra.cortesias ?? {}).filter(([id]) => ids.includes(id)));
  if (Object.keys(picks).length) state = { ...state, adjustments: withCortesias(state.adjustments, picks, lineIdsOf) };
  const old = extra.was?.find((p) => sameIds(p.comandaIds.filter((id) => byId.has(id)), ids));
  if (old && !sameJson(old.split, state.split)) state = { ...state, split: old.split };
  if (old && !sameJson(old.options.shared ?? [], state.options.shared ?? [])) state = { ...state, options: withShared(state.options, old.options.shared ?? []) };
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
  const billOf = (options: BillOptions) => computeBill(billComandas, { ...rules, combos: combos.filter((c) => c.active) }, state.adjustments, options);
  return { bill: billOf(state.options), state, comandas, carried, billOf };
}

type GroupResult = { bill: BillResult; state: ReturnType<typeof trimState>; comandas: Comanda[]; carried: boolean; /** A mesma conta com outras opções. */ billOf: (options: BillOptions) => BillResult };
type GroupsInput = Pick<SaveGroupsInput, "plans" | "byId" | "orders" | "rules" | "combos" | "from" | "cortesias" | "was">;

/**
 * As contas de um grupo, calculadas juntas: item dividido entre elas fica com o
 * mesmo valor nas duas pontas (a parte de cada uma acompanha o item, e a
 * divisão some das duas quando o item deixa de existir, como num combo).
 */
export function computeGroups(input: GroupsInput): GroupResult[] {
  const { plans, byId, orders, rules, combos, from, cortesias, was } = input;
  const list = plans.map((p) => groupBill(p.ids, p.pending, byId, orders, rules, combos, { from, cortesias, was }));
  if (!list.some((r) => hasShared(r.state.options))) return list;
  // A parte que uma conta recebe não muda o que ela manda; as voltas a mais são só por garantia
  for (let turn = 0; turn < 3; turn++) {
    const incoming = list.flatMap((r) => sharedOutOf(r.bill, r.state.options.shared));
    let changed = false;
    list.forEach((r, i) => {
      const ids = plans[i].ids;
      const shared = r.state.options.shared ?? [];
      const next = syncShared(shared, {
        ids,
        isOpen: (id) => byId.has(id),
        isMate: (id) => !ids.includes(id),
        // Conta que não está neste grupo: vale o que está gravado
        isReady: (id) => plans.some((p, k) => k !== i && p.ids.includes(id)),
        incoming: incoming.filter((x) => !ids.includes(x.fromId)),
        rows: new Map(r.bill.rows.flatMap((x) => (x.share?.dir === "out" ? [[x.share.id, { key: x.key, lineId: x.lineId, to: x.share.to }] as const] : []))),
      }).shared;
      if (sameJson(next, shared)) return;
      const options = withShared(r.state.options, next);
      list[i] = { ...r, state: { ...r.state, options }, bill: r.billOf(options), carried: true };
      changed = true;
    });
    if (!changed) break;
  }
  return list;
}

const numbersText = (list: number[]) => (list.length <= 1 ? String(list[0] ?? "") : `${list.slice(0, -1).join(", ")} e ${list[list.length - 1]}`);

/**
 * O que a mudança faz com contas que já têm pagamento ou item dividido, para
 * avisar antes de gravar. `blocked`: não dá para gravar por aqui.
 */
export function groupsImpact(input: GroupsInput, results = computeGroups(input)): { notes: string[]; blocked: string | null } {
  const { plans, byId } = input;
  const notes: string[] = [];
  let blocked: string | null = null;
  const before = plans.flatMap((p) => p.pending?.options.shared ?? []);
  const after = results.flatMap((r) => r.state.options.shared ?? []);
  // Divisões que deixam de existir (o item entrou num combo, ou saiu dele)
  const lost = before.filter((x): x is SharedOut => x.dir === "out" && !after.some((y) => y.dir === "out" && y.id === x.id));
  for (const x of lost) {
    const label = before.find((y) => y.dir === "in" && y.id === x.id);
    const what = `${label?.dir === "in" ? label.label : "um item"} da ${x.number} com a ${numbersText(x.to.map((t) => t.number))}`;
    if (x.to.some((t) => t.fixed || !byId.has(t.comandaId))) blocked = `Esta mudança mexe num combo e desfaria a divisão de ${what}, mas uma das contas já fechou.`;
    else notes.push(`Esta mudança mexe num combo e desfaz a divisão de ${what}: o item volta inteiro para a conta da ${x.number}.`);
  }
  const nums = (ids: string[]) => ids.map((id) => byId.get(id)?.number ?? 0);
  // Conta impressa que não ganhou nem perdeu comanda, mas mudou pela divisão
  const reprint = plans.filter((p, i) => p.status === "igual" && p.pending?.printedAt != null && !sameJson(p.pending.options.shared ?? [], results[i].state.options.shared ?? []));
  if (reprint.length) notes.push(`${reprint.length === 1 ? "A conta impressa" : "As contas impressas"} de ${reprint.map((p) => nums(p.ids).join(" + ")).join(" e de ")} também ${reprint.length === 1 ? "muda: volta" : "mudam: voltam"} para montagem.`);
  plans.forEach((p, i) => {
    if (!p.pending?.payments.length) return;
    const old = p.pending.comandaIds.filter((id) => byId.has(id));
    const entered = p.ids.filter((id) => !old.includes(id));
    const name = nums(old).join(" + ");
    if (entered.length) {
      const paid = paidCents(p.pending.payments);
      const left = results[i].bill.totalCents - paid;
      const now = left > 0 ? `passa a faltar ${formatBRL(left)}` : left < 0 ? `o pago passa do total em ${formatBRL(-left)}` : "não falta nada";
      notes.push(`A conta de ${name} já recebeu ${formatBRL(paid)}. Com a ${numbersText(nums(entered))}, ${now}.`);
    }
    // O valor de um item dividido mudou numa conta que já recebeu por ele
    const parts = (o: BillOptions) => (o.shared ?? []).filter((x) => x.dir === "in").map((x) => [x.id, x.comandaId, x.cents]);
    if (!sameJson(parts(p.pending.options), parts(results[i].state.options))) blocked ??= `Esta mudança mexe num item dividido com a conta de ${name}, que já tem pagamento lançado.`;
  });
  return { notes, blocked };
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
  /** Desfazer: como as contas eram antes. */
  was?: PendingConta[];
};

export type SaveGroupsResult = { printed: number; failed: { numbers: number[]; message: string }[] };

export async function saveGroups(input: SaveGroupsInput): Promise<SaveGroupsResult> {
  const { plans, drop, byId, orders, rules, combos, byName, sector, print, services } = input;
  const grupo = input.grupo ?? null;
  const from = input.from ?? [...plans.flatMap((p) => (p.pending ? [p.pending] : [])), ...drop];
  const result: SaveGroupsResult = { printed: 0, failed: [] };
  // Primeiro as contas antigas que somem (assim nenhuma comanda fica em duas contas)
  for (const p of drop) {
    // Conta com pagamento ou item dividido não some por aqui (as comandas presas nela não saem)
    if (lockText(p)) continue;
    try {
      await services.deletePendingConta(p.id);
    } catch (e) {
      console.error("Erro ao apagar a conta antiga:", e);
      result.failed.push({ numbers: p.numbers, message: "a conta antiga não foi apagada" });
    }
  }
  // Com mais comandas do que cabe numa conta, a gravação dela recusa (abaixo)
  const results = computeGroups({ plans, byId, orders, rules, combos, from, cortesias: input.cortesias, was: input.was });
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
      const { bill, state, comandas, carried } = results[index];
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
