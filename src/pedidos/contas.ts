/**
 * Conta fechada (coleção contas): pagamentos, a conta impressa e o documento
 * gravado no fechamento. O cálculo em si está em ./bill.
 */
import type { CashKind } from "@/caixa/types";
import { sanitizeAddedLines, splitEqual, type Adjustment, type BillOptions, type BillResult } from "./bill";
import { sanitizeManualCombos } from "./manualCombo";
import { sanitizeShared } from "./sharedLines";
import { sanitizeClosingRules, type ClosingRules } from "./closingRules";
import { paperText, type BillPrintRow, type PrintJobItem } from "./printJobs";
import { workdayDate } from "./workday";
import { isValidCpf, normalizeCpf } from "@/rental/cpf";
import { staffKeysOf } from "./staffPay";
import { parseMesaInput } from "./tableLaunch";
import { formatBRL } from "@/rental/money";

export const CONTAS = "contas";
/** Comandas numa conta só (cada uma é uma leitura nas regras do banco; o limite da transação é 20). */
export const MAX_COMANDAS_PER_CONTA = 10;
export const MAX_PAYMENTS = 30;

export type Payment = {
  id: string;
  methodId: string;
  methodName: string;
  kind: CashKind;
  amountCents: number;
  /** Dinheiro: quanto o cliente entregou (para o troco). */
  receivedCents: number | null;
  /** Quem pagou (divisão), ex.: "Pessoa 2" ou "Comanda 1001". */
  person: string;
  /** Descontar do repique: o funcionário (equipe do Caixa) que consumiu. */
  staffId?: string;
  staffName?: string;
};

export type SplitMode = "igual" | "comanda" | "itens" | "livre";
export type SplitShare = { label: string; cents: number };

export const paidCents = (payments: Payment[]) => payments.reduce((s, p) => s + p.amountCents, 0);

/** Parte da divisão com o que já pagou (pagamentos com o nome da parte). */
export type PartStatus = SplitShare & { paidCents: number; leftCents: number };

export function partStatus(shares: SplitShare[], payments: Payment[]): PartStatus[] {
  return shares.map((s) => {
    const paid = payments.reduce((t, p) => t + (p.person === s.label ? p.amountCents : 0), 0);
    return { ...s, paidCents: paid, leftCents: Math.max(0, s.cents - paid) };
  });
}

/**
 * Alguém pagou mais que a parte dela (ex.: R$ 40 em vez de R$ 28,38): a parte
 * passa a ser o que pagou e o que sobra sai das outras. Igual: o resto da conta
 * divide igual entre quem ainda não pagou (de novo, se outra também passar).
 * Por comanda / por item: a sobra abate de quem vem depois, na ordem, sem
 * mexer em quem já pagou a parte. A soma continua o total. Pagamento a menos
 * não muda nada (a parte continua devendo).
 */
export function adjustSharesForPayments(
  shares: SplitShare[],
  payments: Payment[],
  mode: SplitMode,
): { shares: SplitShare[]; over: { label: string; cents: number }[]; absorbedBy: string[] } {
  const paid = shares.map((s) => payments.reduce((t, p) => t + (p.person === s.label ? p.amountCents : 0), 0));
  if (!shares.some((s, i) => paid[i] > s.cents)) return { shares, over: [], absorbedBy: [] };
  const total = shares.reduce((t, s) => t + s.cents, 0);
  let cents: number[];
  if (mode === "igual") {
    const fixed = new Set<number>();
    for (;;) {
      const open = shares.map((_, i) => i).filter((i) => !fixed.has(i));
      const rest = total - [...fixed].reduce((t, i) => t + paid[i], 0);
      const eq = splitEqual(rest, Math.max(1, open.length));
      const passed = open.filter((i, k) => paid[i] > eq[k]);
      if (!passed.length || !open.length) {
        cents = shares.map((_, i) => (fixed.has(i) ? paid[i] : (eq[open.indexOf(i)] ?? 0)));
        break;
      }
      passed.forEach((i) => fixed.add(i));
    }
  } else {
    cents = shares.map((s, i) => Math.max(s.cents, paid[i]));
    let extra = shares.reduce((t, s, i) => t + Math.max(0, paid[i] - s.cents), 0);
    const start = shares.findIndex((s, i) => paid[i] > s.cents);
    for (let k = 1; k <= shares.length && extra > 0; k++) {
      const i = (start + k) % shares.length;
      const take = Math.min(extra, Math.max(0, cents[i] - paid[i]));
      cents[i] -= take;
      extra -= take;
    }
  }
  const next = shares.map((s, i) => ({ ...s, cents: cents[i] }));
  return {
    shares: next,
    over: shares.flatMap((s, i) => (paid[i] > s.cents ? [{ label: s.label, cents: paid[i] - s.cents }] : [])),
    absorbedBy: absorbedOrder(shares, next),
  };
}

/**
 * O aviso embaixo das partes quando alguém pagou a mais:
 * "Pessoa 1 pagou R$ 11,62 a mais; o resto foi dividido igual entre as 3 partes que faltam."
 * Por comanda / por item: "…; a diferença saiu de Comanda 1003 e Comanda 1001."
 */
export function overpayNote(over: { label: string; cents: number }[], absorbedBy: string[], mode: SplitMode, openCount: number): string {
  if (!over.length) return "";
  const head =
    over.length === 1
      ? `${over[0].label} pagou ${formatBRL(over[0].cents)} a mais`
      : `${joinNames(over.map((o) => `${o.label} (+${formatBRL(o.cents)})`))} pagaram a mais`;
  if (mode === "igual") {
    if (openCount > 1) return `${head}; o resto foi dividido igual entre as ${openCount} partes que faltam.`;
    if (openCount === 1) return `${head}; a parte que falta foi recalculada.`;
    return `${head}.`;
  }
  return absorbedBy.length ? `${head}; a diferença saiu de ${joinNames(absorbedBy)}.` : `${head}.`;
}

function joinNames(names: string[]): string {
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}`;
}

/** As partes que diminuíram, na ordem em que a sobra foi tirada (Igual: na ordem da lista). */
function absorbedOrder(before: SplitShare[], after: SplitShare[]): string[] {
  const start = Math.max(0, after.findIndex((s, i) => s.cents > before[i].cents));
  const out: string[] = [];
  for (let k = 1; k <= before.length; k++) {
    const i = (start + k) % before.length;
    if (after[i].cents < before[i].cents) out.push(before[i].label);
  }
  return out;
}

/** A próxima parte que ainda deve, depois de `after` (dá a volta); null = todas pagaram. */
export function nextOpenPart(parts: PartStatus[], after: string | null): string | null {
  const start = after === null ? 0 : parts.findIndex((p) => p.label === after) + 1;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[(start + i) % parts.length];
    if (p.leftCents > 0) return p.label;
  }
  return null;
}
export const changeCents = (p: Payment) => (p.receivedCents !== null && p.receivedCents > p.amountCents ? p.receivedCents - p.amountCents : 0);

// ── Linhas gravadas (servem para mostrar e reimprimir sem refazer a conta) ──

export type ContaRow = {
  key: string;
  type: "item" | "entrada" | "combo";
  label: string;
  detail: string;
  qty: number;
  grossCents: number;
  discountCents: number;
  netCents: number;
  adjust: Adjustment["mode"] | null;
  /** Pontos-base do desconto em % (para escrever "desconto 10%"). */
  adjustAmount: number;
  reason: string;
  auto: "consumo" | "aniversariante" | "combo" | null;
  comandaId: string | null;
  /** Pizza meio a meio: os dois sabores. */
  halves?: [string, string];
  /** Código lançado (itens; contas antigas não têm). */
  code?: number;
  /** Combo: códigos dos itens que entraram nele. */
  partCodes?: number[];
  /** Dividida com outra conta do grupo: `out` = o item é desta conta; `in` = só a parte (não conta como item vendido). */
  share?: { dir: "out" | "in"; of: "item" | "entrada" | "combo"; note: string };
};
export type ContaDiscount = { mode: Adjustment["mode"]; amount: number; reason: string; cents: number };

/** O que a impressão precisa (vem do cálculo ou da conta gravada). */
export type PrintableBill = {
  rows: ContaRow[];
  subtotalCents: number;
  contaAdjustments: ContaDiscount[];
  serviceBps: number;
  serviceCents: number;
  totalCents: number;
  /** Parte do subtotal que não paga serviço (entradas). Contas gravadas antes não têm. */
  noServiceCents?: number;
};

export function printableFromBill(bill: BillResult): PrintableBill {
  return {
    rows: bill.rows.map((r) => ({
      key: r.key,
      type: r.type,
      label: r.label,
      detail: r.detail,
      qty: r.qty,
      grossCents: r.grossCents,
      discountCents: r.discountCents,
      netCents: r.netCents,
      adjust: r.adjustment?.mode ?? null,
      adjustAmount: r.adjustment?.amount ?? 0,
      reason: r.adjustment?.reason ?? "",
      auto: r.auto,
      comandaId: r.comandaId,
      ...(r.halves ? { halves: r.halves } : {}),
      ...(r.code !== undefined ? { code: r.code } : {}),
      ...(r.partCodes ? { partCodes: r.partCodes } : {}),
      ...(r.share ? { share: { dir: r.share.dir, of: r.share.of, note: r.share.note } } : {}),
    })),
    subtotalCents: bill.subtotalCents,
    contaAdjustments: bill.contaAdjustments.map((c) => ({ mode: c.adjustment.mode, amount: c.adjustment.amount, reason: c.adjustment.reason, cents: c.cents })),
    serviceBps: bill.serviceBps,
    serviceCents: bill.serviceCents,
    totalCents: bill.totalCents,
    noServiceCents: bill.subtotalCents - bill.rows.reduce((s, r) => s + r.serviceBaseCents, 0),
  };
}

// ── Conta impressa ──

/** Centavos → "1.234,56" (a impressora não tem o espaço especial do R$ do navegador). */
export function printMoney(cents: number): string {
  const neg = cents < 0;
  const abs = Math.abs(Math.round(cents));
  const int = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${neg ? "-" : ""}${int},${String(abs % 100).padStart(2, "0")}`;
}

const pct = (bps: number) => `${String(bps / 100).replace(".", ",")}%`;

function adjustLabel(r: ContaRow): string {
  const what = r.adjust === "cortesia" ? "cortesia" : r.adjust === "percentual" ? `desconto ${pct(r.adjustAmount)}` : "desconto";
  return r.reason ? `${what}: ${r.reason}` : what;
}

/**
 * Partes do combo ("A + B + Entrada"), uma por linha. A pizza meio a meio
 * ("Pizza ½ A + ½ B (Grande)") também tem " + ": a metade continua junto.
 */
export function comboParts(detail: string): string[] {
  const out: string[] = [];
  for (const piece of detail.split(" + ").map((s) => s.trim()).filter(Boolean)) {
    if (out.length && /^(½|1\/2)\s/.test(piece)) out[out.length - 1] += ` + ${piece}`;
    else out.push(piece);
  }
  return out;
}

/**
 * Linhas da conta para imprimir: o mesmo item lançado em envios diferentes sai
 * numa linha só; cancelados não saem; ajustes e descontos logo abaixo do item.
 */
export function billPrintRows(bill: PrintableBill, opts: { serviceOn: boolean; shares?: SplitShare[]; payments?: Payment[] }): BillPrintRow[] {
  const rows: BillPrintRow[] = [];
  const plain = new Map<string, { qty: number; label: string; cents: number; at: number }>();

  for (const r of bill.rows) {
    if (r.adjust === "cancelar") continue;
    const note = () => r.share && rows.push({ left: r.share.note, sub: true });
    if (r.type === "item" && !r.adjust && !r.share) {
      const key = `${r.label}|${r.detail}|${r.grossCents / r.qty}`;
      const cur = plain.get(key);
      if (cur) {
        cur.qty += r.qty;
        cur.cents += r.netCents;
        rows[cur.at] = { left: `${cur.qty}x ${cur.label}`, right: printMoney(cur.cents) };
        continue;
      }
      plain.set(key, { qty: r.qty, label: r.label, cents: r.netCents, at: rows.length });
      rows.push({ left: `${r.qty}x ${r.label}`, right: printMoney(r.netCents) });
      continue;
    }
    if (r.type === "combo") {
      rows.push({ left: `1x ${r.label}`, right: printMoney(r.netCents) });
      for (const part of comboParts(r.detail)) rows.push({ left: `> ${part}`, sub: true });
      if (r.discountCents > 0) rows.push({ left: `economia de ${printMoney(r.discountCents)}`, sub: true });
      note();
      continue;
    }
    rows.push({ left: `${r.qty}x ${r.label}`, right: printMoney(r.grossCents) });
    if (r.adjust && r.discountCents > 0) rows.push({ left: adjustLabel(r), right: printMoney(-r.discountCents), sub: true });
    else if (r.auto === "consumo" && r.discountCents > 0) rows.push({ left: "desconto por consumo", right: printMoney(-r.discountCents), sub: true });
    else if (r.auto === "aniversariante" && r.discountCents > 0) rows.push({ left: "aniversariante", right: printMoney(-r.discountCents), sub: true });
    else if (r.auto === "combo" && r.discountCents > 0) rows.push({ left: r.detail || "incluída no combo", right: printMoney(-r.discountCents), sub: true });
    note();
  }

  rows.push({ rule: true });
  // Entrada sem serviço: mostra o consumo (o que paga serviço) separado, senão os 10% parecem errados
  const noService = Math.max(0, Math.min(bill.subtotalCents, bill.noServiceCents ?? 0));
  const splitService = opts.serviceOn && bill.serviceCents > 0 && noService > 0;
  if (splitService) {
    rows.push({ left: "Consumo", right: printMoney(bill.subtotalCents - noService) });
    rows.push({ left: "Entrada", right: printMoney(noService) });
  }
  rows.push({ left: "Subtotal", right: printMoney(bill.subtotalCents) });
  for (const c of bill.contaAdjustments) if (c.cents > 0) rows.push({ left: c.reason ? `Desconto: ${c.reason}` : "Desconto", right: printMoney(-c.cents) });
  if (opts.serviceOn && bill.serviceCents > 0) rows.push({ left: `Serviço ${pct(bill.serviceBps)}${splitService ? " (sem entrada)" : ""}`, right: printMoney(bill.serviceCents) });
  else if (!opts.serviceOn) rows.push({ left: "Serviço retirado", sub: true });
  rows.push({ left: "TOTAL", right: `R$ ${printMoney(bill.totalCents)}`, bold: true });

  if (opts.shares?.length) {
    rows.push({ rule: true });
    for (const s of opts.shares) rows.push({ left: s.label, right: printMoney(s.cents) });
  }
  if (opts.payments?.length) {
    rows.push({ rule: true });
    for (const p of opts.payments) {
      rows.push({ left: `Pago: ${p.methodName}${p.person ? ` (${p.person})` : ""}`, right: printMoney(p.amountCents) });
      if (changeCents(p) > 0) rows.push({ left: `troco de ${printMoney(p.receivedCents ?? 0)}`, right: printMoney(changeCents(p)), sub: true });
    }
  }
  // "½" da pizza meio a meio: o programa de impressão já instalado só manda ASCII
  return rows.map((r) => ("left" in r && r.left ? { ...r, left: paperText(r.left) } : r));
}

/** Para o programa de impressão antigo (v0.2.0), que só sabe imprimir itens. */
export function billFallbackItems(rows: BillPrintRow[]): PrintJobItem[] {
  return rows
    .filter((r): r is Extract<BillPrintRow, { left: string }> => "left" in r && !r.sub)
    .map((r) => ({ qty: 1, name: r.right ? `${r.left}  ${r.right}` : r.left }))
    .slice(0, 60);
}

// ── Documento da conta fechada ──

export type ContaDoc = PrintableBill & {
  treino: boolean;
  comandaIds: string[];
  numbers: number[];
  tables: number[];
  /** Dia de trabalho do fechamento (AAAA-MM-DD), para o Caixa. */
  workday: string;
  /** Comanda de dia anterior paga hoje: o dia em que a comanda abriu (workday é o do pagamento). */
  comandaWorkday?: string;
  options: BillOptions;
  rules: ClosingRules;
  adjustments: Adjustment[];
  contaDiscountCents: number;
  savingsCents: number;
  byComanda: BillResult["byComanda"];
  split: { mode: SplitMode; shares: SplitShare[] };
  payments: Payment[];
  closedBy: string;
  closedByName: string;
  /** Comanda cancelada (fechou sem cobrança, tudo cancelado): o motivo. */
  canceled?: { reason: string } | null;
  /** Comanda de teste (gerente marca): fora do total do dia e das estatísticas; dá para apagar depois. */
  teste?: boolean;
  /** CPF na nota: só os 11 dígitos. */
  cpf?: string;
  /** Descontar do repique: "AAAA-MM:staffId" de cada pessoa (para somar o consumo do mês). */
  staffKeys?: string[];
};

export function contaDocFrom(input: {
  bill: BillResult;
  treino: boolean;
  comandas: { id: string; number: number; table: number }[];
  workday: string;
  /** O dia da comanda, quando o pagamento entrou em outro dia (workday). */
  comandaWorkday?: string;
  options: BillOptions;
  rules: ClosingRules;
  adjustments: Adjustment[];
  split: { mode: SplitMode; shares: SplitShare[] };
  payments: Payment[];
  closedBy: string;
  closedByName: string;
  canceled?: { reason: string };
  teste?: boolean;
  /** CPF na nota (com ou sem pontos); inválido ou vazio não grava. */
  cpf?: string;
}): ContaDoc {
  const { bill } = input;
  return {
    ...printableFromBill(bill),
    treino: input.treino,
    ...(input.teste ? { teste: true } : {}),
    comandaIds: input.comandas.map((c) => c.id),
    numbers: input.comandas.map((c) => c.number),
    tables: [...new Set(input.comandas.map((c) => c.table))],
    workday: input.workday,
    ...(input.comandaWorkday && input.comandaWorkday !== input.workday ? { comandaWorkday: input.comandaWorkday } : {}),
    options: input.options,
    rules: input.rules,
    adjustments: input.adjustments,
    contaDiscountCents: bill.contaDiscountCents,
    savingsCents: bill.savingsCents,
    byComanda: bill.byComanda,
    split: input.split,
    payments: input.payments,
    closedBy: input.closedBy,
    closedByName: input.closedByName,
    ...(input.canceled ? { canceled: input.canceled } : {}),
    ...(input.cpf && isValidCpf(input.cpf) ? { cpf: normalizeCpf(input.cpf) } : {}),
    ...(staffKeysOf(input.payments, input.workday).length ? { staffKeys: staffKeysOf(input.payments, input.workday) } : {}),
  };
}

// ── Leitura (aba Contas) ──

/** `reopenedAt`: a conta foi reaberta (as comandas voltaram a abrir; não soma no dia). */
export type Conta = ContaDoc & {
  id: string;
  closedAt: number | null;
  reopenedAt: number | null;
  reopenedByName: string;
  canceled: { reason: string } | null;
  teste: boolean;
  /** Quem marcou ou desmarcou como teste depois de fechada, e quando (vazio/null: marcou ao fechar ou nunca). */
  testeByName: string;
  testeAt: number | null;
  cpf: string;
  /** Lançada no Catedral (Resumo do dia): quem marcou, quando e o CPF que foi junto. null = falta lançar. */
  catedral: CatedralMark | null;
};

export type CatedralMark = { at: number | null; byName: string; /** "" = foi sem CPF. */ cpf: string };

/** O que impede reabrir (null = pode): uma vez só, no mesmo dia de trabalho do fechamento. */
export function reopenProblem(conta: Pick<Conta, "closedAt" | "reopenedAt">, now: number): string | null {
  if (conta.reopenedAt !== null) return "Esta conta já foi reaberta.";
  if (conta.closedAt === null) return "A conta ainda está sendo gravada.";
  if (workdayDate(conta.closedAt) !== workdayDate(now)) return "Só dá para reabrir no mesmo dia de trabalho do fechamento (até as 6h).";
  return null;
}

/** Total das contas (as reabertas não contam: vão ser fechadas de novo). */
export const dayTotalCents = (contas: Conta[]) => contas.reduce((s, c) => s + (c.reopenedAt === null && !c.teste ? c.totalCents : 0), 0);

const obj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const list = (v: unknown) => (Array.isArray(v) ? v : []);
const str = (v: unknown, max = 120) => (typeof v === "string" ? v.slice(0, max) : "");
const cents = (v: unknown) => (typeof v === "number" && Number.isInteger(v) ? v : 0);
const ms = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (v && typeof v === "object" && typeof (v as { toMillis?: unknown }).toMillis === "function") return (v as { toMillis: () => number }).toMillis();
  return null;
};
const MODES: Adjustment["mode"][] = ["valor", "percentual", "cortesia", "cancelar"];
const mode = (v: unknown) => (MODES.includes(v as Adjustment["mode"]) ? (v as Adjustment["mode"]) : null);
const KINDS: CashKind[] = ["dinheiro", "credito", "debito", "pix", "outro"];

/** Opções da conta vindas do banco (fechada ou impressa). */
export function sanitizeBillOptions(raw: unknown): BillOptions {
  const options = obj(raw);
  return {
    service: options.service !== false,
    autoCombos: options.autoCombos !== false,
    consumo: options.consumo !== false,
    skipCombos: list(options.skipCombos)
      .filter((x): x is string => typeof x === "string" && !!x.trim())
      .slice(0, 20)
      .map((x) => str(x, 40)),
    manualCombos: sanitizeManualCombos(options.manualCombos),
    addedLines: sanitizeAddedLines(options.addedLines),
    ...(Array.isArray(options.shared) && options.shared.length ? { shared: sanitizeShared(options.shared) } : {}),
  };
}

export function sanitizeAdjustments(raw: unknown): Adjustment[] {
  return list(raw).map((a) => {
    const x = obj(a);
    const t = obj(x.target);
    const target: Adjustment["target"] =
      t.kind === "linha" ? { kind: "linha", lineId: str(t.lineId, 120), qty: cents(t.qty) || 1 } : t.kind === "entrada" ? { kind: "entrada", comandaId: str(t.comandaId, 64) } : { kind: "conta" };
    return { id: str(x.id, 24), target, mode: mode(x.mode) ?? "valor", amount: cents(x.amount), reason: str(x.reason, 80), byName: str(x.byName, 60) };
  });
}

export function sanitizePayments(raw: unknown): Payment[] {
  return list(raw)
    .slice(0, MAX_PAYMENTS)
    .map((p) => {
      const x = obj(p);
      return {
        id: str(x.id, 24),
        methodId: str(x.methodId, 40),
        methodName: str(x.methodName, 40),
        kind: KINDS.includes(x.kind as CashKind) ? (x.kind as CashKind) : "outro",
        amountCents: cents(x.amountCents),
        receivedCents: typeof x.receivedCents === "number" ? cents(x.receivedCents) : null,
        person: str(x.person, 40),
        ...(x.methodId === "repique:equipe" && str(x.staffId, 64) ? { staffId: str(x.staffId, 64), staffName: str(x.staffName, 60) || str(x.person, 40) || "Sem nome" } : {}),
      };
    });
}

export const sanitizeSplitMode = (v: unknown): SplitMode => ((["igual", "comanda", "itens", "livre"] as SplitMode[]).includes(v as SplitMode) ? (v as SplitMode) : "livre");

function halvesOf(raw: unknown): { halves?: [string, string] } {
  const list = Array.isArray(raw) ? raw.map((n) => str(n)) : [];
  return list.length === 2 && list[0] && list[1] ? { halves: [list[0], list[1]] } : {};
}

function shareOf(raw: unknown): Pick<ContaRow, "share"> {
  const x = obj(raw);
  if (x.dir !== "out" && x.dir !== "in") return {};
  return { share: { dir: x.dir, of: x.of === "entrada" || x.of === "combo" ? x.of : "item", note: str(x.note, 160) } };
}

export function sanitizeConta(id: string, raw: unknown): Conta {
  const r = obj(raw);
  const split = obj(r.split);
  return {
    id,
    treino: r.treino === true,
    teste: r.teste === true,
    comandaIds: list(r.comandaIds).map((x) => str(x, 64)),
    numbers: list(r.numbers).map(cents),
    tables: list(r.tables).map(cents),
    workday: str(r.workday, 10),
    ...(typeof r.comandaWorkday === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.comandaWorkday) ? { comandaWorkday: r.comandaWorkday } : {}),
    options: sanitizeBillOptions(r.options),
    rules: sanitizeClosingRules(r.rules),
    adjustments: sanitizeAdjustments(r.adjustments),
    rows: list(r.rows).map((row) => {
      const x = obj(row);
      return {
        key: str(x.key, 200),
        type: x.type === "entrada" || x.type === "combo" ? x.type : "item",
        label: str(x.label),
        detail: str(x.detail, 300),
        qty: cents(x.qty) || 1,
        grossCents: cents(x.grossCents),
        discountCents: cents(x.discountCents),
        netCents: cents(x.netCents),
        adjust: mode(x.adjust),
        adjustAmount: cents(x.adjustAmount),
        reason: str(x.reason, 80),
        auto: x.auto === "consumo" || x.auto === "aniversariante" || x.auto === "combo" ? x.auto : null,
        comandaId: str(x.comandaId, 64) || null,
        ...halvesOf(x.halves),
        ...(typeof x.code === "number" && Number.isInteger(x.code) && x.code >= 0 && x.code <= 99_999 ? { code: x.code } : {}),
        ...(Array.isArray(x.partCodes) ? { partCodes: x.partCodes.slice(0, 20).map(cents) } : {}),
        ...shareOf(x.share),
      };
    }),
    subtotalCents: cents(r.subtotalCents),
    contaAdjustments: list(r.contaAdjustments).map((c) => {
      const x = obj(c);
      return { mode: mode(x.mode) ?? "valor", amount: cents(x.amount), reason: str(x.reason, 80), cents: cents(x.cents) };
    }),
    contaDiscountCents: cents(r.contaDiscountCents),
    serviceBps: cents(r.serviceBps),
    serviceCents: cents(r.serviceCents),
    totalCents: cents(r.totalCents),
    ...(typeof r.noServiceCents === "number" ? { noServiceCents: cents(r.noServiceCents) } : {}),
    savingsCents: cents(r.savingsCents),
    byComanda: list(r.byComanda).map((b) => {
      const x = obj(b);
      return {
        comandaId: str(x.comandaId, 64),
        number: cents(x.number),
        netCents: cents(x.netCents),
        contaDiscountCents: cents(x.contaDiscountCents),
        serviceCents: cents(x.serviceCents),
        totalCents: cents(x.totalCents),
      };
    }),
    split: {
      mode: sanitizeSplitMode(split.mode),
      shares: list(split.shares).map((s) => ({ label: str(obj(s).label, 40), cents: cents(obj(s).cents) })),
    },
    payments: sanitizePayments(r.payments),
    closedBy: str(r.closedBy, 128),
    closedByName: str(r.closedByName, 60),
    closedAt: ms(r.closedAt),
    reopenedAt: ms(r.reopenedAt),
    reopenedByName: str(r.reopenedByName, 60),
    testeByName: str(r.testeByName, 60),
    testeAt: ms(r.testeAt),
    cpf: typeof r.cpf === "string" && /^\d{11}$/.test(r.cpf) ? r.cpf : "",
    catedral: sanitizeCatedral(r.catedral),
    canceled: r.canceled && typeof r.canceled === "object" && !Array.isArray(r.canceled) ? { reason: str(obj(r.canceled).reason, 80) } : null,
  };
}

function sanitizeCatedral(v: unknown): CatedralMark | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const x = obj(v);
  return { at: ms(x.at), byName: str(x.byName, 60), cpf: typeof x.cpf === "string" && /^\d{11}$/.test(x.cpf) ? x.cpf : "" };
}

/**
 * Procurar nas contas, como no Ao vivo: "m4" ou "mesa 4" é a mesa ("m4+7",
 * várias); "1001,1002" são as comandas; um número sozinho acha a comanda
 * (a de número igual primeiro) e a mesa com esse número; texto acha quem
 * fechou ou quem pagou. Vazio: todas.
 */
export function filterContas(contas: Conta[], query: string): Conta[] {
  const q = query.trim().toLowerCase();
  if (!q) return contas;
  const mesa = /^mesa\s*(.+)$/.exec(q);
  const tables = parseMesaInput(mesa ? `m${mesa[1]}` : q);
  if (tables) return contas.filter((c) => c.tables.some((t) => tables.includes(t)));
  if (/^\d{1,6}([\s,;+]+\d{1,6})+$/.test(q)) {
    const numbers = q.split(/[\s,;+]+/).map(Number);
    return contas.filter((c) => c.numbers.some((n) => numbers.includes(n)));
  }
  if (/^\d{1,6}$/.test(q)) {
    const n = Number(q);
    const found = contas.filter((c) => c.numbers.some((x) => String(x).includes(q)) || c.tables.some((t) => String(t) === q));
    return [...found.filter((c) => c.numbers.includes(n)), ...found.filter((c) => !c.numbers.includes(n))];
  }
  return contas.filter((c) => c.closedByName.toLowerCase().includes(q) || c.payments.some((p) => `${p.person} ${p.staffName ?? ""}`.toLowerCase().includes(q)));
}

/** Parte da divisão num texto: "da Comanda 1003", "da Pessoa 2", "de Ana". */
export const ofPart = (label: string) => `${/^(Comanda|Pessoa)\b/.test(label) ? "da" : "de"} ${label}`;
