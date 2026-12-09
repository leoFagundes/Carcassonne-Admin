/**
 * Planilha das contas (Estatísticas → Pedidos → Excel): uma linha por conta, uma
 * por item de cada conta (com código) e o período somado por código. Contas de
 * teste, reabertas e canceladas ficam de fora.
 */
import type { Conta } from "./contas";
import { contaLines, dayItems, listingContas } from "./dayListing";
import { daySummary } from "./daySummary";
import { formatCpf } from "@/rental/cpf";
import { formatDateBR } from "@/rental/dates";

export type Sheet = { name: string; rows: (string | number)[][] };

const reais = (cents: number) => Math.round(cents) / 100;
const time = (ms: number | null) => (ms === null ? "" : new Date(ms).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }));
const day = (c: Conta) => (c.workday ? formatDateBR(c.workday, true) : "");
const cpf = (c: Conta) => (c.cpf ? formatCpf(c.cpf) : "");

export function contasExportSheets(all: Conta[]): Sheet[] {
  const contas = listingContas(all);
  const methods = daySummary(contas).payments.map((p) => p.name);

  const contaRows = contas.map((c) => [
    day(c),
    time(c.closedAt),
    c.numbers.join(" + "),
    c.tables.join(", "),
    cpf(c),
    reais(c.subtotalCents),
    reais(c.contaDiscountCents),
    reais(c.serviceCents),
    reais(c.totalCents),
    ...methods.map((m) => reais(c.payments.filter((p) => p.methodName === m).reduce((s, p) => s + p.amountCents, 0))),
    c.closedByName,
  ]);

  const itemRows = contas.flatMap((c) =>
    contaLines(c).map((l) => [
      day(c),
      time(c.closedAt),
      c.numbers.join(" + "),
      cpf(c),
      l.code ?? "",
      l.label,
      l.qty,
      reais(l.grossCents),
      reais(l.discountCents),
      reais(l.netCents),
      [l.note, l.partCodes?.length ? `códigos ${l.partCodes.join(", ")}` : ""].filter(Boolean).join(" · "),
    ]),
  );

  return [
    {
      name: "Contas",
      rows: [["Dia", "Fechada às", "Comandas", "Mesa", "CPF", "Subtotal (R$)", "Desconto na conta (R$)", "Serviço (R$)", "Total (R$)", ...methods.map((m) => `${m} (R$)`), "Quem fechou"], ...contaRows],
    },
    { name: "Itens das contas", rows: [["Dia", "Fechada às", "Comandas", "CPF", "Código", "Item", "Qtd", "Valor cheio (R$)", "Desconto (R$)", "Valor (R$)", "Observação"], ...itemRows] },
    { name: "Itens por código", rows: [["Código", "Item", "Qtd", "Valor cheio (R$)", "Valor (R$)"], ...dayItems(contas).map((i) => [i.code ?? "", i.label, i.qty, reais(i.grossCents), reais(i.netCents)])] },
  ];
}
