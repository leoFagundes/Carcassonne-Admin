/**
 * Lançada no Catedral: a conta fechada aqui já virou nota lá? A marca fica na
 * conta (vale em qualquer computador) com o CPF que foi junto. Se depois o CPF
 * muda, ou a conta é reaberta, vira teste ou é cancelada, a nota de lá ficou
 * errada: "corrigir no Catedral" até o gerente resolver. Só cálculo.
 */
import type { Conta } from "./contas";
import { listingContas } from "./dayListing";
import { formatCpf } from "@/rental/cpf";

type Marked = Pick<Conta, "catedral" | "cpf" | "reopenedAt" | "teste" | "canceled">;

export type CatedralStatus =
  | { state: "falta" }
  | { state: "lancada" }
  /** `fix`: "remarcar" = lançar de novo com o CPF de agora; "cancelar" = a nota de lá foi cancelada (tira a marca). */
  | { state: "corrigir"; problem: string; fix: "remarcar" | "cancelar" };

const cpfText = (cpf: string) => (cpf ? formatCpf(cpf) : "sem CPF");

/** null: conta que não vira nota (teste, reaberta, cancelada) e nunca foi lançada. */
export function catedralStatus(c: Marked): CatedralStatus | null {
  const out = c.reopenedAt !== null || c.teste || !!c.canceled;
  if (!c.catedral) return out ? null : { state: "falta" };
  if (c.reopenedAt !== null) return { state: "corrigir", fix: "cancelar", problem: "Reaberta depois de lançada: cancele a nota no Catedral (quando fechar de novo, a conta nova entra para lançar)." };
  if (c.teste) return { state: "corrigir", fix: "cancelar", problem: "Marcada como teste depois de lançada: cancele a nota no Catedral." };
  if (c.canceled) return { state: "corrigir", fix: "cancelar", problem: "Cancelada depois de lançada: cancele a nota no Catedral." };
  if (c.catedral.cpf !== c.cpf) return { state: "corrigir", fix: "remarcar", problem: `CPF mudou depois de lançada (foi ${cpfText(c.catedral.cpf)}, agora ${cpfText(c.cpf)}): corrija a nota no Catedral.` };
  return { state: "lancada" };
}

export type CatedralSummary = {
  /** Contas que viram nota. */
  total: number;
  done: number;
  missing: Conta[];
  missingWithCpf: number;
  /** Lançadas que mudaram depois (inclui reabertas e de teste). */
  fix: Conta[];
};

export function catedralSummary(contas: Conta[]): CatedralSummary {
  const valid = listingContas(contas);
  const state = (c: Conta) => catedralStatus(c)?.state;
  const missing = valid.filter((c) => state(c) === "falta");
  const fix = contas.filter((c) => state(c) === "corrigir").sort((a, b) => (a.closedAt ?? Infinity) - (b.closedAt ?? Infinity));
  return { total: valid.length, done: valid.filter((c) => state(c) === "lancada").length, missing, missingWithCpf: missing.filter((c) => c.cpf).length, fix };
}
