/**
 * O que prende uma conta no Ao vivo (a regra é stuckIds, em pendingConta), dito
 * de um jeito que dá para resolver: qual item, com quem, quais comandas ficam
 * presas e o que fazer. Outras comandas sempre podem entrar.
 * Sem banco e sem tela.
 */
import { stuckIds, type PendingConta } from "./pendingConta";
import type { SharedIn, SharedOut } from "./sharedLines";

export type ContaLock = {
  kind: "pago" | "dividido";
  /** No cartão da conta. */
  short: string;
  /** O motivo por inteiro. */
  why: string;
  /** O que fazer para mover. */
  how: string;
};

const names = (list: number[]) => (list.length <= 1 ? String(list[0] ?? "") : `${list.slice(0, -1).join(", ")} e ${list[list.length - 1]}`);
const MAX_ITEMS = 2;

export function contaLock(p: PendingConta | null | undefined, pendings: PendingConta[]): ContaLock | null {
  if (!p) return null;
  const stuck = stuckIds(p);
  if (!stuck.length) return null;
  if (p.payments.length) {
    return { kind: "pago", short: "Já tem pagamento", why: p.payments.length === 1 ? "A conta já tem um pagamento lançado." : `A conta já tem ${p.payments.length} pagamentos lançados.`, how: "Outras podem entrar. Para tirar uma, antes tirar o pagamento no fechamento." };
  }
  // As duas pontas da divisão: quem lançou (out) sabe com quem; quem recebeu (in) sabe o nome do item
  const all = pendings.flatMap((x) => x.options.shared ?? []);
  const own = p.options.shared ?? [];
  const ids = [...new Set(own.map((x) => x.id))];
  let closed = false;
  const items = ids.map((id) => {
    const same = [...own, ...all].filter((x) => x.id === id);
    const out = same.find((x): x is SharedOut => x.dir === "out");
    const part = same.find((x): x is SharedIn => x.dir === "in");
    if (!out || out.to.some((t) => t.fixed)) closed = true;
    const from = out?.number ?? part?.fromNumber;
    const what = `${part?.label ?? "um item"} da ${from}`;
    return out ? `${what} com a ${names(out.to.map((t) => t.number))}` : what;
  });
  const more = items.length - MAX_ITEMS;
  const who = names(stuck.map((id) => p.numbers[p.comandaIds.indexOf(id)] ?? 0));
  const part = stuck.length < p.comandaIds.length;
  const many = stuck.length > 1;
  const others = part ? `Só a ${who} ${many ? "ficam presas" : "fica presa"}.` : "Outras podem entrar.";
  return {
    kind: "dividido",
    short: part ? `Item dividido: ${who}` : "Item dividido",
    why: `Tem item dividido com outra conta: ${items.slice(0, MAX_ITEMS).join("; ")}${more > 0 ? `; e mais ${more}` : ""}.`,
    how: `${others} ${closed ? "Uma das contas já fechou: a divisão não muda mais." : "Para mover, desfazer a divisão no fechamento."}`,
  };
}
