/**
 * Combo montado na mão no fechamento: o garçom lançou os itens separados (esqueceu
 * o código do combo) e quem fecha escolhe o combo e quais itens da conta entram.
 * Os combos vêm do cadastro (os marcados "juntar sozinho" também entram no
 * cálculo automático) e, por compatibilidade, dos combos antigos de Regras de
 * fechamento. Sem banco e sem tela.
 */
import type { Adjustment, BillComanda } from "./bill";
import type { ComboSale, MenuSale } from "./catalog";
import { entradaPriceFor, sanitizeCombo, type AutoCombo, type AutoComboSlot, type ClosingRules } from "./closingRules";

/** Uma parte preenchida: item (linha da conta) ou entrada (da comanda). */
export type ManualPick = { slotId: string; lineId: string | null; comandaId: string | null };
/** `combo`: a definição usada, guardada junto (a conta fechada não depende do cardápio de depois). */
export type ManualCombo = { id: string; combo: AutoCombo; picks: ManualPick[] };

export const MAX_MANUAL_COMBOS = 20;

export type ComboCatalog = {
  items: { id: string; sale: MenuSale | null }[];
  combos: { id: string; name: string; sale: ComboSale | null }[];
};

const norm = (s: string) => s.trim().toLowerCase();

/**
 * Combos do fechamento: os do cadastro (parte sem itens = a entrada, ex.:
 * Passaporte; parte com qtd 2 vira duas partes) e depois os ativos de Regras de
 * fechamento que não têm o mesmo nome de um do cadastro. `active` = junta sozinho.
 *
 * Os itens já foram servidos: não importa se hoje estão fora dos pedidos, sem
 * código ou sem setor. Cada parte leva a referência dos itens (vale mesmo com o
 * cardápio renumerado) e os códigos de hoje (para contas antigas, sem referência).
 * Combo tirado dos pedidos à mão não entra; tirado pela faixa de códigos, entra.
 */
export function closingCombos(catalog: ComboCatalog, rules: ClosingRules | null): AutoCombo[] {
  const codeOf = new Map<string, number | null>();
  for (const it of catalog.items) for (const o of it.sale?.options ?? []) codeOf.set(`${it.id}:${o.id}`, o.code);

  const out: AutoCombo[] = [];
  for (const c of catalog.combos) {
    const sale = c.sale;
    if (!sale || sale.priceCents === null || !sale.slots.length || !(sale.active || sale.offByRange)) continue;
    const parts = sale.slots.map((s) => ({ s, refs: s.choices.map((ch) => `${ch.itemId}:${ch.optionId}`).filter((r) => codeOf.has(r)) }));
    // Parte que tinha itens e nenhum existe mais: o combo não fecha
    if (parts.some((p) => p.s.choices.length > 0 && !p.refs.length)) continue;
    const slots: AutoComboSlot[] = parts.flatMap(({ s, refs }) => {
      const codes = [...new Set(refs.flatMap((r) => codeOf.get(r) ?? []))];
      return Array.from({ length: Math.max(1, s.qty) }, (_, k) => ({
        id: s.qty > 1 ? `${s.id}#${k}` : s.id,
        label: s.label || "Parte",
        codes,
        ...(refs.length ? { refs } : {}),
        entrada: refs.length === 0,
      }));
    });
    out.push({ id: `menu:${c.id}`, name: c.name, priceCents: sale.priceCents, active: sale.auto === true, slots });
  }
  const names = new Set(out.map((c) => norm(c.name)));
  for (const c of rules?.combos ?? []) if (c.active && !names.has(norm(c.name))) out.push(c);
  return out;
}

export type ChoiceLine = { lineId: string; comandaId: string; number: number; name: string; code: number; ref?: string; unitCents: number; free: number };
export type ChoiceEntrada = { comandaId: string; number: number; priceCents: number };

/**
 * O que ainda dá para pôr num combo montado na mão: unidades de cada linha sem
 * ajuste e fora dos combos já montados na mão; entradas sem ajuste e livres.
 */
export function manualComboChoices(
  comandas: BillComanda[],
  rules: ClosingRules,
  adjustments: Adjustment[],
  manualCombos: ManualCombo[],
): { lines: ChoiceLine[]; entradas: ChoiceEntrada[] } {
  const picks = manualCombos.flatMap((m) => m.picks);
  const lines: ChoiceLine[] = comandas.flatMap((c) =>
    c.lines
      .filter((l) => l.kind === "item")
      .map((l) => {
        const used = picks.filter((p) => p.lineId === l.id).length;
        const adjusted = adjustments.reduce((s, a) => s + (a.target.kind === "linha" && a.target.lineId === l.id ? Math.max(1, a.target.qty) : 0), 0);
        return { lineId: l.id, comandaId: c.id, number: c.number, name: l.name, code: l.code, ...(l.ref ? { ref: l.ref } : {}), unitCents: l.unitCents, free: Math.max(0, l.qty - used - adjusted) };
      }),
  );
  const entradas: ChoiceEntrada[] = comandas
    .filter(
      (c) =>
        entradaPriceFor(rules, c.openedAt) > 0 &&
        !adjustments.some((a) => a.target.kind === "entrada" && a.target.comandaId === c.id) &&
        !picks.some((p) => p.comandaId === c.id),
    )
    .map((c) => ({ comandaId: c.id, number: c.number, priceCents: entradaPriceFor(rules, c.openedAt) }));
  return { lines, entradas };
}

const obj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Lido do banco (conta gravada): o que não fecha a conta direito fica de fora. */
export function sanitizeManualCombos(raw: unknown): ManualCombo[] {
  const out: ManualCombo[] = [];
  for (const item of Array.isArray(raw) ? raw.slice(0, MAX_MANUAL_COMBOS) : []) {
    const r = obj(item);
    const id = str(r?.id, 24);
    const combo = r ? sanitizeCombo(r.combo) : null;
    if (!r || !id || !combo) continue;
    const picks = (Array.isArray(r.picks) ? r.picks : []).slice(0, 12).flatMap((p): ManualPick[] => {
      const x = obj(p);
      const slotId = str(x?.slotId, 24);
      if (!x || !slotId) return [];
      return [{ slotId, lineId: str(x.lineId, 80) || null, comandaId: str(x.comandaId, 64) || null }];
    });
    if (picks.length) out.push({ id, combo, picks });
  }
  return out;
}
