/**
 * Conta fechada (coleção contas): pagamentos, a conta impressa e o documento
 * gravado no fechamento. O cálculo em si está em ./bill.
 */
import type { CashKind } from "@/caixa/types";
import type { Adjustment, BillOptions, BillResult } from "./bill";
import { sanitizeClosingRules, type ClosingRules } from "./closingRules";
import type { BillPrintRow, PrintJobItem } from "./printJobs";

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
};

export type SplitMode = "igual" | "comanda" | "itens" | "livre";
export type SplitShare = { label: string; cents: number };

export const paidCents = (payments: Payment[]) => payments.reduce((s, p) => s + p.amountCents, 0);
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
  auto: "consumo" | null;
  comandaId: string | null;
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
    })),
    subtotalCents: bill.subtotalCents,
    contaAdjustments: bill.contaAdjustments.map((c) => ({ mode: c.adjustment.mode, amount: c.adjustment.amount, reason: c.adjustment.reason, cents: c.cents })),
    serviceBps: bill.serviceBps,
    serviceCents: bill.serviceCents,
    totalCents: bill.totalCents,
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
 * Linhas da conta para imprimir: o mesmo item lançado em envios diferentes sai
 * numa linha só; cancelados não saem; ajustes e descontos logo abaixo do item.
 */
export function billPrintRows(bill: PrintableBill, opts: { serviceOn: boolean; shares?: SplitShare[]; payments?: Payment[] }): BillPrintRow[] {
  const rows: BillPrintRow[] = [];
  const plain = new Map<string, { qty: number; label: string; cents: number; at: number }>();

  for (const r of bill.rows) {
    if (r.adjust === "cancelar") continue;
    if (r.type === "item" && !r.adjust) {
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
      rows.push({ left: r.detail, sub: true });
      if (r.discountCents > 0) rows.push({ left: `economia de ${printMoney(r.discountCents)}`, sub: true });
      continue;
    }
    rows.push({ left: `${r.qty}x ${r.label}`, right: printMoney(r.grossCents) });
    if (r.adjust && r.discountCents > 0) rows.push({ left: adjustLabel(r), right: printMoney(-r.discountCents), sub: true });
    else if (r.auto === "consumo" && r.discountCents > 0) rows.push({ left: "desconto por consumo", right: printMoney(-r.discountCents), sub: true });
  }

  rows.push({ rule: true });
  rows.push({ left: "Subtotal", right: printMoney(bill.subtotalCents) });
  for (const c of bill.contaAdjustments) if (c.cents > 0) rows.push({ left: c.reason ? `Desconto: ${c.reason}` : "Desconto", right: printMoney(-c.cents) });
  if (opts.serviceOn && bill.serviceCents > 0) rows.push({ left: `Serviço ${pct(bill.serviceBps)}`, right: printMoney(bill.serviceCents) });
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
  return rows;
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
};

export function contaDocFrom(input: {
  bill: BillResult;
  treino: boolean;
  comandas: { id: string; number: number; table: number }[];
  workday: string;
  options: BillOptions;
  rules: ClosingRules;
  adjustments: Adjustment[];
  split: { mode: SplitMode; shares: SplitShare[] };
  payments: Payment[];
  closedBy: string;
  closedByName: string;
}): ContaDoc {
  const { bill } = input;
  return {
    ...printableFromBill(bill),
    treino: input.treino,
    comandaIds: input.comandas.map((c) => c.id),
    numbers: input.comandas.map((c) => c.number),
    tables: [...new Set(input.comandas.map((c) => c.table))],
    workday: input.workday,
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
  };
}

// ── Leitura (aba Contas) ──

export type Conta = ContaDoc & { id: string; closedAt: number | null };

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

export function sanitizeConta(id: string, raw: unknown): Conta {
  const r = obj(raw);
  const split = obj(r.split);
  const options = obj(r.options);
  return {
    id,
    treino: r.treino === true,
    comandaIds: list(r.comandaIds).map((x) => str(x, 64)),
    numbers: list(r.numbers).map(cents),
    tables: list(r.tables).map(cents),
    workday: str(r.workday, 10),
    options: { service: options.service !== false, autoCombos: options.autoCombos !== false },
    rules: sanitizeClosingRules(r.rules),
    adjustments: list(r.adjustments).map((a) => {
      const x = obj(a);
      const t = obj(x.target);
      const target: Adjustment["target"] =
        t.kind === "linha" ? { kind: "linha", lineId: str(t.lineId, 120), qty: cents(t.qty) || 1 } : t.kind === "entrada" ? { kind: "entrada", comandaId: str(t.comandaId, 64) } : { kind: "conta" };
      return { id: str(x.id, 24), target, mode: mode(x.mode) ?? "valor", amount: cents(x.amount), reason: str(x.reason, 80), byName: str(x.byName, 60) };
    }),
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
        auto: x.auto === "consumo" ? "consumo" : null,
        comandaId: str(x.comandaId, 64) || null,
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
      mode: (["igual", "comanda", "itens", "livre"] as SplitMode[]).includes(split.mode as SplitMode) ? (split.mode as SplitMode) : "livre",
      shares: list(split.shares).map((s) => ({ label: str(obj(s).label, 40), cents: cents(obj(s).cents) })),
    },
    payments: list(r.payments).map((p) => {
      const x = obj(p);
      return {
        id: str(x.id, 24),
        methodId: str(x.methodId, 40),
        methodName: str(x.methodName, 40),
        kind: KINDS.includes(x.kind as CashKind) ? (x.kind as CashKind) : "outro",
        amountCents: cents(x.amountCents),
        receivedCents: typeof x.receivedCents === "number" ? cents(x.receivedCents) : null,
        person: str(x.person, 40),
      };
    }),
    closedBy: str(r.closedBy, 128),
    closedByName: str(r.closedByName, 60),
    closedAt: ms(r.closedAt),
  };
}
