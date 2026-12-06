import { parseBRL } from "@/rental/money";

/**
 * Valor digitado no fechamento → centavos. Aceita soma ("100+52,30"), vírgula
 * ou ponto decimal e milhar ("1.012,51"). Vazio = 0; inválido ou negativo = null.
 */
export function parseAmountExpr(text: string): number | null {
  const clean = text.replace(/R\$/gi, "").replace(/\s/g, "");
  if (!clean) return 0;
  let total = 0;
  for (const part of clean.split("+")) {
    if (!part) return null;
    const cents = parseBRL(part);
    if (cents === null) return null;
    total += cents;
  }
  return total;
}

/** Centavos → texto para o campo ("1012,51"); 0 vira vazio. */
export function amountToInput(cents: number): string {
  if (!cents) return "";
  return (cents / 100).toFixed(2).replace(".", ",");
}

/** Pontos-base → "2,5" (para o campo de taxa). */
export function bpsToPercentInput(bps: number): string {
  return String(bps / 100).replace(".", ",");
}

/** "2,5" → 250; null se inválido ou fora de 0–100%. */
export function parsePercent(text: string): number | null {
  const clean = text.replace("%", "").replace(/\s/g, "").replace(",", ".");
  if (!clean) return 0;
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const bps = Math.round(Number(clean) * 100);
  return bps >= 0 && bps <= 10000 ? bps : null;
}

/** 250 → "2,5%". */
export function formatPercent(bps: number): string {
  return `${(bps / 100).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
}
