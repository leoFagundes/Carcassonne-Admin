/**
 * O valor da comanda (ou da mesa) no Ao vivo: consumo + entrada, com ou sem
 * pedido. Fica de fora a entrada que não vai ser cobrada: a do aniversariante e a
 * que o Passaporte de um combo já cobre (está no preço do combo). Os descontos
 * (combos que juntam sozinhos, consumo) e o serviço são do fechamento (bill.ts).
 */
import { formatBRL } from "@/rental/money";
import { entradasInCombo, type Adjustment, type BillLine } from "./bill";
import { entradaPriceFor, type ClosingRules } from "./closingRules";
import type { Comanda } from "./orders";

type LiveComanda = Pick<Comanda, "id" | "totalCents" | "openedAt" | "aniversariante">;

export type LiveValue = {
  cents: number;
  consumoCents: number;
  entradaCents: number;
  /** O que compõe o valor. Vazio: não há entrada nesse dia, então o valor não precisa de nome. */
  kind: "" | "entrada" | "consumo" | "soma";
  /** Sem entrada a cobrar, por quê (aniversariante ou Passaporte do combo). */
  free: "" | "aniversariante" | "combo";
};

export function liveValue(list: LiveComanda[], rules: ClosingRules | null, now: number, covered: ReadonlySet<string> = new Set()): LiveValue {
  const consumoCents = list.reduce((s, c) => s + c.totalCents, 0);
  // Recém-aberta: a hora do servidor ainda não chegou (openedAt null), vale agora
  const priced = rules ? list.map((c) => ({ c, cents: entradaPriceFor(rules, c.openedAt ?? now) })).filter((x) => x.cents > 0) : [];
  const entradaCents = priced.reduce((s, { c, cents }) => s + (c.aniversariante || covered.has(c.id) ? 0 : cents), 0);
  const kind = !priced.length ? "" : entradaCents === 0 ? "consumo" : consumoCents === 0 ? "entrada" : "soma";
  const free = kind !== "consumo" ? "" : priced.every(({ c }) => c.aniversariante) ? "aniversariante" : "combo";
  return { cents: consumoCents + entradaCents, consumoCents, entradaCents, kind, free };
}

/** Embaixo do valor: "consumo R$ 63,00 + entrada R$ 20,00", "entrada", "entrada no combo"… */
export function liveValueParts(v: LiveValue): string {
  if (v.kind === "soma") return `consumo ${formatBRL(v.consumoCents)} + entrada ${formatBRL(v.entradaCents)}`;
  if (v.kind === "consumo") return v.free === "combo" ? "entrada no combo" : "sem entrada";
  return v.kind;
}

/** Numa frase: "R$ 20,00 de entrada", "R$ 83,00 com entrada" ou só "R$ 15,00". */
export const liveValueText = (v: LiveValue) => `${formatBRL(v.cents)}${v.kind === "entrada" ? " de entrada" : v.kind === "soma" ? " com entrada" : ""}`;

type ContaLike = { comandaIds: string[]; adjustments: Adjustment[] };

/**
 * Comandas com a entrada já paga por um combo com Passaporte. Vale a regra do
 * fechamento: cobre a da própria comanda e, sobrando, as da mesma conta.
 * `combos`: comanda → linhas lançadas que têm Passaporte.
 */
export function coveredEntradas(comandas: Comanda[], combos: Record<string, BillLine[]>, contas: ContaLike[], rules: ClosingRules | null, now: number): Set<string> {
  const out = new Set<string>();
  if (!rules) return out;
  const done = new Set<string>();
  for (const first of comandas) {
    if (done.has(first.id)) continue;
    const conta = contas.find((p) => p.comandaIds.includes(first.id));
    const together = conta ? comandas.filter((c) => conta.comandaIds.includes(c.id)) : [first];
    together.forEach((c) => done.add(c.id));
    if (!together.some((c) => combos[c.id]?.length)) continue;
    const bill = together.map((c) => ({ id: c.id, number: c.number, table: c.table, openedAt: c.openedAt ?? now, lines: combos[c.id] ?? [], aniversariante: c.aniversariante }));
    for (const id of entradasInCombo(bill, rules, conta?.adjustments ?? []).keys()) out.add(id);
  }
  return out;
}
