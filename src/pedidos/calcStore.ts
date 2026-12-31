/**
 * Dividir conta: as divisões em andamento, guardadas no aparelho (localStorage).
 * Recarregar, bloquear o celular ou atender outra mesa no meio da cobrança não
 * perde nada. Cada conta é uma divisão; valem por 12 h.
 */
import { CASH_KINDS, type CashKind } from "@/caixa/types";
import { isEmptyId } from "./calculator";
import type { ComandaMoves } from "./comandaSplit";
import { MAX_COMANDAS_PER_CONTA, type SplitMode } from "./contas";
import { MAX_SPLIT_PEOPLE } from "./pendingConta";
import { MAX_CONTRIBUTIONS, MAX_TABLE_PAYMENTS, type Contribution, type TablePayment } from "./tablePay";
import type { TableSplitDoc } from "./tableSplit";

export const CALC_STORE_KEY = "calculadora-mesa";
export const CALC_KEEP_MS = 12 * 3_600_000;
export const MAX_SESSIONS = 12;
const MAX_SEEN = 200;

/** Os mesmos nomes do fechamento: "livre" = Inteira. */
export type CalcMode = SplitMode;

/** O que falta chegar ao computador (vai sozinho quando há internet). */
export type DivideOutbox = {
  doc: TableSplitDoc;
  config: string;
  /** Pagamentos que este mesmo documento já tinha: o que faltar lá foi apagado por outra pessoa. */
  base: string[];
  /** Divisões que esta substitui (a conta mudou de comandas). */
  replaces: string[];
  /** Pagamentos já vistos nelas: o que não está mais aqui foi apagado aqui. */
  seen: string[];
};

export type DivideSession = {
  id: string;
  savedAt: number;
  /** Só um valor digitado, sem comanda (não vai para o fechamento). */
  source: "comandas" | "valor";
  /** Na ordem em que entraram; "vazia:1003" = só a entrada. */
  comandas: { id: string; number: number }[];
  valueCents: number;
  /** null = como está no computador (ou com os 10%, se não há conta lá). */
  serviceOn: boolean | null;
  mode: CalcMode;
  people: number;
  owners: Record<string, number[]>;
  moves: ComandaMoves;
  payments: TablePayment[];
  /** A divisão ainda é a sugerida (ninguém mexeu). */
  fresh: boolean;
  /** Vai para o fechamento (tocou em Mandar, ou já recebeu algum pagamento). */
  shared: boolean;
  /** Como está no computador: documento, divisão e pagamentos. */
  sentId: string | null;
  sentConfig: string;
  sentPayments: string[];
  /** Todo pagamento que já passou por aqui (apagado aqui não volta de uma divisão antiga). */
  seen: string[];
  sentAt: number | null;
  outbox: DivideOutbox | null;
  /** Para a lista de divisões em andamento. */
  totalCents: number;
  leftCents: number;
};

export type DivideStore = { sessions: DivideSession[]; /** A que estava na tela (recarregar volta para ela). */ openId: string | null };
export const EMPTY_STORE: DivideStore = { sessions: [], openId: null };

export function newSession(id: string, now: number, over: Partial<DivideSession> = {}): DivideSession {
  return {
    id,
    savedAt: now,
    source: "comandas",
    comandas: [],
    valueCents: 0,
    serviceOn: null,
    mode: "igual",
    people: 2,
    owners: {},
    moves: {},
    payments: [],
    fresh: true,
    shared: false,
    sentId: null,
    sentConfig: "",
    sentPayments: [],
    seen: [],
    sentAt: null,
    outbox: null,
    totalCents: 0,
    leftCents: 0,
    ...over,
  };
}

/** Soma ao que já foi visto (os mais novos ficam). */
export const addSeen = (seen: string[], ids: string[]) => [...new Set([...seen, ...ids])].slice(-MAX_SEEN);

/** Vale guardar: alguém mexeu, recebeu ou mandou. */
export const worthKeeping = (s: DivideSession) => !s.fresh || s.payments.length > 0 || s.shared;

/** Ainda está valendo: só um valor, ou alguma comanda dela continua aberta. */
export const isGoing = (s: DivideSession, openIds: string[]) => worthKeeping(s) && (s.source === "valor" || s.comandas.some((c) => openIds.includes(c.id)));

const obj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const list = (v: unknown) => (Array.isArray(v) ? v : []);
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const cents = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v > 0 ? v : 0);
const strings = (v: unknown, max: number, len: number) =>
  list(v)
    .filter((x): x is string => typeof x === "string" && !!x)
    .map((x) => x.slice(0, len))
    .slice(0, max);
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

export const sanitizeCalcMode = (v: unknown): CalcMode => (v === "livre" || v === "itens" || v === "comanda" ? v : "igual");
const peopleOf = (v: unknown) => Math.min(MAX_SPLIT_PEOPLE, Math.max(1, Number.isInteger(v) ? (v as number) : 2));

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

function comandasFrom(raw: unknown): DivideSession["comandas"] {
  const seen = new Set<string>();
  return list(raw)
    .map((c) => ({ id: str(obj(c).id, 64), number: cents(obj(c).number) }))
    .filter((c) => c.id && c.number > 0 && !seen.has(c.id) && !!seen.add(c.id))
    .slice(0, MAX_COMANDAS_PER_CONTA);
}

function outboxFrom(raw: unknown): DivideOutbox | null {
  const r = obj(raw);
  const doc = obj(r.doc);
  if (!list(doc.comandaIds).length || typeof doc.byUid !== "string") return null;
  return { doc: doc as unknown as TableSplitDoc, config: str(r.config, 60_000), base: strings(r.base, MAX_TABLE_PAYMENTS, 24), replaces: strings(r.replaces, 10, 1000), seen: strings(r.seen, MAX_SEEN, 24) };
}

function sessionFrom(raw: unknown, now: number): DivideSession | null {
  const r = obj(raw);
  const id = str(r.id, 24);
  const savedAt = typeof r.savedAt === "number" ? r.savedAt : 0;
  if (!id || now - savedAt > CALC_KEEP_MS || savedAt > now + 60_000) return null;
  const source = r.source === "valor" ? "valor" : "comandas";
  const comandas = source === "valor" ? [] : comandasFrom(r.comandas);
  if (source === "comandas" ? !comandas.length : !cents(r.valueCents)) return null;
  const people = peopleOf(r.people);
  return newSession(id, savedAt, {
    source,
    comandas,
    valueCents: cents(r.valueCents),
    serviceOn: typeof r.serviceOn === "boolean" ? r.serviceOn : null,
    mode: sanitizeCalcMode(r.mode),
    people,
    owners: numberLists(r.owners, people),
    moves: movesFrom(r.moves),
    payments: sanitizeTablePayments(r.payments),
    fresh: r.fresh === true,
    shared: r.shared === true,
    sentId: str(r.sentId, 1000) || null,
    sentConfig: str(r.sentConfig, 60_000),
    sentPayments: strings(r.sentPayments, MAX_TABLE_PAYMENTS, 24),
    seen: strings(r.seen, MAX_SEEN, 24),
    sentAt: typeof r.sentAt === "number" ? r.sentAt : null,
    outbox: outboxFrom(r.outbox),
    totalCents: cents(r.totalCents),
    leftCents: cents(r.leftCents),
  });
}

/**
 * Calculadora antiga (uma conta só, com valores fixos): vira uma divisão. Os
 * pagamentos ficam todos; o de quem tinha valor fixo passa a abater do total.
 * O número da comanda aberta não era guardado: vai 1 e a tela acerta pelo id.
 */
function fromV1(r: Record<string, unknown>, now: number): DivideSession | null {
  return sessionFrom(
    {
      ...r,
      id: "antiga",
      comandas: strings(r.ids, MAX_COMANDAS_PER_CONTA, 64).map((id) => ({ id, number: isEmptyId(id) ? Number(id.split(":")[1]) : 1 })),
      valueCents: 0,
      fresh: false,
      shared: list(r.payments).length > 0,
    },
    now,
  );
}

/** O que está guardado, sem o que venceu (a mais recente primeiro). */
export function parseStore(raw: string | null, now: number): DivideStore {
  if (!raw) return EMPTY_STORE;
  let r: Record<string, unknown>;
  try {
    r = obj(JSON.parse(raw));
  } catch {
    return EMPTY_STORE;
  }
  if (r.v === 1) {
    const one = fromV1(r, now);
    return { sessions: one ? [one] : [], openId: null };
  }
  if (r.v !== 2) return EMPTY_STORE;
  const seen = new Set<string>();
  const sessions = list(r.sessions)
    .map((s) => sessionFrom(s, now))
    .filter((s): s is DivideSession => !!s && !seen.has(s.id) && !!seen.add(s.id))
    .sort((a, b) => b.savedAt - a.savedAt)
    .slice(0, MAX_SESSIONS);
  const openId = str(r.openId, 24) || null;
  return { sessions, openId: sessions.some((s) => s.id === openId) ? openId : null };
}

export const serializeStore = (s: DivideStore) => JSON.stringify({ v: 2, ...s });

/** Põe ou troca uma divisão. Passou do limite: sai a mais antiga sem pagamento (com pagamento nunca sai). */
export function putSession(store: DivideStore, s: DivideSession): DivideStore {
  const rest = store.sessions.filter((x) => x.id !== s.id);
  const sessions = [s, ...rest].sort((a, b) => b.savedAt - a.savedAt);
  while (sessions.length > MAX_SESSIONS) {
    const i = sessions.findLastIndex((x) => x.id !== s.id && !x.payments.length);
    if (i < 0) break;
    sessions.splice(i, 1);
  }
  return { ...store, sessions };
}

export const dropSession = (store: DivideStore, id: string): DivideStore => ({ sessions: store.sessions.filter((s) => s.id !== id), openId: store.openId === id ? null : store.openId });
