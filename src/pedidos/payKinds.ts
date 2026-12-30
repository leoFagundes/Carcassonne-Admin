/**
 * Pagamento só pelo tipo (regra "payByKind" de Pedidos → Regras): o fechamento
 * mostra Dinheiro, Crédito, Débito e Pix em vez de cada forma do Caixa, e o
 * pagamento grava `methodId: "tipo:<tipo>"`. Quanto de cada tipo foi para cada
 * forma é separado no Caixa → Fechar dia (cashPrefill.ts).
 */
import { CASH_KINDS, type CashKind, type CashMethod } from "@/caixa/types";

export const KIND_METHOD_PREFIX = "tipo:";
const ORDER: CashKind[] = ["dinheiro", "credito", "debito", "pix", "outro"];

/** A forma "só o tipo" (ex.: "tipo:credito", Crédito): o Caixa separa por forma depois. */
export function kindMethod(k: CashKind, order = 0): CashMethod {
  return { id: `${KIND_METHOD_PREFIX}${k}`, name: CASH_KINDS.find((x) => x.id === k)?.label ?? k, kind: k, feeBps: 0, active: true, order };
}

/**
 * Um item por tipo que tem pelo menos uma forma ativa no Caixa, na ordem das
 * formas do Caixa (Configurações → Formas de pagamento): o tipo da primeira
 * forma vem primeiro. Empate: Dinheiro, Crédito, Débito, Pix, Outros.
 */
export function kindMethods(methods: CashMethod[]): CashMethod[] {
  const first = (k: CashKind) => Math.min(...methods.filter((m) => m.active && m.kind === k).map((m) => m.order));
  return ORDER.filter((k) => methods.some((m) => m.active && m.kind === k))
    .sort((a, b) => first(a) - first(b) || ORDER.indexOf(a) - ORDER.indexOf(b))
    .map((k, i) => kindMethod(k, i));
}

/** O tipo, se o id for de pagamento só pelo tipo. */
export function kindOfMethodId(id: string): CashKind | null {
  if (!id.startsWith(KIND_METHOD_PREFIX)) return null;
  const k = id.slice(KIND_METHOD_PREFIX.length) as CashKind;
  return ORDER.includes(k) ? k : null;
}
