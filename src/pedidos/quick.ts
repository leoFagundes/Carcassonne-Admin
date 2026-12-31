/**
 * Atalhos de velocidade da tela do garçom, sem tela e sem banco:
 *   - quantidade na busca ("3*101", "2x chopp");
 *   - "Mais pedidos": o que mais sai neste computador (guardado no navegador);
 *   - "Pedir de novo": copia um envio da comanda com o cardápio de agora;
 *   - observações rápidas que ligam e desligam.
 */
import { refreshAddons } from "./addons";
import { newSaleId } from "./catalog";
import { halfPartners, withHalf } from "./halfPizza";
import { lineFromEntry, MAX_QTY, unavailableWord, type LaunchEntry, type OrderLine } from "./orders";

/** "3*101" / "2x chopp" → quantidade e o que buscar. Sem quantidade válida: 1 e o texto todo. */
export function parseQtyTerm(raw: string): { qty: number; term: string } {
  const text = raw.trim();
  const m = /^(\d{1,2})\s*[*xX]\s*(\S.*)$/.exec(text);
  const qty = m ? Number(m[1]) : 0;
  if (!m || qty < 1 || qty > MAX_QTY) return { qty: 1, term: text };
  return { qty, term: m[2].trim() };
}

// ── Observações rápidas ──

const noteParts = (s: string) => s.split(",").map((x) => x.trim().replace(/\s+/g, " ")).filter(Boolean);
const sameNote = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** A observação rápida já está no texto (cada uma entre vírgulas)? */
export function hasNote(notes: string, note: string): boolean {
  const parts = noteParts(notes);
  const wanted = noteParts(note);
  return wanted.length > 0 && wanted.every((w) => parts.some((p) => sameNote(p, w)));
}

/** Liga ou desliga uma observação rápida, sem mexer no que foi digitado. Não cabe em `max`: fica como estava. */
export function toggleNote(notes: string, note: string, max: number): string {
  const parts = noteParts(notes);
  if (hasNote(notes, note)) return parts.filter((p) => !noteParts(note).some((w) => sameNote(p, w))).join(", ");
  const next = [...parts, note.trim()].join(", ");
  return next.length <= max ? next : notes;
}

// ── Mais pedidos ──

/** Código → quantas vezes foi enviado neste computador. */
export type Favorites = Record<string, number>;
const MAX_FAVORITES = 60;

export function sanitizeFavorites(raw: unknown): Favorites {
  const out: Favorites = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [code, n] of Object.entries(raw as Record<string, unknown>)) {
    if (/^\d{1,5}$/.test(code) && typeof n === "number" && Number.isInteger(n) && n > 0) out[code] = n;
  }
  return out;
}

/** Soma um envio (cada código uma vez por linha). Guarda só os mais pedidos. */
export function bumpFavorites(counts: Favorites, codes: number[]): Favorites {
  const next = { ...counts };
  for (const c of codes) if (c > 0) next[String(c)] = (next[String(c)] ?? 0) + 1;
  const kept = Object.entries(next)
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_FAVORITES);
  return Object.fromEntries(kept);
}

/** Os mais pedidos que ainda estão no cardápio (empate: menor código primeiro). */
export function favoriteEntries(counts: Favorites, index: Map<number, LaunchEntry>, max = 8): LaunchEntry[] {
  return Object.entries(counts)
    .sort((a, b) => b[1] - a[1] || Number(a[0]) - Number(b[0]))
    .flatMap(([code]) => index.get(Number(code)) ?? [])
    // Invisível no cardápio por último
    .sort((a, b) => Number(a.kind === "item" && !!a.offMenu) - Number(b.kind === "item" && !!b.offMenu))
    .slice(0, max);
}

// ── Pedir de novo ──

/**
 * Copia as linhas de um envio com o cardápio de agora (preço, extras e
 * acompanhamento que ainda existem). O que saiu do cardápio ou está em falta
 * fica de fora, com o nome em `skipped`.
 */
export function repeatOrder(old: OrderLine[], index: Map<number, LaunchEntry>, canAvulso = true): { lines: OrderLine[]; skipped: string[] } {
  const lines: OrderLine[] = [];
  const skipped: string[] = [];
  for (const l of old) {
    if (l.tag === "avulso" && !canAvulso) {
      skipped.push(`${l.name} (avulso: precisa de permissão)`);
      continue;
    }
    if (l.tag) {
      lines.push({ ...l, key: newSaleId() });
      continue;
    }
    const entry = index.get(l.code);
    if (!entry || entry.kind !== l.kind) {
      skipped.push(`${l.name} (saiu do cardápio)`);
      continue;
    }
    if (entry.soldOut) {
      skipped.push(`${l.name} (${unavailableWord(entry)})`);
      continue;
    }
    if (entry.kind === "item") {
      const side = l.side && entry.sides.includes(l.side) && !entry.sidesOut.includes(l.side) ? l.side : null;
      const addons = refreshAddons(l.addons, entry.addons);
      const note = addons.length && l.addonNote ? { addonNote: l.addonNote } : {};
      const line: OrderLine = { ...lineFromEntry(entry, {}, side), qty: l.qty, notes: l.notes, addons, ...note };
      if (!l.half) {
        lines.push(line);
        continue;
      }
      // Meio a meio: a outra metade precisa ainda valer
      const other = index.get(l.half.code);
      const partner = other?.kind === "item" && other.refId === l.half.refId && other.optionId === l.half.optionId ? other : null;
      if (!partner || partner.soldOut || !halfPartners(index, entry).some((p) => p.code === partner.code)) {
        skipped.push(`${l.name} (outra metade ${partner?.soldOut ? "em falta" : "saiu do cardápio"})`);
        continue;
      }
      lines.push(withHalf(line, entry, partner));
      continue;
    }
    const picks: Record<string, number> = {};
    let missing = false;
    for (const slot of entry.slots) {
      const part = l.parts.find((p) => p.slotId === slot.id);
      const i = slot.choices.findIndex((c) => c.itemId === part?.itemId && c.optionId === part?.optionId);
      if (i < 0 && slot.choices.length > 0) missing = true;
      picks[slot.id] = Math.max(0, i);
    }
    if (missing) {
      skipped.push(`${l.name} (escolha em falta)`);
      continue;
    }
    lines.push({ ...lineFromEntry(entry, picks), qty: l.qty, notes: l.notes });
  }
  return { lines, skipped };
}
