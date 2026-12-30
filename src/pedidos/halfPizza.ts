/**
 * Pizza meio a meio, sem tela e sem banco. A linha é a primeira metade (o item
 * lançado); a outra metade fica em `half`. Divide com a MESMA opção (Grande
 * com Grande) de outra pizza marcada, visível e não em falta. Preço: o maior
 * dos dois sabores. Desenho: docs/superpowers/specs/2026-12-08-pedidos-melhorias-design.md (nona rodada).
 */
import { lineFromEntry, MAX_QTY, unavailableWord, type LaunchEntry, type LaunchItem, type OrderLine } from "./orders";

const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/**
 * Lista para o garçom: as pizzas que dividem com esta, pelo sabor; as em falta
 * e as invisíveis no cardápio vão no fim, marcadas (`out`), para ele saber.
 */
export function halfChoices(index: Map<number, LaunchEntry>, entry: LaunchItem): { entry: LaunchItem; out: string | null }[] {
  if (!entry.half) return [];
  const label = fold(entry.half.label);
  return [...index.values()]
    .filter((e): e is LaunchItem => e.kind === "item" && !!e.half && e.refId !== entry.refId && fold(e.half.label) === label)
    .map((e) => ({ entry: e, out: e.soldOut ? unavailableWord(e) : null }))
    .sort((a, b) => Number(!!a.out) - Number(!!b.out) || flavorOf(a.entry).localeCompare(flavorOf(b.entry), "pt-BR") || a.entry.code - b.entry.code);
}

/** As pizzas que podem ser a outra metade agora (visíveis e não em falta), pelo sabor. */
export const halfPartners = (index: Map<number, LaunchEntry>, entry: LaunchItem): LaunchItem[] => halfChoices(index, entry).flatMap((c) => (c.out ? [] : [c.entry]));

/**
 * "Meio a meio" no cardápio: com um só tamanho que divide (e não em falta),
 * vai direto nele, sem perguntar o tamanho. Com dois ou mais, `null`.
 */
export function directHalf(options: LaunchItem[]): LaunchItem | null {
  const open = options.filter((o) => o.half && !o.soldOut);
  return open.length === 1 ? open[0] : null;
}

/** "Pizza de Calabresa" → "Calabresa"; sem "Pizza" no começo, o nome fica. */
const flavor = (name: string) => name.trim().replace(/^pizza\s+(?:(?:de|da|do|dos|das)\s+)?/i, "");
/** O sabor para mostrar na lista ("Calabresa"). */
export const flavorOf = (e: LaunchItem) => flavor(e.half?.itemName ?? e.name);
const startsWithPizza = (name: string) => /^pizza\s/i.test(name.trim());

/** "Pizza ½ Cinco Queijos + ½ Calabresa (Grande)". */
export function halfName(a: LaunchItem, b: LaunchItem): string {
  const an = a.half?.itemName ?? a.name;
  const bn = b.half?.itemName ?? b.name;
  const both = startsWithPizza(an) && startsWithPizza(bn);
  const body = both ? `Pizza ½ ${flavor(an)} + ½ ${flavor(bn)}` : `½ ${an.trim()} + ½ ${bn.trim()}`;
  const label = a.half?.label.trim();
  return (label ? `${body} (${label})` : body).slice(0, 120);
}

/** A linha vira meio a meio com `partner` (mantém quantidade, extras e observação). */
export function withHalf(line: OrderLine, entry: LaunchItem, partner: LaunchItem): OrderLine {
  const { needsHalf: _asked, ...rest } = line;
  void _asked;
  return {
    ...rest,
    name: halfName(entry, partner),
    unitCents: Math.max(entry.priceCents, partner.priceCents),
    half: { refId: partner.refId, optionId: partner.optionId, code: partner.code, names: [entry.name, partner.name] },
  };
}

/** "½" no cardápio: a pizza entra esperando a outra metade (sem ela, a comanda não é enviada). */
export const halfPendingLine = (entry: LaunchItem): OrderLine => ({ ...lineFromEntry(entry), needsHalf: true });

/** Volta a ser a pizza inteira do item da linha. */
export function withoutHalf(line: OrderLine, entry: LaunchItem): OrderLine {
  const { half: _half, needsHalf: _asked, ...rest } = line;
  void _half;
  void _asked;
  return { ...rest, name: entry.name, unitCents: entry.priceCents };
}

/** "43/47" na busca: os dois códigos. */
export function parseHalfTerm(term: string): [number, number] | null {
  const m = /^\s*(\d{1,5})\s*\/\s*(\d{1,5})\s*$/.exec(term);
  return m ? [Number(m[1]), Number(m[2])] : null;
}

/** Confere o par digitado: as duas entradas, ou o motivo de não dar. */
export function resolveHalf(index: Map<number, LaunchEntry>, a: number, b: number): { entry: LaunchItem; partner: LaunchItem } | string {
  if (a === b) return "Os dois códigos são do mesmo sabor.";
  for (const code of [a, b]) if (!index.has(code)) return `Código ${code} não existe ou está fora dos pedidos.`;
  const [ea, eb] = [index.get(a)!, index.get(b)!];
  for (const e of [ea, eb]) if (e.kind !== "item" || !e.half) return `${e.name} não é vendida meio a meio.`;
  const [entry, partner] = [ea as LaunchItem, eb as LaunchItem];
  if (entry.refId === partner.refId) return "Os dois códigos são do mesmo sabor.";
  for (const e of [entry, partner]) if (e.soldOut) return `${e.name} está ${unavailableWord(e)} agora.`;
  if (!halfPartners(index, entry).some((p) => p.code === partner.code)) return `${partner.name} não divide com ${entry.name}.`;
  return { entry, partner };
}

/** Lança `qty` pizzas meio a meio: o mesmo par (sem observação nem extra) soma na quantidade. */
export function addHalf(lines: OrderLine[], entry: LaunchItem, partner: LaunchItem, qty = 1): OrderLine[] {
  const n = Math.min(Math.max(1, Math.round(qty) || 1), MAX_QTY);
  const same = lines.findIndex(
    (l) => l.kind === "item" && !l.tag && l.code === entry.code && l.half?.code === partner.code && !l.notes && !l.addons.length && !l.side && l.qty < MAX_QTY,
  );
  if (same >= 0) return lines.map((l, i) => (i === same ? { ...l, qty: Math.min(MAX_QTY, l.qty + n) } : l));
  return [...lines, { ...withHalf(lineFromEntry(entry), entry, partner), qty: n }];
}

