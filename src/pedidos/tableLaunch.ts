/**
 * Lançar por mesa ("m42"): várias comandas da mesma mesa num envio só.
 * Cada comanda continua com o seu pedido (a conta é por comanda); aqui ficam
 * as contas da tela (quem recebe o quê) e o papel da mesa, quando a regra
 * "um papel por setor para a mesa" está ligada.
 * Desenho: docs/superpowers/specs/2026-12-15-mesa-regras-pedidos-design.md
 */
import { sanitizePrintJob, type PrintJobItem } from "./printJobs";
import { newSaleId } from "./catalog";
import { lineProblem, MAX_QTY, MAX_TABLE, splitBySector, type LaunchEntry, type OrderLine } from "./orders";

/** Até quantas comandas numa mesa (o mesmo limite de juntar no fechamento). */
export const MAX_MESA_COMANDAS = 10;
/** Itens por papel (o banco aceita até 60): passou, sai outro papel do mesmo setor. */
export const MAX_ROUND_JOB_ITEMS = 60;

export type MesaGroup = { number: number; lines: OrderLine[] };

/** "m42", "M42", "m 42" → 42. */
/** Mesas juntas (ex.: 1 e 2) abertas de uma vez, no máximo. */
export const MAX_JOINED_TABLES = 4;

/** Modo Mesa (teclado numérico): "42" ou mesas juntas "1,2" (vírgula, ponto, #, espaço ou +). */
export function parseTablesInput(raw: string): number[] | null {
  const t = raw.trim();
  if (!/^\d{1,3}([\s,.;#+]+\d{1,3})*$/.test(t)) return null;
  const tables = [...new Set(t.split(/[\s,.;#+]+/).map(Number))];
  if (tables.length > MAX_JOINED_TABLES || tables.some((n) => n < 1 || n > MAX_TABLE)) return null;
  return tables;
}

/** "m42" ou "m1,2" no campo da comanda (atalho de quem usa teclado): as mesas, ou null. */
export function parseMesaInput(raw: string): number[] | null {
  const m = /^m\s*(.+)$/i.exec(raw.trim());
  return m ? parseTablesInput(m[1]) : null;
}

/** O papel de cada setor para a mesa inteira: itens iguais (nome, observação) somados. */
export function roundJobs(groups: MesaGroup[], sectorOrder: string[]): { sector: string; items: PrintJobItem[] }[] {
  const bySector = new Map<string, PrintJobItem[]>();
  for (const g of groups)
    for (const { sector, items } of splitBySector(g.lines, sectorOrder)) {
      const list = bySector.get(sector) ?? [];
      for (const it of items) {
        const same = list.find((x) => x.name === it.name && (x.notes ?? "") === (it.notes ?? "") && !!x.obs === !!it.obs);
        // Observação repetida (a mesma em duas comandas) sai uma vez só
        if (same) same.qty = it.obs ? same.qty : same.qty + it.qty;
        else list.push({ ...it });
      }
      bySector.set(sector, list);
    }
  const rank = (s: string) => {
    const i = sectorOrder.findIndex((x) => x.toLowerCase() === s.toLowerCase());
    return i < 0 ? sectorOrder.length : i;
  };
  const out: { sector: string; items: PrintJobItem[] }[] = [];
  const sectors = [...bySector.keys()].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  for (const sector of sectors) {
    // Observações primeiro (como no papel de uma comanda)
    const items = [...bySector.get(sector)!].sort((a, b) => Number(!!b.obs) - Number(!!a.obs));
    for (let i = 0; i < items.length; i += MAX_ROUND_JOB_ITEMS) out.push({ sector, items: items.slice(i, i + MAX_ROUND_JOB_ITEMS) });
  }
  return out;
}

/** Aplica `add` nas linhas de cada comanda marcada (as outras ficam como estão). */
export function addToSelected(groups: MesaGroup[], selected: number[], add: (lines: OrderLine[]) => OrderLine[]): MesaGroup[] {
  return groups.map((g) => (selected.includes(g.number) ? { ...g, lines: add(g.lines) } : g));
}

/** A mesma linha (detalhes escolhidos uma vez) nas outras comandas, cada uma com a sua chave. */
export function copyLine(groups: MesaGroup[], from: number, key: string, to: number[]): MesaGroup[] {
  const line = groups.find((g) => g.number === from)?.lines.find((l) => l.key === key);
  if (!line) return groups;
  return groups.map((g) => (g.number !== from && to.includes(g.number) ? { ...g, lines: [...g.lines, { ...line, key: newSaleId() }] } : g));
}

// ── Completar os detalhes (acompanhamento, extras…) comanda por comanda ──

/** Uma linha de uma comanda da mesa. */
export type LineRef = { number: number; key: string };
export const findLine = (groups: MesaGroup[], r: LineRef) => groups.find((g) => g.number === r.number)?.lines.find((l) => l.key === r.key) ?? null;

/** Tudo que falta completar na mesa: item por item (o mesmo item de todas as comandas junto). */
export function pendingRefs(groups: MesaGroup[], index: Map<number, LaunchEntry>): LineRef[] {
  const out: { ref: LineRef; code: number }[] = [];
  for (const g of groups) for (const l of g.lines) if (lineProblem(l, index)) out.push({ ref: { number: g.number, key: l.key }, code: l.code });
  const order = [...new Set(out.map((x) => x.code))];
  return out.sort((a, b) => order.indexOf(a.code) - order.indexOf(b.code)).map((x) => x.ref);
}

/** O mesmo item nas comandas da mesa (para trocar de uma para a outra com os detalhes abertos). */
export function sameItemRefs(groups: MesaGroup[], line: OrderLine): LineRef[] {
  if (line.tag) return [];
  return groups.flatMap((g) => g.lines.filter((l) => !l.tag && l.kind === line.kind && l.code === line.code).map((l) => ({ number: g.number, key: l.key })));
}

/** Põe em `to` só o que mudou de `before` para `after` (o resto da linha fica como está). */
export function applyChange(to: OrderLine, before: OrderLine, after: OrderLine): OrderLine {
  const out = { ...to } as Record<string, unknown>;
  const a = before as unknown as Record<string, unknown>;
  const b = after as unknown as Record<string, unknown>;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (k === "key" || a[k] === b[k]) continue;
    if (k in b) out[k] = b[k];
    else delete out[k];
  }
  return out as unknown as OrderLine;
}

/** Muda uma linha; com `also`, a mesma mudança nas outras do mesmo item. */
export function changeLines(groups: MesaGroup[], ref: LineRef, after: OrderLine, also: LineRef[] = []): MesaGroup[] {
  const before = findLine(groups, ref);
  if (!before) return groups;
  return groups.map((g) => ({
    ...g,
    lines: g.lines.map((l) => {
      if (g.number === ref.number && l.key === ref.key) return after;
      return l.code === before.code && also.some((r) => r.number === g.number && r.key === l.key) ? applyChange(l, before, after) : l;
    }),
  }));
}

/** Ligou "Igual para todas": o que já foi escolhido nesta vai para as outras do mesmo item (a quantidade de cada uma fica). */
export function copyChoices(groups: MesaGroup[], ref: LineRef, also: LineRef[]): MesaGroup[] {
  const from = findLine(groups, ref);
  if (!from) return groups;
  return groups.map((g) => ({
    ...g,
    lines: g.lines.map((l) => (l.key !== from.key && l.code === from.code && also.some((r) => r.number === g.number && r.key === l.key) ? { ...from, key: l.key, qty: l.qty } : l)),
  }));
}

/** A próxima da lista que ainda falta completar, depois desta (dá a volta). Null: tudo certo. */
export function nextPending(groups: MesaGroup[], refs: LineRef[], at: number, index: Map<number, LaunchEntry>): number | null {
  for (let i = 1; i < refs.length; i++) {
    const j = (at + i) % refs.length;
    const l = findLine(groups, refs[j]);
    if (l && lineProblem(l, index)) return j;
  }
  return null;
}

/** Mesma linha tirando a chave e a quantidade (para juntar ao passar de comanda). */
const sameLine = (a: OrderLine, b: OrderLine) => JSON.stringify({ ...a, key: "", qty: 0 }) === JSON.stringify({ ...b, key: "", qty: 0 });

/** Passa a linha de uma comanda para outra (junta com a igual, se houver). */
export function moveLine(groups: MesaGroup[], from: number, key: string, to: number): MesaGroup[] {
  const line = groups.find((g) => g.number === from)?.lines.find((l) => l.key === key);
  if (!line || from === to || !groups.some((g) => g.number === to)) return groups;
  return groups.map((g) => {
    if (g.number === from) return { ...g, lines: g.lines.filter((l) => l.key !== key) };
    if (g.number !== to) return g;
    const same = g.lines.findIndex((l) => sameLine(l, line) && l.qty + line.qty <= MAX_QTY);
    if (same < 0) return { ...g, lines: [...g.lines, line] };
    return { ...g, lines: g.lines.map((l, i) => (i === same ? { ...l, qty: l.qty + line.qty } : l)) };
  });
}

// ── Papel da mesa no envio ──

/** Um papel da mesa, já com o id escolhido antes do envio. */
export type RoundJob = { id: string; sector: string; comanda: string; items: PrintJobItem[] };
/**
 * O que cada pedido da mesa leva quando o papel é um por setor: os ids dos
 * papéis (todos guardam), os papéis (só o último pedido cria) e os pedidos da mesa
 * (se o último for recusado, os papéis saem por um dos outros).
 */
export type RoundPrint = { printJobIds: string[]; jobs: RoundJob[]; orderIds: string[]; tableLabel?: string };

/** A mesa no papel: "42" ou, com mesas juntas, "1+2". */
export const roundTableLabel = (tables: number[]) => tables.join("+");
const LABEL = /^\d{1,3}(\+\d{1,3}){0,3}$/;

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const ids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && ID.test(x)).slice(0, 40) : []);

/** Lê o papel da mesa guardado (fila do aparelho); papel estranho cai. */
export function sanitizeRoundPrint(raw: unknown): RoundPrint | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const jobs: RoundJob[] = [];
  for (const j of Array.isArray(r.jobs) ? r.jobs.slice(0, 40) : []) {
    const o = (j && typeof j === "object" ? j : {}) as Record<string, unknown>;
    const id = typeof o.id === "string" && ID.test(o.id) ? o.id : "";
    const job = sanitizePrintJob(id, o);
    if (!id || !o.sector || !job.items.length) continue;
    jobs.push({ id, sector: job.sector, comanda: job.comanda ?? "", items: job.items });
  }
  const label = typeof r.tableLabel === "string" && LABEL.test(r.tableLabel) ? r.tableLabel : undefined;
  return { printJobIds: ids(r.printJobIds), jobs, orderIds: ids(r.orderIds), ...(label ? { tableLabel: label } : {}) };
}
