/**
 * Consulta rápida de comanda (tela do garçom): a prévia da conta, com o mesmo
 * cálculo do fechamento, e a última vez que o número fechou hoje.
 */
import { businessDate } from "@/caixa/dates";
import { billLinesFromOrders, computeBill, type BillResult } from "./bill";
import { WORKDAY_TURN_HOUR, type ClosingRules } from "./closingRules";
import type { Comanda, ComandaOrder } from "./orders";

/** Prévia da conta de uma comanda aberta: entrada do dia, combos automáticos, consumo e serviço (sem ajustes do gerente). */
export function comandaPreview(comanda: Comanda, orders: ComandaOrder[], rules: ClosingRules): BillResult {
  const bc = { id: comanda.id, number: comanda.number, table: comanda.table, openedAt: comanda.openedAt ?? Date.now(), lines: billLinesFromOrders(orders) };
  return computeBill([bc], rules, [], { service: true, autoCombos: true });
}

/** A que fechou por último no dia de trabalho de hoje (vira às 6h), ou null. */
export function lastClosedToday(comandas: Comanda[], now: number): Comanda | null {
  const today = businessDate(new Date(now), WORKDAY_TURN_HOUR);
  const closed = comandas.filter((c) => c.status === "fechada" && c.closedAt !== null && businessDate(new Date(c.closedAt), WORKDAY_TURN_HOUR) === today);
  return closed.sort((a, b) => (b.closedAt ?? 0) - (a.closedAt ?? 0))[0] ?? null;
}
