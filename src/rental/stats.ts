import { returnedLate } from "./returns";
import type { RentalOrderType, RentalType, VideoPurchase } from "@/types";

/**
 * Estatísticas do aluguel (aba Configurações → Estatísticas → Aluguel).
 * Funções puras; datas "YYYY-MM-DD" no fuso de São Paulo, dinheiro em centavos.
 * O período é pela data de retirada (`startDate`) do aluguel.
 */

export type RentalStatsPeriod = "30d" | "3m" | "6m" | "1y" | "all";

const PERIOD_DAYS: Record<Exclude<RentalStatsPeriod, "all">, number> = {
  "30d": 30,
  "3m": 90,
  "6m": 180,
  "1y": 365,
};

/** Data SP ("YYYY-MM-DD") de um instante em ms. */
export function spDate(ms: number): string {
  return new Date(ms).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
}

/** Primeiro dia do período (inclusive), ou null para "desde o início". */
export function periodStart(period: RentalStatsPeriod, today: string): string | null {
  if (period === "all") return null;
  const d = new Date(`${today}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - PERIOD_DAYS[period]);
  return d.toISOString().slice(0, 10);
}

/** Aluguéis com retirada a partir de `start` (reservas futuras entram). */
export function rentalsFrom<T extends Pick<RentalType, "startDate">>(rentals: T[], start: string | null): T[] {
  return start ? rentals.filter((r) => r.startDate >= start) : rentals;
}

const isCanceled = (r: Pick<RentalType, "status">) => r.status === "canceled";

export interface RentalSummary {
  /** Aluguéis não cancelados. */
  rentals: number;
  canceled: number;
  /** Receita total dos não cancelados: jogos + vídeos de como jogar. */
  revenue: number;
  /** Só o aluguel dos jogos (preço do aluguel, já com desconto). */
  rentalRevenue: number;
  /** Só os pacotes de vídeo (no pedido, no balcão ou comprados depois). */
  videoRevenue: number;
  /** Devolvido aos clientes (reembolsos concluídos no período, inclusive de vídeos comprados depois). */
  refunded: number;
  returned: number;
  /** Devolvidos depois do prazo. */
  lateReturns: number;
  /** % dos devolvidos que voltaram atrasados (0–100, inteiro). */
  lateRate: number;
  /** Clientes diferentes com aluguel não cancelado. */
  customers: number;
}

type SummaryPurchase = Pick<VideoPurchase, "status" | "amount" | "refundedAt">;

export function rentalSummary(
  rentals: Pick<RentalType, "status" | "price" | "dueDate" | "returnedAt" | "returnedOn" | "customerUid" | "video">[],
  orders: Pick<RentalOrderType, "payment">[],
  start: string | null,
  purchases: SummaryPurchase[] = [],
): RentalSummary {
  const active = rentals.filter((r) => !isCanceled(r));
  const returned = rentals.filter((r) => r.status === "returned");
  // Pela data em que o cliente devolveu (a conferência pode ser dias depois).
  const lateReturns = returned.filter(returnedLate).length;
  const refunded = orders
    .flatMap((o) => o.payment?.refunds ?? [])
    .filter((f) => !start || spDate(f.at) >= start)
    .reduce((sum, f) => sum + f.amount, 0);
  const purchaseRefunds = purchases
    .filter((p) => p.status === "refunded" && p.refundedAt !== undefined && (!start || spDate(p.refundedAt) >= start))
    .reduce((sum, p) => sum + p.amount, 0);
  const rentalRevenue = active.reduce((sum, r) => sum + (r.price || 0), 0);
  const videoRevenue = active.reduce((sum, r) => sum + videoPaid(r), 0);
  return {
    rentals: active.length,
    canceled: rentals.length - active.length,
    revenue: rentalRevenue + videoRevenue,
    rentalRevenue,
    videoRevenue,
    refunded: refunded + purchaseRefunds,
    returned: returned.length,
    lateReturns,
    lateRate: returned.length ? Math.round((lateReturns / returned.length) * 100) : 0,
    customers: new Set(active.map((r) => r.customerUid)).size,
  };
}

/** Valor pago pelos vídeos de um aluguel (0 se grátis, recusado ou sem vídeos). */
const videoPaid = (r: Pick<RentalType, "video">) => (r.video?.status === "included" ? r.video.price || 0 : 0);

export interface VideoStats {
  revenue: number;
  /** Aluguéis com o pacote pago. */
  paid: number;
  /** Aluguéis com os vídeos grátis. */
  free: number;
  /** Ofereceu o pacote pago e o cliente não quis (e não comprou depois). */
  declined: number;
  /** % dos pacotes pagos oferecidos que foram vendidos (0–100, inteiro). */
  attachRate: number;
  /** De onde veio a venda: no pedido do site, no balcão ou comprado depois. */
  bySource: { order: number; counter: number; later: number };
  /** Por jogo, do que mais vendeu para o que menos. */
  games: { name: string; vendas: number; recusas: number; receita: number }[];
}

/** Pacotes de vídeo de como jogar nos aluguéis não cancelados. */
export function videoStats(rentals: Pick<RentalType, "status" | "video" | "gameId" | "gameName">[], limit = 8): VideoStats {
  const out: VideoStats = { revenue: 0, paid: 0, free: 0, declined: 0, attachRate: 0, bySource: { order: 0, counter: 0, later: 0 }, games: [] };
  const byGame = new Map<string, { name: string; vendas: number; recusas: number; receita: number }>();
  for (const r of rentals) {
    if (isCanceled(r) || !r.video) continue;
    const game = byGame.get(r.gameId) ?? { name: r.gameName, vendas: 0, recusas: 0, receita: 0 };
    if (r.video.status === "declined") {
      out.declined++;
      game.recusas++;
    } else if (videoPaid(r) > 0) {
      out.paid++;
      out.revenue += videoPaid(r);
      game.vendas++;
      game.receita += videoPaid(r);
      const source = r.video.source;
      if (source === "order" || source === "counter" || source === "later") out.bySource[source]++;
    } else {
      out.free++;
      continue;
    }
    byGame.set(r.gameId, game);
  }
  const offered = out.paid + out.declined;
  out.attachRate = offered ? Math.round((out.paid / offered) * 100) : 0;
  out.games = [...byGame.values()]
    .sort((a, b) => b.vendas - a.vendas || b.receita - a.receita || a.name.localeCompare(b.name))
    .slice(0, limit);
  return out;
}

/** Jogos mais alugados (não cancelados), do mais para o menos. */
export function topGames(
  rentals: Pick<RentalType, "status" | "gameId" | "gameName">[],
  limit = 10,
): { name: string; aluguéis: number }[] {
  const count = new Map<string, { name: string; n: number }>();
  for (const r of rentals) {
    if (isCanceled(r)) continue;
    const entry = count.get(r.gameId) ?? { name: r.gameName, n: 0 };
    entry.n++;
    count.set(r.gameId, entry);
  }
  return [...count.values()]
    .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name))
    .slice(0, limit)
    .map(({ name, n }) => ({ name, aluguéis: n }));
}

/** Clientes que mais alugaram (não cancelados). */
export function topCustomers(
  rentals: Pick<RentalType, "status" | "customerUid" | "customer">[],
  limit = 5,
): { uid: string; name: string; count: number }[] {
  const count = new Map<string, { name: string; count: number }>();
  for (const r of rentals) {
    if (isCanceled(r)) continue;
    const entry = count.get(r.customerUid) ?? { name: r.customer.name, count: 0 };
    entry.count++;
    count.set(r.customerUid, entry);
  }
  return [...count.entries()]
    .map(([uid, v]) => ({ uid, ...v }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, limit);
}

const MONTHS = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

/** Aluguéis não cancelados por mês de retirada, no ano. */
export function monthlyRentals(
  rentals: Pick<RentalType, "status" | "startDate">[],
  year: number,
): { name: string; aluguéis: number }[] {
  const counts = Array(12).fill(0) as number[];
  for (const r of rentals) {
    if (isCanceled(r) || Number(r.startDate.slice(0, 4)) !== year) continue;
    counts[Number(r.startDate.slice(5, 7)) - 1]++;
  }
  return MONTHS.map((name, i) => ({ name, aluguéis: counts[i] }));
}

/** Situação: devolvidos, em andamento (aguardando/reservado/retirado) e cancelados. */
export function statusBreakdown(rentals: Pick<RentalType, "status">[]): {
  returned: number;
  ongoing: number;
  canceled: number;
} {
  let returned = 0;
  let canceled = 0;
  for (const r of rentals) {
    if (r.status === "returned") returned++;
    else if (r.status === "canceled") canceled++;
  }
  return { returned, ongoing: rentals.length - returned - canceled, canceled };
}

/** Quem cancelou: cliente, admin ou o sistema (prazo de pagamento esgotado). */
export function cancelBreakdown(rentals: Pick<RentalType, "status" | "canceledBy">[]): {
  customer: number;
  admin: number;
  system: number;
} {
  const out = { customer: 0, admin: 0, system: 0 };
  for (const r of rentals) {
    if (r.status !== "canceled") continue;
    out[r.canceledBy ?? "admin"]++;
  }
  return out;
}

/**
 * Como os pedidos foram pagos: balcão, Pix, cartão ou saldo do Mercado Pago.
 * Pedidos online que nunca foram pagos não entram.
 */
export function paymentBreakdown(orders: Pick<RentalOrderType, "paymentMode" | "payment">[]): {
  counter: number;
  pix: number;
  card: number;
  other: number;
} {
  const out = { counter: 0, pix: 0, card: 0, other: 0 };
  for (const o of orders) {
    if (o.paymentMode !== "online") {
      out.counter++;
      continue;
    }
    const p = o.payment;
    if (!p?.providerPaymentId || !p.paidAt) continue;
    out[p.method ?? "other"]++;
  }
  return out;
}

/**
 * De onde vieram os pedidos (site × balcão) e as cortesias do balcão, com o
 * valor que o pub deixou de receber.
 */
export function originBreakdown(orders: Pick<RentalOrderType, "origin" | "counterPayment">[]): {
  site: number;
  admin: number;
  courtesy: number;
  waived: number;
} {
  const out = { site: 0, admin: 0, courtesy: 0, waived: 0 };
  for (const o of orders) {
    if (o.origin === "admin") out.admin++;
    else out.site++;
    if (o.counterPayment?.kind === "courtesy") {
      out.courtesy++;
      out.waived += o.counterPayment.waived ?? 0;
    }
  }
  return out;
}

/** Pedidos com retirada a partir de `start`. */
export function ordersFrom<T extends Pick<RentalOrderType, "startDate">>(orders: T[], start: string | null): T[] {
  return start ? orders.filter((o) => o.startDate >= start) : orders;
}

/**
 * Tarifas do Mercado Pago nos pedidos pagos online: bruto pago, tarifa e
 * líquido que caiu na conta. `missing` = pagos sem a tarifa guardada (pedidos
 * antigos; o detalhe do pedido tem "Consultar no Mercado Pago" para completar).
 */
type FeePurchase = Pick<VideoPurchase, "amount" | "providerPaymentId" | "paidAt" | "fee" | "advanceFee" | "netAmount">;

/** Taxas de um pagamento, separadas (centavos). */
export interface FeeSplit {
  /** Tarifa de venda (o custo de vender no cartão/Pix). */
  sale: number;
  /** Antecipação: receber o cartão na hora em vez de esperar o prazo. */
  advance: number;
  /** Tudo o que o Mercado Pago descontou (venda + antecipação). */
  total: number;
  /** O que caiu na conta do pub. */
  net: number;
}

/**
 * Separa as taxas de um pagamento. Com o líquido do Mercado Pago, o total é o
 * que faltou (valor − líquido), então os números sempre fecham a conta. A
 * antecipação vem guardada nos pagamentos novos; nos antigos é o que sobra
 * depois da tarifa de venda.
 */
export function feeSplit(payment: { amount: number; fee: number; advanceFee?: number; netAmount?: number }): FeeSplit {
  const { amount, fee } = payment;
  const net = payment.netAmount ?? amount - fee - (payment.advanceFee ?? 0);
  const total = amount - net;
  const advance = Math.min(total, payment.advanceFee ?? Math.max(0, total - fee));
  return { sale: total - advance, advance, total, net };
}

/** Compras avulsas de vídeo no período (pela data do pagamento, ou da criação se não pagou). */
export function purchasesFrom<T extends Pick<VideoPurchase, "paidAt" | "createdAt">>(purchases: T[], start: string | null): T[] {
  return start ? purchases.filter((p) => spDate(p.paidAt ?? p.createdAt) >= start) : purchases;
}

export function paymentFees(
  orders: Pick<RentalOrderType, "paymentMode" | "payment" | "total">[],
  /** Compras de vídeo feitas depois (pagas à parte, com taxa própria). */
  purchases: FeePurchase[] = [],
): {
  paidOnline: number;
  gross: number;
  /** Tudo o que o Mercado Pago descontou (saleFees + advanceFees). */
  fees: number;
  /** Tarifas de venda. */
  saleFees: number;
  /** Antecipações do cartão (receber na hora). */
  advanceFees: number;
  /** Quantos pagamentos tiveram antecipação. */
  advanced: number;
  net: number;
  missing: number;
  /** Bruto só dos pedidos com a tarifa guardada (base da porcentagem). */
  grossKnown: number;
} {
  const out = { paidOnline: 0, gross: 0, fees: 0, saleFees: 0, advanceFees: 0, advanced: 0, net: 0, missing: 0, grossKnown: 0 };
  const add = (payment: Parameters<typeof feeSplit>[0]) => {
    const split = feeSplit(payment);
    out.fees += split.total;
    out.saleFees += split.sale;
    out.advanceFees += split.advance;
    if (split.advance > 0) out.advanced++;
    out.net += split.net;
    out.grossKnown += payment.amount;
  };
  for (const o of orders) {
    const p = o.payment;
    if (o.paymentMode !== "online" || !p?.providerPaymentId || !p.paidAt) continue;
    out.paidOnline++;
    out.gross += o.total;
    if (p.fee === undefined) {
      out.missing++;
      continue;
    }
    add({ amount: o.total, fee: p.fee, advanceFee: p.advanceFee, netAmount: p.netAmount });
  }
  for (const p of purchases) {
    if (!p.providerPaymentId || !p.paidAt) continue;
    out.paidOnline++;
    out.gross += p.amount;
    if (p.fee === undefined) {
      out.missing++;
      continue;
    }
    add({ amount: p.amount, fee: p.fee, advanceFee: p.advanceFee, netAmount: p.netAmount });
  }
  return out;
}
