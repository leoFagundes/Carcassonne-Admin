/**
 * Resumo do dia (aba Contas → botão "Resumo do dia"): as contas do dia linha a
 * linha, com o código de cada item, para lançar em outro sistema (a nota fiscal),
 * e os itens do dia somados por código.
 */
import type { Conta, ContaRow } from "./contas";

export type ListingLine = {
  /** Código do item; null = entrada, combo ou conta antiga sem código. */
  code: number | null;
  /** Combo: os códigos dos itens que entraram nele. */
  partCodes?: number[];
  qty: number;
  label: string;
  grossCents: number;
  discountCents: number;
  netCents: number;
  /** Detalhe, desconto/cortesia (com motivo) ou as partes do combo. */
  note: string;
};

export type DayItem = { code: number | null; label: string; qty: number; grossCents: number; netCents: number };

/** Contas que valem (sem teste, reaberta ou cancelada), da mais antiga para a mais nova. */
export function listingContas(contas: Conta[]): Conta[] {
  return contas.filter((c) => c.reopenedAt === null && !c.canceled && !c.teste).sort((a, b) => (a.closedAt ?? Infinity) - (b.closedAt ?? Infinity));
}

const pct = (bps: number) => `${String(bps / 100).replace(".", ",")}%`;

function adjustNote(r: ContaRow): string {
  if (r.auto === "consumo" && r.discountCents > 0) return "desconto por consumo";
  if (r.auto === "aniversariante" && r.discountCents > 0) return "aniversariante";
  if (!r.adjust || r.adjust === "cancelar") return "";
  const what = r.adjust === "cortesia" ? "cortesia" : r.adjust === "percentual" ? `desconto ${pct(r.adjustAmount)}` : "desconto";
  return r.reason ? `${what}: ${r.reason}` : what;
}

const codeOf = (r: ContaRow) => (r.type === "item" && r.code !== undefined ? r.code : null);

/** Linhas de uma conta: o mesmo item de envios diferentes numa linha só; cancelados não saem. */
export function contaLines(conta: Conta): ListingLine[] {
  const out: ListingLine[] = [];
  const plain = new Map<string, ListingLine>();
  for (const r of conta.rows) {
    if (r.adjust === "cancelar") continue;
    if (r.type === "combo") {
      out.push({ code: null, ...(r.partCodes ? { partCodes: r.partCodes } : {}), qty: r.qty, label: r.label, grossCents: r.grossCents, discountCents: r.discountCents, netCents: r.netCents, note: r.detail ? `combo: ${r.detail}` : "combo" });
      continue;
    }
    const line: ListingLine = {
      code: codeOf(r),
      qty: r.qty,
      label: r.label,
      grossCents: r.grossCents,
      discountCents: r.discountCents,
      netCents: r.netCents,
      note: [r.detail, adjustNote(r)].filter(Boolean).join(" · "),
    };
    if (r.type === "item" && !r.adjust && !r.auto) {
      const key = `${line.code ?? ""}|${r.label}|${r.detail}|${r.grossCents / r.qty}`;
      const cur = plain.get(key);
      if (cur) {
        cur.qty += r.qty;
        cur.grossCents += r.grossCents;
        cur.netCents += r.netCents;
        continue;
      }
      plain.set(key, line);
    }
    out.push(line);
  }
  return out;
}

/** O dia somado por código (e nome); entradas numa linha só. Ordem por código; sem código no fim. */
export function dayItems(contas: Conta[]): DayItem[] {
  const map = new Map<string, DayItem>();
  for (const c of contas)
    for (const r of c.rows) {
      if (r.adjust === "cancelar") continue;
      const code = codeOf(r);
      const label = r.type === "entrada" ? "Entrada" : r.label;
      const key = r.type === "entrada" ? "entrada" : r.type === "combo" ? `combo|${label}` : `${code ?? ""}|${label}`;
      const cur = map.get(key) ?? { code, label, qty: 0, grossCents: 0, netCents: 0 };
      map.set(key, { ...cur, qty: cur.qty + r.qty, grossCents: cur.grossCents + r.grossCents, netCents: cur.netCents + r.netCents });
    }
  return [...map.values()].sort((a, b) => {
    if (a.code !== null && b.code !== null && a.code !== b.code) return a.code - b.code;
    if ((a.code === null) !== (b.code === null)) return a.code === null ? 1 : -1;
    return a.label.localeCompare(b.label, "pt-BR");
  });
}
