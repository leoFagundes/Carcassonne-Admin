/**
 * Resumo do dia (aba Contas): quanto entrou, por forma de pagamento, descontos e
 * cortesias (por motivo e por quem deu), cancelamentos e os itens mais pedidos.
 * Conta reaberta não conta; comanda cancelada só aparece nos cancelamentos.
 */
import type { Conta } from "./contas";

export type DaySummary = {
  totalCents: number;
  contas: number;
  comandas: number;
  /** Total ÷ comandas (arredondado). */
  ticketCents: number;
  serviceCents: number;
  reopened: number;
  payments: { name: string; cents: number; count: number }[];
  discounts: { reason: string; kind: "desconto" | "cortesia"; cents: number; count: number; by: string[] }[];
  /** Desconto automático na entrada por consumo. */
  consumoCents: number;
  canceledComandas: { numbers: number[]; reason: string; byName: string; cents: number }[];
  canceledItems: { label: string; qty: number; cents: number; reason: string }[];
  topItems: { label: string; qty: number; cents: number }[];
};

const TOP = 8;
const NO_REASON = "Sem motivo";

export function daySummary(contas: Conta[]): DaySummary {
  const valid = contas.filter((c) => c.reopenedAt === null && !c.canceled && !c.teste);
  const totalCents = valid.reduce((s, c) => s + c.totalCents, 0);
  const comandas = valid.reduce((s, c) => s + c.numbers.length, 0);

  const pay = new Map<string, { cents: number; count: number }>();
  for (const c of valid) for (const p of c.payments) {
    const x = pay.get(p.methodName) ?? { cents: 0, count: 0 };
    pay.set(p.methodName, { cents: x.cents + p.amountCents, count: x.count + 1 });
  }

  const disc = new Map<string, DaySummary["discounts"][number]>();
  const addDisc = (c: Conta, reason: string, kind: "desconto" | "cortesia", cents: number) => {
    if (cents <= 0) return;
    const r = reason.trim() || NO_REASON;
    const key = `${kind}:${r}`;
    const x = disc.get(key) ?? { reason: r, kind, cents: 0, count: 0, by: [] };
    const who = c.adjustments.filter((a) => (a.reason.trim() || NO_REASON) === r && (a.mode === "cortesia") === (kind === "cortesia")).map((a) => a.byName).filter(Boolean);
    disc.set(key, { ...x, cents: x.cents + cents, count: x.count + 1, by: [...new Set([...x.by, ...who])] });
  };
  let consumoCents = 0;
  const canceledItems: DaySummary["canceledItems"] = [];
  const top = new Map<string, { qty: number; cents: number }>();
  for (const c of valid) {
    for (const r of c.rows) {
      if (r.auto === "consumo") consumoCents += r.discountCents;
      else if (r.auto === "aniversariante" && r.discountCents > 0) addDisc(c, "Aniversariante (entrada)", "cortesia", r.discountCents);
      if (r.adjust === "cancelar") canceledItems.push({ label: r.label, qty: r.qty, cents: r.grossCents, reason: r.reason });
      else if (r.adjust === "cortesia") addDisc(c, r.reason, "cortesia", r.discountCents);
      else if (r.adjust === "valor" || r.adjust === "percentual") addDisc(c, r.reason, "desconto", r.discountCents);
      if (r.type !== "entrada" && r.adjust !== "cancelar") {
        const add = (label: string, qty: number, cents: number) => {
          const x = top.get(label) ?? { qty: 0, cents: 0 };
          top.set(label, { qty: x.qty + qty, cents: x.cents + cents });
        };
        // Parte de um item de outra conta: soma o valor, sem contar mais um item (nem a entrada de lá)
        if (r.share?.dir === "in") {
          if (r.share.of !== "entrada") add(r.label, 0, r.netCents);
          continue;
        }
        // Meio a meio: cada sabor conta meia pizza e metade do valor
        if (r.halves) {
          const first = Math.ceil(r.netCents / 2);
          add(r.halves[0], r.qty / 2, first);
          add(r.halves[1], r.qty / 2, r.netCents - first);
        } else add(r.label, r.qty, r.netCents);
      }
    }
    for (const a of c.contaAdjustments) addDisc(c, a.reason, a.mode === "cortesia" ? "cortesia" : "desconto", a.cents);
  }

  return {
    totalCents,
    contas: valid.length,
    comandas,
    ticketCents: comandas ? Math.round(totalCents / comandas) : 0,
    serviceCents: valid.reduce((s, c) => s + c.serviceCents, 0),
    reopened: contas.filter((c) => c.reopenedAt !== null).length,
    payments: [...pay.entries()].map(([name, x]) => ({ name, ...x })).sort((a, b) => b.cents - a.cents),
    discounts: [...disc.values()].sort((a, b) => b.cents - a.cents),
    consumoCents,
    canceledComandas: contas
      .filter((c) => c.canceled && c.reopenedAt === null)
      .map((c) => ({ numbers: c.numbers, reason: c.canceled!.reason, byName: c.closedByName, cents: c.rows.filter((r) => r.type !== "entrada").reduce((s, r) => s + r.grossCents, 0) })),
    canceledItems,
    topItems: [...top.entries()]
      .map(([label, x]) => ({ label, ...x }))
      .sort((a, b) => b.qty - a.qty || b.cents - a.cents || a.label.localeCompare(b.label, "pt-BR"))
      .slice(0, TOP),
  };
}
