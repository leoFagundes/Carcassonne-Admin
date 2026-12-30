/**
 * Cancelar ou transferir unidades de um item já lançado, com a comanda aberta.
 * O envio não muda: ganha um registro em "canceled" (gerente) ou "moved"
 * (quem fecha conta) e a conta conta só o que sobrou. A transferência cria um
 * envio na comanda de destino que não imprime ("veio da 1001").
 */
import { liveQty, lineTotalCents, MAX_COMANDA, MAX_TABLE, splitBySector, type ComandaOrder, type LineEvent, type OrderLine } from "./orders";
import type { PrintJobItem } from "./printJobs";

type OrderLike = Pick<ComandaOrder, "id" | "number" | "items" | "canceled" | "moved">;

export const ITEM_CANCEL_REASONS = ["Saiu errado", "Cliente desistiu", "Demorou demais"] as const;

const lineOf = (o: OrderLike, key: string) => o.items.find((l) => l.key === key && l.tag !== "obs") ?? null;

function qtyProblem(o: OrderLike, key: string, qty: number, verb: string): string | null {
  const line = lineOf(o, key);
  if (!line) return "Esse item não está mais neste envio.";
  if (!Number.isInteger(qty) || qty < 1) return `Escolha quantos ${verb}.`;
  const left = liveQty(o, line);
  if (qty > left) return left ? `Só tem ${left} de ${line.name} para ${verb}.` : `Não sobrou ${line.name} para ${verb}.`;
  return null;
}

export function cancelLineProblem(o: OrderLike, key: string, qty: number, reason: string): string | null {
  return qtyProblem(o, key, qty, "cancelar") ?? (reason.trim() ? null : "Diga o motivo do cancelamento.");
}

/** Destino que não está aberto: a transferência abre a comanda na mesa informada. */
export type MoveOpening = { opening: true; number: number; table: number | null };

export function moveLineProblem(o: OrderLike & { comandaId?: string }, key: string, qty: number, to: { id: string; number: number } | MoveOpening | null): string | null {
  if (!to) return "Digite a comanda que recebe o item.";
  if ("opening" in to) {
    if (!Number.isInteger(to.number) || to.number < 1 || to.number > MAX_COMANDA) return "Número de comanda inválido.";
    if (to.number === o.number) return "Escolha outra comanda.";
    if (to.table === null) return `A ${to.number} não está aberta: informe a mesa para abrir.`;
    if (!Number.isInteger(to.table) || to.table < 1 || to.table > MAX_TABLE) return `Mesa de 1 a ${MAX_TABLE}.`;
    return qtyProblem(o, key, qty, "transferir");
  }
  if (to.number === o.number) return "Escolha outra comanda.";
  return qtyProblem(o, key, qty, "transferir");
}

const append = (map: Record<string, LineEvent[]>, key: string, e: LineEvent) => ({ ...map, [key]: [...(map[key] ?? []), e] });
const partOf = (line: OrderLine, qty: number): OrderLine => ({ ...line, qty });

/** O novo "canceled" do envio e quanto sai do total e da contagem da comanda. */
export function planCancel(input: { order: OrderLike; key: string; qty: number; reason: string; byName: string; now: number }) {
  const line = lineOf(input.order, input.key)!;
  const part = partOf(line, input.qty);
  return {
    canceled: append(input.order.canceled, input.key, { qty: input.qty, reason: input.reason.trim(), byName: input.byName, at: input.now }),
    deltaCents: -lineTotalCents(part),
    deltaItems: -input.qty,
  };
}

/** O novo "moved" da origem, o envio que nasce no destino e quanto entra no destino. */
export function planMove(input: { order: OrderLike; key: string; qty: number; to: { id: string; number: number; table: number }; toOrderId: string; byName: string; now: number }) {
  const line = lineOf(input.order, input.key)!;
  const part = partOf(line, input.qty);
  const cents = lineTotalCents(part);
  return {
    moved: append(input.order.moved, input.key, { qty: input.qty, toNumber: input.to.number, toOrderId: input.toOrderId, byName: input.byName, at: input.now }),
    deltaCents: cents,
    deltaItems: input.qty,
    newOrder: {
      comandaId: input.to.id,
      number: input.to.number,
      table: input.to.table,
      waiterName: input.byName,
      totalCents: cents,
      items: [part],
      printJobIds: [] as string[],
      transfer: { fromNumber: input.order.number, fromOrderId: input.order.id },
    },
  };
}

/** Papel "CANCELAR" para cada setor que preparou o item (o que não imprime não avisa). */
export function cancelNoticeJobs(input: { order: OrderLike; key: string; qty: number; reason: string; byName: string; sectorOrder: string[] }): { sector: string; items: PrintJobItem[]; notes: string }[] {
  const line = lineOf(input.order, input.key);
  if (!line) return [];
  return splitBySector([partOf(line, input.qty)], input.sectorOrder).map((g) => ({
    sector: g.sector,
    items: [{ qty: 0, name: "*** CANCELAR ***", obs: true }, ...g.items],
    notes: `Motivo: ${input.reason.trim()} (${input.byName})`,
  }));
}
