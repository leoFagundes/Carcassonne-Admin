import { formatBRL } from "@/rental/money";
import { amountToInput, parseAmountExpr } from "./amounts";

/**
 * Lançamento rápido do Fechar o dia, feito só com o teclado numérico:
 * código + Enter escolhe a forma, valor + Enter soma nela e volta para o
 * código. O jeito antigo (código e valor juntos: "3 1012,51") continua valendo.
 */

export type QuickRow = { id: string; name: string; code?: number };
/** Valor digitado: `sign` -1 quando começa com "-" (tirar um lançamento errado). */
export type QuickValue = { sign: 1 | -1; cents: number };

export type QuickCode<R extends QuickRow> =
  | { kind: "empty" }
  | { kind: "method"; row: R }
  | { kind: "direct"; row: R; value: QuickValue }
  | { kind: "error"; text: string };

/** "-50" → tirar 50; "100+52,30" → somar 152,30. Vazio, zero ou inválido → null. */
export function readQuickValue(text: string): QuickValue | null {
  const t = text.replace(/\s/g, "");
  const sign = t.startsWith("-") ? -1 : 1;
  const body = t.replace(/^[-+]/, "");
  if (!body || /^[-+]/.test(body)) return null;
  const cents = parseAmountExpr(body);
  return cents ? { sign, cents } : null;
}

export function readQuickCode<R extends QuickRow>(text: string, rows: R[]): QuickCode<R> {
  const t = text.trim();
  if (!t) return { kind: "empty" };
  const find = (code: string) => rows.find((r) => r.code === Number(code));
  const direct = t.match(/^(\d+)\s*[=:*\s]\s*(.+)$/);
  if (direct) {
    const row = find(direct[1]);
    if (!row) return { kind: "error", text: `Nenhuma forma com o código ${direct[1]}.` };
    const value = readQuickValue(direct[2]);
    return value ? { kind: "direct", row, value } : { kind: "error", text: `Valor inválido: ${direct[2]}` };
  }
  if (!/^\d+$/.test(t)) return { kind: "error", text: "Digite o código da forma (só números) e Enter." };
  const row = find(t);
  return row ? { kind: "method", row } : { kind: "error", text: `Nenhuma forma com o código ${t}.` };
}

/** O campo da forma depois do lançamento: soma ("100+50,00") ou, ao tirar, o total que sobrou. */
export function addToField(current: string, value: QuickValue): { ok: true; text: string; total: number } | { ok: false; text: string } {
  const now = parseAmountExpr(current);
  if (now === null) return { ok: false, text: "O valor desta forma está inválido. Corrija o campo dela primeiro." };
  if (value.sign === 1) {
    const add = amountToInput(value.cents);
    return { ok: true, text: current.trim() ? `${current.trim()}+${add}` : add, total: now + value.cents };
  }
  if (value.cents > now) return { ok: false, text: `Não dá para tirar ${formatBRL(value.cents)}: a forma tem só ${formatBRL(now)}.` };
  const total = now - value.cents;
  return { ok: true, text: amountToInput(total), total };
}
