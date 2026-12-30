/**
 * O resumo de cada regra (Pedidos → Regras): a linha fechada diz o que vale
 * agora, sem precisar abrir. Ex.: "qua R$ 20 · outros dias R$ 25".
 */
import { WEEKDAY_SHORT } from "@/caixa/dates";
import { soundLabel, type ClosingRules } from "./closingRules";
import { idleLabel } from "./idle";

export type RuleKey = "entrada" | "service" | "consumo" | "combos" | "discounts" | "payment" | "bill" | "quickNotes" | "vibrate" | "favorites" | "tablePaper" | "cancelNotice" | "idleAlert" | "preparo" | "liveSound" | "liveMap" | "customerName" | "handOut" | "staffCharge" | "printQueue";

/** "R$ 25" (inteiro) ou "R$ 20,50". */
const money = (c: number) => (c % 100 === 0 ? `R$ ${c / 100}` : `R$ ${(c / 100).toFixed(2).replace(".", ",")}`);
/** 1000 → "10%", 1250 → "12,5%". */
const pct = (bps: number) => `${String(bps / 100).replace(".", ",")}%`;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function entradaSummary(e: ClosingRules["entrada"]): string {
  if (!e.enabled) return "desligada";
  // O preço que mais aparece vira "outros dias"; os diferentes saem na frente
  const freq = new Map<number, number>();
  for (const v of e.byWeekday) freq.set(v, (freq.get(v) ?? 0) + 1);
  const common = [...freq.entries()].sort((a, b) => b[1] - a[1])[0][0];
  const diff = e.byWeekday.flatMap((v, i) => (v === common ? [] : [`${WEEKDAY_SHORT[i]} ${v ? money(v) : "sem entrada"}`]));
  return diff.length ? `${diff.join(" · ")} · outros dias ${money(common)}` : `${money(common)} todo dia`;
}

export function rulesSummary(r: ClosingRules): Record<RuleKey, string> {
  const c = r.consumo;
  const byCat = r.quickNotes.filter((n) => n.categories.length).length;
  return {
    entrada: entradaSummary(r.entrada),
    service: r.service.bps ? `${pct(r.service.bps)} · ${r.service.onEntrada ? "com" : "sem"} a entrada` : "sem taxa",
    consumo: !c.enabled ? "desligado" : c.byWeekday ? "por dia da semana" : `${c.mode === "percentual" ? pct(c.amount) : money(c.amount)} na entrada a cada ${money(c.everyCents)}`,
    combos: r.combos.length ? `${plural(r.combos.length, "combo antigo", "combos antigos")} daqui + os do cadastro` : "no cadastro de cada combo",
    discounts: r.discounts.length ? plural(r.discounts.length, "modelo", "modelos") : "nenhum modelo",
    payment: r.payByKind ? "só o tipo (Dinheiro, Crédito, Débito, Pix)" : "cada forma do Caixa",
    bill: `${r.billSector || "primeira impressora"}${r.printOnClose ? " · de novo ao fechar" : ""}`,
    quickNotes: !r.quickNotes.length ? "nenhuma" : byCat ? `${r.quickNotes.length} observações · ${byCat} por categoria` : `${r.quickNotes.length} para todos os itens`,
    vibrate: r.vibrate ? "ligada" : "desligada",
    favorites: r.favorites ? "ligados" : "desligados",
    tablePaper: r.tablePaper === "mesa" ? "um papel por setor para a mesa" : "um papel por comanda",
    cancelNotice: r.cancelNotice ? "ligado" : "desligado",
    idleAlert: r.idleAlert.enabled ? `depois de ${idleLabel(r.idleAlert.minutes)} sem pedido` : "desligado",
    preparo: r.preparo.enabled
      ? [`amarelo em ${idleLabel(r.preparo.warnMinutes)}`, `vermelho em ${idleLabel(r.preparo.lateMinutes)}`, r.preparo.totals ? "totais" : "", r.preparo.sound !== "nenhum" ? `som: ${soundLabel(r.preparo.sound)}` : ""].filter(Boolean).join(" · ")
      : "desligada",
    liveSound: r.liveSound === "nenhum" ? "sem som" : soundLabel(r.liveSound),
    liveMap: r.liveMap ? "ligado" : "desligado",
    customerName: r.customerName ? "ligado" : "desligado",
    handOut: r.handOut ? "ligada" : "desligada",
    staffCharge: r.staffCharge ? "ligado" : "desligado",
    printQueue: r.printQueueHours === null ? "sem limite" : `sai sozinho por até ${r.printQueueHours} h`,
  };
}
