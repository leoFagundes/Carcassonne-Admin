/**
 * Cancelar comanda (Ao vivo): aberta por engano, cliente desistiu... A comanda
 * fecha como uma conta de R$ 0, com cada item e a entrada marcados "cancelar"
 * e o motivo: fica registrada em Contas (quem, quando, por quê), não soma no
 * Caixa e dá para desfazer com o Reabrir. Sem banco e sem tela.
 */
import { billLinesFromOrders, computeBill, type Adjustment } from "./bill";
import { entradaPriceFor, type ClosingRules } from "./closingRules";
import { contaDocFrom, type ContaDoc } from "./contas";
import type { ComandaOrder } from "./orders";
import { contaWorkday } from "./workday";

export const CANCEL_REASONS = ["Aberta por engano", "Cliente desistiu", "Lançada na comanda errada"] as const;
const MAX_REASON = 60;

type ComandaLike = { id: string; number: number; table: number; openedAt: number | null; treino: boolean };

export function cancelComandaDoc(input: {
  comanda: ComandaLike;
  orders: ComandaOrder[];
  rules: ClosingRules;
  reason: string;
  byName: string;
  now: number;
}): Omit<ContaDoc, "closedBy" | "closedByName"> {
  const { comanda } = input;
  const reason = input.reason.trim().slice(0, MAX_REASON);
  const lines = billLinesFromOrders(input.orders);
  const why = `Comanda cancelada: ${reason}`.slice(0, 80);
  const adj = (target: Adjustment["target"], i: number): Adjustment => ({ id: `cancel${i}`, target, mode: "cancelar", amount: 0, reason: why, byName: input.byName });
  const adjustments: Adjustment[] = [
    ...lines.map((l, i) => adj({ kind: "linha", lineId: l.id, qty: l.qty }, i)),
    ...(entradaPriceFor(input.rules, comanda.openedAt ?? input.now) > 0 ? [adj({ kind: "entrada", comandaId: comanda.id }, lines.length)] : []),
  ];
  const options = { service: false, autoCombos: false, consumo: false, skipCombos: [] };
  const bill = computeBill([{ id: comanda.id, number: comanda.number, table: comanda.table, openedAt: comanda.openedAt ?? input.now, lines }], input.rules, adjustments, options);
  const { closedBy: _a, closedByName: _b, ...doc } = contaDocFrom({
    bill,
    treino: comanda.treino,
    comandas: [comanda],
    workday: contaWorkday([comanda], input.now),
    options,
    rules: input.rules,
    adjustments,
    split: { mode: "livre", shares: [] },
    payments: [],
    closedBy: "",
    closedByName: "",
    canceled: { reason },
  });
  void _a;
  void _b;
  return doc;
}

/** O que impede cancelar (null = pode). `joinedWith`: outras comandas da mesma conta (junta). */
export function cancelProblem(x: { reason: string; typed: string; number: number; joinedWith: number[]; shared?: boolean }): string | null {
  if (x.joinedWith.length) return `Esta comanda está numa conta junta com ${x.joinedWith.join(", ")}: separe no fechamento antes de cancelar.`;
  if (x.shared) return "Esta comanda tem item dividido com outra conta: desfaça a divisão no fechamento antes de cancelar.";
  if (!x.reason.trim()) return "Diga o motivo do cancelamento.";
  if (x.typed.trim() !== String(x.number)) return `Digite ${x.number} para confirmar.`;
  return null;
}
