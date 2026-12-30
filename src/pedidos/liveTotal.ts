/**
 * O valor da comanda (ou da mesa) no Ao vivo. Enquanto não há consumo, o que ela
 * já deve é a entrada: aparece a entrada, em vez de R$ 0,00. Depois do primeiro
 * pedido, o consumo. Os dois não se somam aqui: combo com Passaporte e desconto
 * por consumo mexem na entrada, e quem faz essa conta é o fechamento (bill.ts).
 */
import { formatBRL } from "@/rental/money";
import { entradaPriceFor, type ClosingRules } from "./closingRules";
import type { Comanda } from "./orders";

type LiveComanda = Pick<Comanda, "totalCents" | "openedAt" | "aniversariante">;

/** `label` vazio: não há entrada nesse dia, então o valor não precisa de nome. */
export type LiveValue = { cents: number; label: "entrada" | "consumo" | "" };

export function liveValue(list: LiveComanda[], rules: ClosingRules | null, now: number): LiveValue {
  const consumo = list.reduce((s, c) => s + c.totalCents, 0);
  // Recém-aberta: a hora do servidor ainda não chegou (openedAt null), vale agora
  const prices = list.map((c) => (rules ? entradaPriceFor(rules, c.openedAt ?? now) : 0));
  const entrada = list.reduce((s, c, i) => s + (c.aniversariante ? 0 : prices[i]), 0);
  if (consumo === 0 && entrada > 0) return { cents: entrada, label: "entrada" };
  return { cents: consumo, label: prices.some((p) => p > 0) ? "consumo" : "" };
}

/** Numa frase: "R$ 20,00 de entrada" ou só "R$ 15,00". */
export const liveValueText = (v: LiveValue) => (v.label === "entrada" ? `${formatBRL(v.cents)} de entrada` : formatBRL(v.cents));
