/**
 * Pagamentos na mesa (Calculadora): valores fixos ("fulano paga R$ 50",
 * "fulano paga R$ 30 da comanda 1002"), pagamentos de cada parte (dinheiro na
 * mão com troco, cartão, Pix…) e redividir o que falta. Só contas: a tela
 * guarda o estado e o fechamento recebe o resultado.
 */
import type { CashKind } from "@/caixa/types";
import type { SplitShare } from "./contas";

/** Alguém paga um valor fixo: da conta toda (`from` null) ou da parte de alguém (rótulo da parte). */
export type Contribution = { id: string; label: string; cents: number; from: string | null };

/** Um pagamento na mesa, de uma parte (`person` = rótulo do cartão). */
export type TablePayment = { id: string; kind: CashKind; amountCents: number; receivedCents: number | null; person: string };

export const MAX_CONTRIBUTIONS = 20;
export const MAX_TABLE_PAYMENTS = 30;

const sumOf = (list: { cents: number }[]) => list.reduce((t, s) => t + s.cents, 0);

/** Tira `amount` das partes na proporção do que cada uma deve (centavos pelo maior resto). */
function reduceProportional(cents: number[], amount: number): number[] {
  const total = cents.reduce((a, b) => a + b, 0);
  const take = Math.min(Math.max(0, amount), total);
  if (!take || !total) return [...cents];
  const exact = cents.map((c) => (take * c) / total);
  const cut = exact.map(Math.floor);
  let left = take - cut.reduce((a, b) => a + b, 0);
  const order = exact.map((e, i) => ({ i, frac: e - Math.floor(e) })).sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    if (cut[i] < cents[i]) {
      cut[i] += 1;
      left -= 1;
    }
  }
  return cents.map((c, i) => c - cut[i]);
}

/** "Pessoa 3" livre (o nome da parte não pode repetir o de um valor fixo). */
function freeLabel(label: string, taken: Set<string>): string {
  if (!taken.has(label)) return label;
  const m = label.match(/^(.*?)(\d+)$/);
  const stem = m ? m[1] : `${label} `;
  for (let n = m ? Number(m[2]) + 1 : 2; ; n++) {
    const next = `${stem}${n}`;
    if (!taken.has(next)) return next;
  }
}

/**
 * As partes finais: primeiro os valores fixos (cada um é um cartão), depois as
 * partes da divisão, já sem o que os fixos cobriram. A soma continua o total.
 */
export function sharesWithContributions(base: SplitShare[], contributions: Contribution[]): SplitShare[] {
  if (!contributions.length) return base;
  const cents = base.map((s) => s.cents);
  const fixedCards: SplitShare[] = [];
  const fromAll: number[] = [];
  // Da parte de alguém primeiro (só ela diminui); o que não acha a parte vale para a conta toda
  for (const c of contributions) {
    const i = c.from === null ? -1 : base.findIndex((s) => s.label === c.from);
    if (i < 0) {
      fromAll.push(fixedCards.length);
      fixedCards.push({ label: c.label, cents: Math.max(0, c.cents) });
      continue;
    }
    const take = Math.min(Math.max(0, c.cents), cents[i]);
    cents[i] -= take;
    fixedCards.push({ label: c.label, cents: take });
  }
  // Da conta toda: na proporção do que sobrou de cada parte
  const available = cents.reduce((a, b) => a + b, 0);
  let wanted = 0;
  for (const k of fromAll) {
    const take = Math.min(fixedCards[k].cents, available - wanted);
    fixedCards[k].cents = take;
    wanted += take;
  }
  const reduced = reduceProportional(cents, wanted);
  // Só a parte com o mesmo nome de um fixo troca de nome (para um que ninguém usa)
  const fixedNames = new Set(fixedCards.map((f) => f.label));
  const taken = new Set([...fixedNames, ...base.map((s) => s.label)]);
  const rest: SplitShare[] = [];
  let renamed = false;
  base.forEach((s, i) => {
    if (reduced[i] <= 0) return;
    const label = fixedNames.has(s.label) ? freeLabel(s.label, taken) : s.label;
    renamed ||= label !== s.label;
    taken.add(label);
    rest.push({ label, cents: reduced[i] });
  });
  // Com nome trocado, em ordem ("Pessoa 2, Pessoa 3", não "Pessoa 3, Pessoa 2")
  if (renamed) rest.sort((a, b) => a.label.localeCompare(b.label, "pt-BR", { numeric: true }));
  return [...fixedCards.filter((f) => f.cents > 0), ...rest];
}

/** Até quanto um valor fixo novo pode ser (da parte `from`, ou da conta toda com null). */
export function maxContribution(base: SplitShare[], contributions: Contribution[], from: string | null): number {
  if (from === null) return Math.max(0, sumOf(base) - sumOf(contributions));
  const share = base.find((s) => s.label === from);
  if (!share) return 0;
  const used = contributions.filter((c) => c.from === from).reduce((t, c) => t + c.cents, 0);
  return Math.max(0, share.cents - used);
}

export type TablePart = SplitShare & { paidCents: number; leftCents: number; changeCents: number; payments: TablePayment[] };

/** Pago, falta e troco de cada parte; `loose`: pagamentos de uma parte que não existe mais. */
export function tableParts(shares: SplitShare[], payments: TablePayment[]): { parts: TablePart[]; loose: TablePayment[]; paidCents: number } {
  const labels = new Set(shares.map((s) => s.label));
  const parts = shares.map((s) => {
    const mine = payments.filter((p) => p.person === s.label);
    const paid = mine.reduce((t, p) => t + p.amountCents, 0);
    const change = mine.reduce((t, p) => t + (p.receivedCents !== null && p.receivedCents > p.amountCents ? p.receivedCents - p.amountCents : 0), 0);
    return { ...s, paidCents: paid, leftCents: Math.max(0, s.cents - paid), changeCents: change, payments: mine };
  });
  return { parts, loose: payments.filter((p) => !labels.has(p.person)), paidCents: payments.reduce((t, p) => t + p.amountCents, 0) };
}

/**
 * Redividir o que falta: o que cada parte já pagou vira valor fixo dela (da
 * conta toda) e o resto divide igual entre `people`.
 */
export function redivide(shares: SplitShare[], payments: TablePayment[], people: number, idFor: (i: number) => string): { contributions: Contribution[]; people: number } {
  const { parts } = tableParts(shares, payments);
  const contributions = parts
    .filter((p) => p.paidCents > 0)
    .map((p, i) => ({ id: idFor(i), label: p.label, cents: Math.min(p.paidCents, p.cents), from: null }));
  return { contributions, people };
}
