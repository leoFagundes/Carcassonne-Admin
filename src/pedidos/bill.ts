/**
 * Cálculo da conta (Pedidos, etapa 3), sem banco e sem tela: o mesmo cálculo
 * serve a tela de fechamento, a impressão e (no futuro) o servidor.
 *
 * Ordem (docs/superpowers/specs/2026-12-06-fechar-conta-design.md):
 *   1. itens lançados, unidade por unidade;
 *   2. ajustes do gerente (cancelar, cortesia, desconto R$/%) em itens e entradas;
 *   3. entradas (uma por comanda, pelo dia de trabalho em que abriu); o
 *      Passaporte de um combo lançado cobre uma (já está no preço do combo);
 *   4. combos automáticos com o que sobrou sem ajuste;
 *   5. desconto por consumo nas entradas que sobraram;
 *   6. desconto na conta toda;
 *   7. taxa de serviço sobre o resultado (sem a entrada, salvo regra).
 * Centavos sempre inteiros; repartições por maior resto (somam exato).
 */
import { splitByShares } from "@/caixa/calc";
import { allocateShared, inKey, inNote, outNote, type RowShare, type SharedIn, type SharedLine } from "./sharedLines";
import { consumoRuleFor, entradaPriceFor, slotFits, type AutoCombo, type ClosingRules } from "./closingRules";
import type { ManualCombo } from "./manualCombo";
import { addonsCents } from "./addons";
import { addonLabels, liveLines, type ComandaOrder, type OrderLine } from "./orders";

/**
 * `ref`: o item do cardápio ("itemId:optionId"), para os combos acharem o item mesmo com o código trocado.
 * `half`: pizza meio a meio, a outra metade (e os nomes inteiros dos dois sabores).
 * `passports`: combo lançado com Passaporte, quantas entradas cada unidade cobre.
 */
export type BillLine = { id: string; kind: "item" | "combo"; code: number; name: string; detail: string; qty: number; unitCents: number; ref?: string; half?: BillHalf; passports?: number };
export type BillHalf = { code: number; ref: string; names: [string, string] };
/** `aniversariante`: a entrada sai sozinha (regra), fora de combo e de desconto por consumo. */
export type BillComanda = { id: string; number: number; table: number; openedAt: number; lines: BillLine[]; aniversariante?: boolean };

export type AdjustMode = "valor" | "percentual" | "cortesia" | "cancelar";
export type AdjustTarget = { kind: "linha"; lineId: string; qty: number } | { kind: "entrada"; comandaId: string } | { kind: "conta" };
/** `amount`: centavos ("valor") ou pontos-base ("percentual"; 10% = 1000). */
export type Adjustment = { id: string; target: AdjustTarget; mode: AdjustMode; amount: number; reason: string; byName: string };

/**
 * Escolhas de quem fecha. `consumo: false` tira o desconto por consumo desta conta;
 * `skipCombos`: regras de combo desfeitas nesta conta (os outros combos continuam).
 * `manualCombos`: combos que quem fecha montou escolhendo os itens (garçom esqueceu de lançar o combo).
 */
export type BillOptions = {
  service: boolean;
  autoCombos: boolean;
  consumo?: boolean;
  skipCombos?: string[];
  manualCombos?: ManualCombo[];
  addedLines?: AddedLine[];
  /** Itens divididos com comandas de outra conta do grupo (sharedLines.ts). */
  shared?: SharedLine[];
};

/**
 * Item que quem fecha pôs na conta (garçom esqueceu de lançar, avulso combinado na hora).
 * Só na conta: não vai para os pedidos nem imprime no setor. `code` 0 = avulso.
 */
export type AddedLine = { id: string; comandaId: string; code: number; name: string; detail: string; qty: number; unitCents: number; byName: string };

export const MAX_ADDED_LINES = 30;
const ADDED_PREFIX = "add:";
export const ADDED_DETAIL = "adicionado no fechamento";

/** Itens adicionados lidos do banco (os quebrados saem). */
export function sanitizeAddedLines(raw: unknown): AddedLine[] {
  const txt = (v: unknown, max: number) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");
  const int = (v: unknown, min: number, max: number) => (typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null);
  return (Array.isArray(raw) ? raw : []).slice(0, MAX_ADDED_LINES).flatMap((x): AddedLine[] => {
    const r = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const id = txt(r.id, 24);
    const comandaId = txt(r.comandaId, 64);
    const name = txt(r.name, 60);
    const qty = int(r.qty, 1, 99);
    const unitCents = int(r.unitCents, 0, 100_000_00);
    if (!id || !comandaId || !name || qty === null || unitCents === null) return [];
    return [{ id, comandaId, code: int(r.code, 0, 99_999) ?? 0, name, detail: txt(r.detail, 60), qty, unitCents, byName: txt(r.byName, 60) }];
  });
}

/** Id do item adicionado no fechamento (null = linha lançada no pedido). */
export const addedLineId = (lineId: string | null): string | null => (lineId?.startsWith(ADDED_PREFIX) ? lineId.slice(ADDED_PREFIX.length) : null);

/** Junta os itens adicionados às comandas (os de comanda que saiu da conta viram aviso). */
export function withAddedLines(comandas: BillComanda[], added: AddedLine[], warnings: string[] = []): BillComanda[] {
  if (!added.length) return comandas;
  const ids = new Set(comandas.map((c) => c.id));
  for (const a of added) if (!ids.has(a.comandaId)) warnings.push(`${a.name} ${ADDED_DETAIL} saiu da conta: a comanda dele não está mais junto.`);
  return comandas.map((c) => ({
    ...c,
    lines: [
      ...c.lines,
      ...added
        .filter((a) => a.comandaId === c.id)
        .map((a): BillLine => ({ id: `${ADDED_PREFIX}${a.id}`, kind: "item", code: a.code, name: a.name, detail: [ADDED_DETAIL, a.detail].filter(Boolean).join(" · "), qty: a.qty, unitCents: a.unitCents })),
    ],
  }));
}

export type BillPart = { comandaId: string; label: string; cents: number; serviceBaseCents: number };

export type BillRow = {
  key: string;
  type: "item" | "entrada" | "combo";
  label: string;
  detail: string;
  qty: number;
  grossCents: number;
  discountCents: number;
  netCents: number;
  adjustment: Adjustment | null;
  /** Desconto que a regra deu sozinha (consumo; aniversariante e combo lançado com Passaporte: a entrada inteira). */
  auto: "consumo" | "aniversariante" | "combo" | null;
  /** Combo: a regra que montou (automático) ou o id do combo montado na mão (para desfazer). */
  comboId?: string;
  /** Combo montado na mão por quem fechou. */
  manual?: boolean;
  /** Linha lançada (itens) e comanda dona (itens e entradas). */
  lineId: string | null;
  comandaId: string | null;
  /** Para quem vai o valor (combo: cada parte para a sua comanda). */
  parts: BillPart[];
  serviceBaseCents: number;
  /** Pizza meio a meio: os dois sabores (cada um conta meia nas estatísticas). */
  halves?: [string, string];
  /** Código lançado (itens; 0 = avulso). Entrada e combo não têm. */
  code?: number;
  /** Combo: os códigos dos itens que entraram nele (sem a entrada). */
  partCodes?: number[];
  /** Dividida com outra conta do grupo: o valor da linha já é só a parte desta conta. */
  share?: RowShare;
};

export type BillResult = {
  rows: BillRow[];
  subtotalCents: number;
  contaAdjustments: { adjustment: Adjustment; cents: number }[];
  contaDiscountCents: number;
  serviceBps: number;
  serviceBaseCents: number;
  serviceCents: number;
  totalCents: number;
  /** Tudo que o cliente deixou de pagar (combos, consumo, ajustes), sem os cancelados. */
  savingsCents: number;
  /**
   * Desconto por consumo: `ruleOn` = a regra vale hoje; `on` = quem fecha deixou ligado;
   * `missingCents`: quanto falta de consumo para mais uma entrada ganhar desconto (null = nada a ganhar).
   */
  consumo: { baseCents: number; count: number; applied: number; ruleOn: boolean; on: boolean; everyCents: number; missingCents: number | null };
  byComanda: { comandaId: string; number: number; netCents: number; contaDiscountCents: number; serviceCents: number; totalCents: number }[];
  warnings: string[];
};

// ── Linhas a partir dos pedidos lançados ──

/** Uma linha por item lançado (preço com os extras). Observação (da linha ou como item) não vai para a conta. */
export function billLinesFromOrders(orders: ComandaOrder[]): BillLine[] {
  return orders.flatMap((o) =>
    liveLines(o).filter((l) => l.tag !== "obs").map((l) => ({
      id: `${o.id}:${l.key}`,
      kind: l.kind,
      code: l.code,
      name: l.name,
      detail: [
        o.transfer ? `veio da ${o.transfer.fromNumber}` : "",
        ...(l.kind === "combo" ? l.parts.map((p) => (p.qty > 1 ? `${p.qty}x ${p.name}` : p.name)) : [l.tag === "avulso" ? "avulso" : "", l.side ?? "", ...addonLabels(l)]),
      ]
        .filter(Boolean)
        .join(" · "),
      qty: l.qty,
      unitCents: l.unitCents + addonsCents(l.addons),
      ...(l.kind === "item" && !l.tag && l.refId ? { ref: `${l.refId}:${l.optionId ?? ""}` } : {}),
      ...(l.kind === "item" && l.half ? { half: { code: l.half.code, ref: `${l.half.refId}:${l.half.optionId}`, names: l.half.names } } : {}),
      ...passportsOf(l),
    })),
  );
}

/** Partes sem item do combo lançado = Passaporte (vale para os lançados antes desta regra). */
function passportsOf(l: OrderLine): { passports?: number } {
  const n = l.kind === "combo" ? l.parts.reduce((s, p) => s + (p.itemId === null ? p.qty : 0), 0) : 0;
  return n > 0 ? { passports: n } : {};
}

/**
 * Entradas que os combos lançados já cobrem: comanda → nome do combo. Cada
 * Passaporte cobre uma: primeiro a da comanda em que foi lançado; o que sobra
 * (2 unidades, combo de casal), as das outras comandas da mesma conta.
 * Combo cancelado não cobre; cortesia e desconto no combo não mudam nada.
 */
export function entradasInCombo(comandas: BillComanda[], rules: ClosingRules, adjustments: Adjustment[]): Map<string, string> {
  const covered = new Map<string, string>();
  const pays = (c: BillComanda) => !c.aniversariante && entradaPriceFor(rules, c.openedAt) > 0;
  const spare: string[] = [];
  for (const c of comandas) {
    const names = c.lines.flatMap((l) => (l.passports ? Array<string>(l.passports * keptQty(l, adjustments)).fill(l.name) : []));
    if (names.length && pays(c)) covered.set(c.id, names.shift()!);
    spare.push(...names);
  }
  if (!spare.length) return covered;
  // Entrada que já saiu inteira (cortesia, cancelada) não gasta Passaporte
  const waived = new Set(adjustments.flatMap((a) => (a.target.kind === "entrada" && (a.mode === "cortesia" || a.mode === "cancelar") ? [a.target.comandaId] : [])));
  const open = comandas.filter((c) => pays(c) && !covered.has(c.id) && !waived.has(c.id)).sort((a, b) => entradaPriceFor(rules, b.openedAt) - entradaPriceFor(rules, a.openedAt));
  open.slice(0, spare.length).forEach((c, i) => covered.set(c.id, spare[i]));
  return covered;
}

/** Unidades da linha que não foram canceladas pelos ajustes (na ordem em que a conta aplica). */
function keptQty(line: BillLine, adjustments: Adjustment[]): number {
  let free = line.qty;
  let kept = line.qty;
  for (const a of adjustments) {
    if (a.target.kind !== "linha" || a.target.lineId !== line.id) continue;
    const n = Math.min(free, Math.max(1, a.target.qty));
    free -= n;
    if (a.mode === "cancelar") kept -= n;
  }
  return kept;
}

/** "incluída no combo CarcaPromo" ("Combo Happy" já diz que é combo). */
const inComboText = (name: string) => `incluída no ${/^combo\b/i.test(name) ? name : `combo ${name}`}`;

// ── Cálculo ──

type Unit = {
  line: BillLine;
  comandaId: string;
  adj: Adjustment | null;
  combo: number | null;
};
type Entrada = { comanda: BillComanda; priceCents: number; adj: Adjustment | null; combo: number | null; consumoCents: number; aniv: boolean; inCombo: string | null };
type ComboMatch = { combo: AutoCombo; units: Unit[]; entradas: Entrada[]; saving: number; same: number; manualId?: string };

const discountFor = (adj: Adjustment, gross: number) => {
  if (adj.mode === "cortesia" || adj.mode === "cancelar") return gross;
  if (adj.mode === "valor") return Math.min(Math.max(0, adj.amount), gross);
  return Math.min(gross, Math.round((gross * Math.min(Math.max(0, adj.amount), 10000)) / 10000));
};

/** Procura a melhor montagem de cada combo (maior desconto; no empate, mais itens da mesma comanda). */
function bestCombo(combos: AutoCombo[], units: Unit[], entradas: Entrada[], comandas: BillComanda[]): ComboMatch | null {
  let best: ComboMatch | null = null;
  for (const combo of combos) {
    for (const anchor of comandas) {
      const used = new Set<Unit>();
      const usedE = new Set<Entrada>();
      const pickedUnits: Unit[] = [];
      const pickedEntradas: Entrada[] = [];
      let ok = true;
      for (const slot of combo.slots) {
        if (slot.entrada) {
          const e = entradas
            .filter((x) => !usedE.has(x))
            .sort((a, b) => Number(b.comanda.id === anchor.id) - Number(a.comanda.id === anchor.id) || b.priceCents - a.priceCents)[0];
          if (!e) {
            ok = false;
            break;
          }
          usedE.add(e);
          pickedEntradas.push(e);
        } else {
          const u = units
            .filter((x) => !used.has(x) && slotFits(slot, x.line))
            .sort((a, b) => Number(b.comandaId === anchor.id) - Number(a.comandaId === anchor.id) || b.line.unitCents - a.line.unitCents)[0];
          if (!u) {
            ok = false;
            break;
          }
          used.add(u);
          pickedUnits.push(u);
        }
      }
      if (!ok) continue;
      const gross = pickedUnits.reduce((s, u) => s + u.line.unitCents, 0) + pickedEntradas.reduce((s, e) => s + e.priceCents, 0);
      const saving = gross - combo.priceCents;
      if (saving <= 0) continue;
      const same = pickedUnits.filter((u) => u.comandaId === anchor.id).length + pickedEntradas.filter((e) => e.comanda.id === anchor.id).length;
      if (!best || saving > best.saving || (saving === best.saving && same > best.same)) best = { combo, units: pickedUnits, entradas: pickedEntradas, saving, same };
    }
  }
  return best;
}

/** Reparte `total` entre os donos pelos pesos (maior resto). Pesos todos zero: nada. */
const shareOut = (total: number, weights: number[]) => (weights.some((w) => w > 0) ? splitByShares(total, weights.map((w) => Math.max(0, w) / 100)) : weights.map(() => 0));

export function computeBill(launched: BillComanda[], rules: ClosingRules, adjustments: Adjustment[], options: BillOptions): BillResult {
  const warnings: string[] = [];
  const comandas = withAddedLines(launched, options.addedLines ?? [], warnings);
  const multi = comandas.length > 1;
  const entradaLabel = (c: BillComanda) => (multi ? `${rules.entrada.label} (${c.number})` : rules.entrada.label);

  // 1. Unidades
  const units: Unit[] = comandas.flatMap((c) => c.lines.flatMap((line) => Array.from({ length: line.qty }, () => ({ line, comandaId: c.id, adj: null, combo: null }))));
  // 3. Entradas (antes dos ajustes, que podem mirar nelas)
  const inCombo = entradasInCombo(comandas, rules, adjustments);
  const entradas: Entrada[] = comandas
    .map((c) => ({ comanda: c, priceCents: entradaPriceFor(rules, c.openedAt), adj: null, combo: null, consumoCents: 0, aniv: c.aniversariante === true, inCombo: inCombo.get(c.id) ?? null }))
    .filter((e) => e.priceCents > 0);

  // 2. Ajustes do gerente
  const contaAdjs: Adjustment[] = [];
  for (const a of adjustments) {
    if (a.target.kind === "conta") {
      if (a.mode !== "cancelar") contaAdjs.push(a);
      continue;
    }
    if (a.target.kind === "entrada") {
      const comandaId = a.target.comandaId;
      const e = entradas.find((x) => x.comanda.id === comandaId && !x.adj);
      if (e?.aniv) warnings.push(`Ajuste na entrada ignorado (${a.reason}): a entrada já sai pelo aniversariante.`);
      else if (e?.inCombo) warnings.push(`Ajuste na entrada ignorado (${a.reason}): ela está ${inComboText(e.inCombo)}.`);
      else if (e) e.adj = a;
      else warnings.push(`Ajuste na entrada ignorado (${a.reason}): a comanda não tem entrada.`);
      continue;
    }
    const lineId = a.target.lineId;
    const free = units.filter((u) => u.line.id === lineId && !u.adj);
    if (!free.length) {
      warnings.push(`Ajuste ignorado (${a.reason}): o item não está mais na conta.`);
      continue;
    }
    for (const u of free.slice(0, Math.max(1, a.target.qty))) u.adj = a;
  }

  // 4. Combos montados na mão (antes dos automáticos: quem fecha manda)
  const applied: ComboMatch[] = [];
  for (const mc of options.manualCombos ?? []) {
    const pickedUnits: Unit[] = [];
    const pickedEntradas: Entrada[] = [];
    let ok = true;
    for (const slot of mc.combo.slots) {
      const p = mc.picks.find((x) => x.slotId === slot.id);
      if (slot.entrada) {
        const e = entradas.find((x) => x.comanda.id === p?.comandaId && !x.adj && !x.aniv && !x.inCombo && x.combo === null && !pickedEntradas.includes(x));
        if (e) pickedEntradas.push(e);
        else ok = false;
      } else {
        const u = units.find(
          (x) => x.line.id === p?.lineId && x.line.kind === "item" && slotFits(slot, x.line) && !x.adj && x.combo === null && !pickedUnits.includes(x),
        );
        if (u) pickedUnits.push(u);
        else ok = false;
      }
      if (!ok) break;
    }
    if (!ok) {
      warnings.push(`Combo ${mc.combo.name} desfeito: um item escolhido não está mais livre na conta.`);
      continue;
    }
    const gross = pickedUnits.reduce((s, u) => s + u.line.unitCents, 0) + pickedEntradas.reduce((s, e) => s + e.priceCents, 0);
    if (gross - mc.combo.priceCents <= 0) {
      warnings.push(`Combo ${mc.combo.name} não montado: não sai mais barato que os itens separados.`);
      continue;
    }
    const idx = applied.length;
    pickedUnits.forEach((u) => (u.combo = idx));
    pickedEntradas.forEach((e) => (e.combo = idx));
    applied.push({ combo: mc.combo, units: pickedUnits, entradas: pickedEntradas, saving: gross - mc.combo.priceCents, same: 0, manualId: mc.id });
  }

  // 4b. Combos automáticos com o que sobrou
  const skip = new Set(options.skipCombos ?? []);
  const activeCombos = rules.combos.filter((c) => c.active && !skip.has(c.id));
  if (options.autoCombos && activeCombos.length) {
    for (;;) {
      const freeUnits = units.filter((u) => !u.adj && u.combo === null && u.line.kind === "item");
      const freeEntradas = entradas.filter((e) => !e.adj && !e.aniv && !e.inCombo && e.combo === null);
      const match = bestCombo(activeCombos, freeUnits, freeEntradas, comandas);
      if (!match) break;
      const idx = applied.length;
      match.units.forEach((u) => (u.combo = idx));
      match.entradas.forEach((e) => (e.combo = idx));
      applied.push(match);
    }
  }

  // Linhas de itens: unidades seguidas da mesma linha e do mesmo ajuste
  const rows: BillRow[] = [];
  const itemRow = (group: Unit[]): BillRow => {
    const { line, comandaId, adj } = group[0];
    const gross = line.unitCents * group.length;
    const discount = adj ? discountFor(adj, gross) : 0;
    const net = gross - discount;
    return {
      key: `item:${line.id}:${adj?.id ?? "-"}`,
      type: "item",
      label: line.name,
      detail: line.detail,
      qty: group.length,
      grossCents: gross,
      discountCents: discount,
      netCents: net,
      adjustment: adj,
      auto: null,
      lineId: line.id,
      comandaId,
      parts: [{ comandaId, label: line.name, cents: net, serviceBaseCents: net }],
      serviceBaseCents: net,
      ...(line.half ? { halves: line.half.names } : {}),
      code: line.code,
    };
  };
  for (const c of comandas) {
    for (const line of c.lines) {
      const left = units.filter((u) => u.line === line && u.combo === null);
      const groups = new Map<string, Unit[]>();
      for (const u of left) groups.set(u.adj?.id ?? "-", [...(groups.get(u.adj?.id ?? "-") ?? []), u]);
      for (const g of groups.values()) rows.push(itemRow(g));
    }
  }

  // Linhas dos combos (na mão e automáticos)
  applied.forEach((m, i) => {
    const comps = [
      ...m.units.map((u) => ({ comandaId: u.comandaId, label: u.line.name, price: u.line.unitCents, entrada: false })),
      ...m.entradas.map((e) => ({ comandaId: e.comanda.id, label: entradaLabel(e.comanda), price: e.priceCents, entrada: true })),
    ];
    const gross = comps.reduce((s, x) => s + x.price, 0);
    const shares = shareOut(m.combo.priceCents, comps.map((x) => x.price));
    const parts = comps.map((x, j) => ({ comandaId: x.comandaId, label: x.label, cents: shares[j], serviceBaseCents: x.entrada && !rules.service.onEntrada ? 0 : shares[j] }));
    rows.push({
      key: m.manualId ? `manual:${m.manualId}` : `combo:${m.combo.id}:${i}`,
      type: "combo",
      comboId: m.manualId ?? m.combo.id,
      ...(m.manualId ? { manual: true } : {}),
      label: m.combo.name,
      detail: comps.map((x) => x.label).join(" + "),
      qty: 1,
      grossCents: gross,
      discountCents: gross - m.combo.priceCents,
      netCents: m.combo.priceCents,
      adjustment: null,
      auto: null,
      lineId: null,
      comandaId: null,
      parts,
      serviceBaseCents: parts.reduce((s, p) => s + p.serviceBaseCents, 0),
      partCodes: m.units.map((u) => u.line.code),
    });
  });

  // 5. Desconto por consumo (itens pelo preço do cardápio, menos o que o gerente descontou)
  const consumoBase =
    rows.filter((r) => r.type === "item").reduce((s, r) => s + r.netCents, 0) +
    applied.reduce((s, m) => s + m.units.reduce((t, u) => t + u.line.unitCents, 0), 0);
  // Regra do dia em que a primeira comanda abriu (comandas juntas somam)
  const firstOpened = comandas.reduce((m, c) => Math.min(m, c.openedAt), Infinity);
  const consumoRule = comandas.length ? consumoRuleFor(rules, firstOpened) : null;
  const consumoRuleOn = !!consumoRule?.enabled && consumoRule.everyCents > 0;
  const consumoOn = options.consumo !== false;
  const consumoCount = consumoRuleOn && consumoOn ? Math.floor(consumoBase / consumoRule!.everyCents) : 0;
  const eligible = entradas.filter((e) => !e.adj && !e.aniv && !e.inCombo && e.combo === null).sort((a, b) => b.priceCents - a.priceCents);
  const consumoMissing = consumoRuleOn && consumoOn && eligible.length > consumoCount ? consumoRule!.everyCents - (consumoBase % consumoRule!.everyCents) : null;
  eligible.slice(0, consumoCount).forEach((e) => {
    e.consumoCents =
      consumoRule!.mode === "valor" ? Math.min(consumoRule!.amount, e.priceCents) : Math.min(e.priceCents, Math.round((e.priceCents * consumoRule!.amount) / 10000));
  });

  // Linhas das entradas
  for (const e of entradas) {
    if (e.combo !== null) continue;
    const discount = e.aniv || e.inCombo ? e.priceCents : e.adj ? discountFor(e.adj, e.priceCents) : e.consumoCents;
    const net = e.priceCents - discount;
    const sbase = rules.service.onEntrada ? net : 0;
    rows.push({
      key: `entrada:${e.comanda.id}`,
      type: "entrada",
      label: entradaLabel(e.comanda),
      detail: e.inCombo ? inComboText(e.inCombo) : "",
      qty: 1,
      grossCents: e.priceCents,
      discountCents: discount,
      netCents: net,
      adjustment: e.adj,
      auto: e.aniv ? "aniversariante" : e.inCombo ? "combo" : !e.adj && e.consumoCents > 0 ? "consumo" : null,
      lineId: null,
      comandaId: e.comanda.id,
      parts: [{ comandaId: e.comanda.id, label: entradaLabel(e.comanda), cents: net, serviceBaseCents: sbase }],
      serviceBaseCents: sbase,
    });
  }

  // 5b. Itens divididos com outra conta do grupo
  applyShared(rows, options.shared ?? [], comandas);

  // 6. Desconto na conta toda
  const subtotal = rows.reduce((s, r) => s + r.netCents, 0);
  let left = subtotal;
  const contaAdjustments = contaAdjs.map((a) => {
    const cents = a.mode === "percentual" ? Math.min(left, Math.round((subtotal * Math.min(Math.max(0, a.amount), 10000)) / 10000)) : a.mode === "valor" ? Math.min(left, Math.max(0, a.amount)) : left;
    left -= cents;
    return { adjustment: a, cents };
  });
  const contaDiscount = subtotal - left;

  // 7. Serviço
  const rawBase = rows.reduce((s, r) => s + r.serviceBaseCents, 0);
  const serviceBase = subtotal > 0 ? Math.round((rawBase * (subtotal - contaDiscount)) / subtotal) : 0;
  const serviceCents = options.service ? Math.round((serviceBase * rules.service.bps) / 10000) : 0;
  const total = subtotal - contaDiscount + serviceCents;

  // Por comanda
  const allParts = rows.flatMap((r) => r.parts);
  const netBy = comandas.map((c) => allParts.filter((p) => p.comandaId === c.id).reduce((s, p) => s + p.cents, 0));
  const sbaseBy = comandas.map((c) => allParts.filter((p) => p.comandaId === c.id).reduce((s, p) => s + p.serviceBaseCents, 0));
  const discBy = shareOut(contaDiscount, netBy);
  const servBy = shareOut(serviceCents, sbaseBy);
  const byComanda = comandas.map((c, i) => ({
    comandaId: c.id,
    number: c.number,
    netCents: netBy[i],
    contaDiscountCents: discBy[i],
    serviceCents: servBy[i],
    totalCents: netBy[i] - discBy[i] + servBy[i],
  }));

  const savings = rows.filter((r) => r.adjustment?.mode !== "cancelar").reduce((s, r) => s + r.discountCents, 0) + contaDiscount;

  return {
    rows,
    subtotalCents: subtotal,
    contaAdjustments,
    contaDiscountCents: contaDiscount,
    serviceBps: rules.service.bps,
    serviceBaseCents: serviceBase,
    serviceCents,
    totalCents: total,
    savingsCents: savings,
    consumo: {
      baseCents: consumoBase,
      count: consumoCount,
      applied: entradas.filter((e) => e.consumoCents > 0 && !e.adj && e.combo === null).length,
      ruleOn: consumoRuleOn,
      on: consumoOn,
      everyCents: consumoRuleOn ? consumoRule!.everyCents : 0,
      missingCents: consumoMissing,
    },
    byComanda,
    warnings,
  };
}

/**
 * Divisão com outra conta do grupo: a linha dividida fica só com a parte desta
 * conta, e a parte que veio de outra entra como uma linha. Combos, consumo e
 * ajustes já foram calculados: dividir não muda nenhum deles.
 */
function applyShared(rows: BillRow[], shared: SharedLine[], comandas: BillComanda[]) {
  for (const x of shared) {
    if (x.dir === "in") {
      if (!comandas.some((c) => c.id === x.comandaId)) continue;
      rows.push({
        key: inKey(x),
        type: "item",
        label: x.label,
        detail: "",
        qty: 1,
        grossCents: x.cents,
        discountCents: 0,
        netCents: x.cents,
        adjustment: null,
        auto: null,
        lineId: null,
        comandaId: x.comandaId,
        parts: [{ comandaId: x.comandaId, label: x.label, cents: x.cents, serviceBaseCents: x.serviceBaseCents }],
        serviceBaseCents: x.serviceBaseCents,
        ...(x.code !== undefined ? { code: x.code } : {}),
        share: { id: x.id, dir: "in", of: x.of, wholeCents: x.wholeCents, note: inNote(x), ownW: 1, to: [] },
      });
      continue;
    }
    // O item ganhou (ou perdeu) um desconto: a chave muda, a linha lançada não
    const row = rows.find((r) => r.key === x.key && !r.share) ?? (x.lineId ? rows.find((r) => r.lineId === x.lineId && !r.share) : undefined);
    if (!row) continue;
    const net = allocateShared(row.netCents, x.ownW, x.to, x.to.map((t) => t.cents));
    const base = allocateShared(row.serviceBaseCents, x.ownW, x.to, x.to.map((t) => t.serviceBaseCents));
    const wholeCents = row.netCents;
    const cents = shareOut(net.own, row.parts.map((p) => p.cents));
    const bases = shareOut(base.own, row.parts.map((p) => p.serviceBaseCents));
    row.parts = row.parts.map((p, i) => ({ ...p, cents: cents[i], serviceBaseCents: bases[i] }));
    row.grossCents -= wholeCents - net.own;
    row.netCents = net.own;
    row.serviceBaseCents = base.own;
    row.share = { id: x.id, dir: "out", of: row.type, wholeCents, note: outNote(x, wholeCents), ownW: x.ownW, to: x.to.map((t, i) => ({ ...t, cents: net.to[i], serviceBaseCents: base.to[i] })) };
  }
}

/** Valor da linha antes de dividir com a outra conta (é sobre ele que se dá desconto). */
export const wholeGross = (row: BillRow) => row.grossCents + (row.share?.dir === "out" ? row.share.wholeCents - row.netCents : 0);

/** As partes que esta conta manda para as outras do grupo (as que já fecharam ficam como estão). */
export function sharedOutOf(bill: BillResult, shared: SharedLine[] | undefined): SharedIn[] {
  return bill.rows.flatMap((r) => {
    const x = r.share?.dir === "out" ? shared?.find((s) => s.dir === "out" && s.id === r.share!.id) : undefined;
    if (!x || x.dir !== "out" || !r.share) return [];
    const { wholeCents, of } = r.share;
    return r.share.to
      .filter((t) => !t.fixed && t.cents > 0)
      .map((t): SharedIn => ({ id: x.id, dir: "in", comandaId: t.comandaId, label: of === "entrada" ? r.label.replace(/ \(\d+\)$/, "") : r.label, of, qty: r.qty, ...(r.code !== undefined ? { code: r.code } : {}), cents: t.cents, serviceBaseCents: t.serviceBaseCents, fromId: x.comandaId, fromNumber: x.number, wholeCents }));
  });
}

// ── Divisão ──

/** Dividir igual: o centavo que sobra vai para os primeiros. */
export function splitEqual(total: number, people: number): number[] {
  const n = Math.max(1, Math.floor(people));
  const base = Math.floor(Math.max(0, total) / n);
  const extra = Math.max(0, total) - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < extra ? 1 : 0));
}

/**
 * Dividir por item: `owners[row.key]` = quem divide aquela linha (índices das
 * pessoas); linha sem dono é de todos. Serviço pela base de cada um, desconto
 * da conta pelo consumo de cada um. A soma dá o total da conta.
 */
/** O que a divisão por item usa da conta (a conta inteira ou a foto da conta impressa). */
export type SplitSourceLike = { rows: { key: string; netCents: number; serviceBaseCents: number }[]; serviceCents: number; contaDiscountCents: number };

export function splitByOwners(bill: SplitSourceLike, owners: Record<string, number[]>, people: number): number[] {
  const n = Math.max(1, Math.floor(people));
  const net = Array<number>(n).fill(0);
  const sbase = Array<number>(n).fill(0);
  const everyone = Array.from({ length: n }, (_, i) => i);
  for (const row of bill.rows) {
    const who = (owners[row.key] ?? []).filter((i) => i >= 0 && i < n);
    const list = who.length ? [...new Set(who)].sort((a, b) => a - b) : everyone;
    const ones = list.map(() => 1);
    splitByShares(row.netCents, ones).forEach((c, j) => (net[list[j]] += c));
    splitByShares(row.serviceBaseCents, ones).forEach((c, j) => (sbase[list[j]] += c));
  }
  const disc = shareOut(bill.contaDiscountCents, net);
  const serv = shareOut(bill.serviceCents, sbase);
  return net.map((x, i) => x - disc[i] + serv[i]);
}
