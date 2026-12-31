/**
 * Fechar conta: o que fez o total mudar (para mostrar por alguns segundos ao
 * lado do Total). Só quando o total muda de verdade. Motivos curtos, na ordem:
 * comanda que entrou/saiu (aí basta isso), combos, descontos e cortesias,
 * itens que chegaram ou saíram, desconto na conta, serviço. Itens que entraram
 * num combo (ou voltaram dele) não viram motivo à parte: o combo já explica.
 */
import type { BillResult, BillRow } from "./bill";

export type BillChange = { deltaCents: number; reasons: string[]; rowKeys: string[] };

const em = (r: BillRow) => (r.type === "entrada" ? "na entrada" : `em ${r.label}`);
const de = (r: BillRow) => (r.type === "entrada" ? "da entrada" : `de ${r.label}`);

function adjustReason(r: BillRow): string {
  const mode = r.adjustment?.mode;
  if (mode === "cortesia") return `cortesia ${em(r)}`;
  if (mode === "cancelar") return r.type === "entrada" ? "entrada cancelada" : `${r.label} cancelado`;
  return `desconto ${em(r)}`;
}

/** O desconto que a regra passou a dar (ou deixou de dar) na entrada. */
function autoReason(from: BillRow["auto"], to: BillRow["auto"]): string {
  if (to === "consumo") return "desconto por consumo";
  if (to === "aniversariante") return "aniversariante";
  if (to === "combo") return "entrada incluída no combo";
  return from === "aniversariante" ? "aniversariante tirado" : from === "combo" ? "entrada fora do combo" : "desconto por consumo tirado";
}

export function billChange(prev: BillResult, next: BillResult): BillChange | null {
  const deltaCents = next.totalCents - prev.totalCents;
  if (!deltaCents) return null;

  // Comanda que entrou ou saiu da conta: isso já explica tudo
  const prevIds = new Set(prev.byComanda.map((c) => c.comandaId));
  const nextIds = new Set(next.byComanda.map((c) => c.comandaId));
  const entered = next.byComanda.filter((c) => !prevIds.has(c.comandaId)).map((c) => `comanda ${c.number} entrou`);
  const left = prev.byComanda.filter((c) => !nextIds.has(c.comandaId)).map((c) => `comanda ${c.number} saiu`);
  if (entered.length || left.length) return { deltaCents, reasons: [...entered, ...left], rowKeys: [] };

  const before = new Map(prev.rows.map((r) => [r.key, r]));
  const after = new Map(next.rows.map((r) => [r.key, r]));
  const reasons: string[] = [];
  const rowKeys: string[] = [];

  const comboAdded = next.rows.filter((r) => r.type === "combo" && !before.has(r.key));
  const comboGone = prev.rows.filter((r) => r.type === "combo" && !after.has(r.key));
  for (const r of comboAdded) {
    reasons.push(`combo ${r.label}`);
    rowKeys.push(r.key);
  }
  for (const r of comboGone) reasons.push(`combo ${r.label} desfeito`);
  const combosMoved = comboAdded.length + comboGone.length > 0;

  // Descontos, cortesias e o desconto por consumo (linha nova com ajuste = a linha que se dividiu)
  const adjustedLines = new Set<string>();
  const items: string[] = [];
  // Ajuste que sumiu (a linha volta a ser uma só, com outra chave)
  const nextAdj = new Set(next.rows.flatMap((r) => (r.adjustment ? [r.adjustment.id] : [])));
  for (const p of prev.rows) {
    if (p.type === "combo" || !p.adjustment || nextAdj.has(p.adjustment.id)) continue;
    reasons.push(`${p.adjustment.mode === "cortesia" ? "cortesia tirada" : p.adjustment.mode === "cancelar" ? "cancelamento desfeito" : "desconto tirado"} ${de(p)}`);
    if (p.lineId) adjustedLines.add(p.lineId);
    const back = next.rows.find((r) => r.lineId === p.lineId && r.type === p.type && (p.type !== "entrada" || r.comandaId === p.comandaId));
    if (back) rowKeys.push(back.key);
  }
  for (const r of next.rows) {
    if (r.type === "combo") continue;
    const p = before.get(r.key);
    const newAdjustment = r.adjustment && r.adjustment.id !== p?.adjustment?.id;
    if (newAdjustment && r.adjustment) {
      reasons.push(adjustReason(r));
      rowKeys.push(r.key);
      if (r.lineId) adjustedLines.add(r.lineId);
      continue;
    }
    if (!p) {
      if (!combosMoved && r.type === "item" && !(r.lineId && adjustedLines.has(r.lineId))) {
        items.push(r.share?.dir === "in" ? `${r.label}: ${r.share.note.split(" · ")[0]}` : `+${r.qty}x ${r.label}`);
        rowKeys.push(r.key);
      }
      continue;
    }
    if (p.netCents === r.netCents) continue;
    if ((p.share || r.share) && p.share?.note !== r.share?.note) {
      reasons.push(r.share ? `${r.label} ${r.share.note.split(" · ")[0]}` : `${r.label} voltou inteiro`);
      rowKeys.push(r.key);
      continue;
    }
    if (p.auto !== r.auto) {
      reasons.push(autoReason(p.auto, r.auto));
      rowKeys.push(r.key);
    } else if (!combosMoved && r.qty !== p.qty && !(r.lineId && adjustedLines.has(r.lineId))) {
      items.push(`${r.label}: ${p.qty} → ${r.qty}`);
      rowKeys.push(r.key);
    }
  }
  if (!combosMoved)
    for (const p of prev.rows)
      if (p.type === "item" && !after.has(p.key) && !(p.lineId && adjustedLines.has(p.lineId))) items.push(`−${p.qty}x ${p.label}`);
  // Linha que só mudou de quantidade porque parte dela ganhou ajuste: já explicada
  reasons.push(...items.filter((t) => !adjustedLines.size || !/: \d+ → \d+$/.test(t)));

  const prevConta = prev.contaAdjustments.map((a) => a.adjustment.id).join();
  const nextConta = next.contaAdjustments.map((a) => a.adjustment.id).join();
  if (prevConta !== nextConta) reasons.push(next.contaAdjustments.length >= prev.contaAdjustments.length ? "desconto na conta" : "desconto na conta tirado");

  if (!reasons.length) {
    if (prev.serviceCents > 0 && next.serviceCents === 0) reasons.push("serviço retirado");
    else if (prev.serviceCents === 0 && next.serviceCents > 0) reasons.push("serviço de volta");
  }
  return { deltaCents, reasons: [...new Set(reasons)], rowKeys };
}
