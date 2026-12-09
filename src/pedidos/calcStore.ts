/**
 * A calculadora guardada no aparelho (localStorage): recarregar a página ou o
 * celular bloquear no meio da cobrança não perde nada. Vale por 6 h.
 */
import { CASH_KINDS, type CashKind } from "@/caixa/types";
import type { ComandaMoves } from "./comandaSplit";
import { MAX_COMANDAS_PER_CONTA } from "./contas";
import { MAX_SPLIT_PEOPLE } from "./pendingConta";
import { MAX_CONTRIBUTIONS, MAX_TABLE_PAYMENTS, type Contribution, type TablePayment } from "./tablePay";

export const CALC_STORE_KEY = "calculadora-mesa";
export const CALC_KEEP_MS = 6 * 3_600_000;

export type CalcMode = "igual" | "itens" | "comanda";

export type CalcSaved = {
  v: 1;
  savedAt: number;
  /** Comandas que vieram pelo link (?c=…): outro link começa do zero. */
  seed: string;
  source: "comandas" | "valor";
  ids: string[];
  valueText: string;
  serviceOn: boolean | null;
  mode: CalcMode;
  people: number;
  owners: Record<string, number[]>;
  moves: ComandaMoves;
  contributions: Contribution[];
  payments: TablePayment[];
};

const obj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const list = (v: unknown) => (Array.isArray(v) ? v : []);
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const cents = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v > 0 ? v : 0);
const KINDS = CASH_KINDS.map((k) => k.id);

export function sanitizeContributions(raw: unknown): Contribution[] {
  return list(raw)
    .map((c) => {
      const x = obj(c);
      return { id: str(x.id, 24), label: str(x.label, 40).trim(), cents: cents(x.cents), from: typeof x.from === "string" ? x.from.slice(0, 40) : null };
    })
    .filter((c) => c.id && c.label && c.cents > 0)
    .slice(0, MAX_CONTRIBUTIONS);
}

export function sanitizeTablePayments(raw: unknown): TablePayment[] {
  return list(raw)
    .map((p) => {
      const x = obj(p);
      const received = cents(x.receivedCents);
      return {
        id: str(x.id, 24),
        kind: KINDS.includes(x.kind as CashKind) ? (x.kind as CashKind) : ("outro" as CashKind),
        amountCents: cents(x.amountCents),
        receivedCents: received > 0 ? received : null,
        person: str(x.person, 40),
      };
    })
    .filter((p) => p.id && p.amountCents > 0 && p.person)
    .slice(0, MAX_TABLE_PAYMENTS);
}

function numberLists(raw: unknown, max: number): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const [k, v] of Object.entries(obj(raw)).slice(0, 200)) {
    const nums = list(v).filter((n): n is number => Number.isInteger(n) && n >= 0 && n < max);
    if (nums.length) out[k.slice(0, 200)] = [...new Set(nums)];
  }
  return out;
}

function movesFrom(raw: unknown): ComandaMoves {
  const out: ComandaMoves = {};
  for (const [k, v] of Object.entries(obj(raw)).slice(0, 200)) {
    const by: Record<string, number> = {};
    for (const [id, w] of Object.entries(obj(v)).slice(0, MAX_COMANDAS_PER_CONTA)) if (typeof w === "number" && Number.isFinite(w) && w >= 0) by[id.slice(0, 64)] = w;
    if (Object.keys(by).length) out[k.slice(0, 200)] = by;
  }
  return out;
}

/** O que está guardado, se ainda vale (null = começar do zero). */
export function parseCalcSaved(raw: string | null, now: number): CalcSaved | null {
  if (!raw) return null;
  let r: Record<string, unknown>;
  try {
    r = obj(JSON.parse(raw));
  } catch {
    return null;
  }
  if (r.v !== 1 || typeof r.savedAt !== "number" || now - r.savedAt > CALC_KEEP_MS || r.savedAt > now + 60_000) return null;
  const people = Math.min(MAX_SPLIT_PEOPLE, Math.max(1, Number.isInteger(r.people) ? (r.people as number) : 2));
  return {
    v: 1,
    savedAt: r.savedAt,
    seed: str(r.seed, 80),
    source: r.source === "valor" ? "valor" : "comandas",
    ids: list(r.ids)
      .filter((x): x is string => typeof x === "string" && !!x)
      .map((x) => x.slice(0, 64))
      .slice(0, MAX_COMANDAS_PER_CONTA),
    valueText: str(r.valueText, 30),
    serviceOn: typeof r.serviceOn === "boolean" ? r.serviceOn : null,
    mode: r.mode === "itens" || r.mode === "comanda" ? r.mode : "igual",
    people,
    owners: numberLists(r.owners, people),
    moves: movesFrom(r.moves),
    contributions: sanitizeContributions(r.contributions),
    payments: sanitizeTablePayments(r.payments),
  };
}
