/**
 * Dividir por comanda, com exceções (conta junta).
 *
 * Cada comanda começa pagando o que é dela (as partes de cada linha da conta).
 * Quem fecha muda só as exceções: "meia pizza da 12 vai para a 34", "um dos
 * dois chopes é da 56". A mudança é um peso por comanda na linha: partes
 * iguais (1 e 1) ou unidades (2 e 1). Serviço e desconto na conta acompanham
 * o que cada comanda passou a pagar; a soma dá sempre o total da conta.
 */
import { splitByShares } from "@/caixa/calc";

/** Linha da conta → comanda → peso. Linha sem mudança não aparece. */
export type ComandaMoves = Record<string, Record<string, number>>;

export type ComandaSplitRow = {
  key: string;
  qty: number;
  netCents: number;
  serviceBaseCents: number;
  parts: { comandaId: string; cents: number; serviceBaseCents: number }[];
};
export type ComandaSplitSource = { rows: ComandaSplitRow[]; serviceCents: number; contaDiscountCents: number };

const MAX_WEIGHT = 999;

/** Pesos da linha nas comandas da conta; null = sem mudança (segue as partes). */
function weightsOf(moves: ComandaMoves, key: string, comandaIds: string[]): number[] | null {
  const m = moves[key];
  if (!m) return null;
  const w = comandaIds.map((id) => Math.max(0, Math.min(MAX_WEIGHT, Math.floor(m[id] ?? 0))));
  return w.some((x) => x > 0) ? w : null;
}

/** Quanto cada comanda paga da linha (consumo e base do serviço). */
function allocate(row: ComandaSplitRow, comandaIds: string[], moves: ComandaMoves): { net: number[]; sbase: number[] } {
  const w = weightsOf(moves, row.key, comandaIds);
  if (w) return { net: splitByShares(row.netCents, w), sbase: splitByShares(row.serviceBaseCents, w) };
  const net = comandaIds.map(() => 0);
  const sbase = comandaIds.map(() => 0);
  for (const p of row.parts) {
    // Parte de comanda que não está na conta (não deveria acontecer): fica com a primeira
    const i = Math.max(0, comandaIds.indexOf(p.comandaId));
    net[i] += p.cents;
    sbase[i] += p.serviceBaseCents;
  }
  return { net, sbase };
}

const shareOut = (total: number, weights: number[]) => (weights.some((w) => w > 0) ? splitByShares(total, weights.map((w) => Math.max(0, w) / 100)) : weights.map(() => 0));

/** Total de cada comanda (na ordem de `comandaIds`), com serviço e desconto na conta. */
export function splitByComanda(bill: ComandaSplitSource, comandaIds: string[], moves: ComandaMoves): number[] {
  const net = comandaIds.map(() => 0);
  const sbase = comandaIds.map(() => 0);
  for (const row of bill.rows) {
    const a = allocate(row, comandaIds, moves);
    a.net.forEach((c, i) => (net[i] += c));
    a.sbase.forEach((c, i) => (sbase[i] += c));
  }
  const disc = shareOut(bill.contaDiscountCents, net);
  const serv = shareOut(bill.serviceCents, sbase);
  return net.map((x, i) => x - disc[i] + serv[i]);
}

/** Quanto cada comanda paga desta linha (sem serviço), para mostrar na tela. */
export function rowShares(row: ComandaSplitRow, comandaIds: string[], moves: ComandaMoves): number[] {
  return allocate(row, comandaIds, moves).net;
}

/** De quem a linha é sem mudança: o índice da comanda, ou null (combo com partes de várias). */
export function rowOwner(row: ComandaSplitRow, comandaIds: string[]): number | null {
  const owners = new Set(row.parts.filter((p) => p.cents > 0 || p.serviceBaseCents > 0).map((p) => comandaIds.indexOf(p.comandaId)));
  if (owners.size === 0) return row.parts.length ? Math.max(0, comandaIds.indexOf(row.parts[0].comandaId)) : null;
  return owners.size === 1 ? Math.max(0, [...owners][0]) : null;
}

/** Tira o que não vale mais: linha que sumiu, comanda que saiu, mudança igual ao normal. */
export function cleanMoves(moves: ComandaMoves, rows: ComandaSplitRow[], comandaIds: string[]): ComandaMoves {
  const out: ComandaMoves = {};
  for (const row of rows) {
    const w = weightsOf(moves, row.key, comandaIds);
    if (!w) continue;
    const owner = rowOwner(row, comandaIds);
    const onlyOwner = owner !== null && w.every((x, i) => (i === owner ? x > 0 : x === 0));
    if (onlyOwner) continue;
    out[row.key] = Object.fromEntries(comandaIds.map((id, i) => [id, w[i]]).filter(([, x]) => (x as number) > 0));
  }
  return out;
}

/** No banco vai como lista (chaves de linha não servem de campo). */
export const movesToList = (moves: ComandaMoves) => Object.entries(moves).map(([key, by]) => ({ key, by: Object.entries(by).map(([id, w]) => ({ id, w })) }));

export function movesFromList(raw: unknown): ComandaMoves {
  const out: ComandaMoves = {};
  for (const e of (Array.isArray(raw) ? raw : []).slice(0, 200)) {
    if (!e || typeof e !== "object") continue;
    const x = e as { key?: unknown; by?: unknown };
    const key = typeof x.key === "string" ? x.key.slice(0, 200) : "";
    if (!key) continue;
    const by: Record<string, number> = {};
    for (const b of Array.isArray(x.by) ? x.by.slice(0, 10) : []) {
      const y = (b ?? {}) as { id?: unknown; w?: unknown };
      if (typeof y.id === "string" && y.id && Number.isInteger(y.w) && (y.w as number) > 0) by[y.id.slice(0, 64)] = Math.min(MAX_WEIGHT, y.w as number);
    }
    if (Object.keys(by).length) out[key] = by;
  }
  return out;
}
