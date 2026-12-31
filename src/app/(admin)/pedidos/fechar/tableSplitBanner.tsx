"use client";

/**
 * Fechamento: a divisão feita na mesa (Lançar → Dividir conta).
 * "Usar" preenche a divisão, os 10% e os pagamentos, somando aos que já foram
 * lançados aqui; quem fecha confere e fecha. Pagamento novo na mesa depois de
 * usar: o aviso volta. Comanda da divisão fora da conta: botão para juntar.
 */
import { useState } from "react";
import { LuReceiptText, LuX } from "react-icons/lu";
import { CASH_KINDS } from "@/caixa/types";
import type { Payment } from "@/pedidos/contas";
import { importedId } from "@/pedidos/tablePay";
import { alreadyImported, matchTableSplit, type TableSplit } from "@/pedidos/tableSplit";
import { formatBRL } from "@/rental/money";

const hour = (ms: number | null) => (ms === null ? "" : new Date(ms).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }));
const MODE_LABEL = { livre: "Conta inteira, sem dividir.", itens: "Dividida por item.", comanda: "Dividida por comanda." } as const;
const kindLabel = (k: string) => CASH_KINDS.find((x) => x.id === k)?.label ?? k;
const list = (n: number[]) => (n.length === 1 ? `a ${n[0]}` : `as ${n.slice(0, -1).join(", ")} e ${n[n.length - 1]}`);

export default function TableSplitBanner({
  splits,
  comandas,
  preview,
  serviceOn,
  ready,
  payments,
  onUse,
  onJoin,
  joining,
}: {
  /** Divisões que citam alguma comanda desta conta (a mais nova primeiro). */
  splits: TableSplit[];
  comandas: { id: string; number: number }[];
  /** Como a conta ficaria usando esta divisão (null = ainda carregando). */
  preview: (split: TableSplit) => { totalCents: number; paidCents: number } | null;
  serviceOn: boolean;
  /** Conta e formas de pagamento carregadas. */
  ready: boolean;
  /** O que já está lançado na conta. */
  payments: Payment[];
  onUse: (split: TableSplit) => void;
  onJoin: (number: number) => void;
  joining: boolean;
}) {
  const [hidden, setHidden] = useState<string[]>([]);
  const [used, setUsed] = useState<string[]>([]);
  const keyOf = (s: TableSplit) => `${s.id}@${s.sentAt}`;
  const wasUsed = (s: TableSplit) => used.includes(keyOf(s)) || alreadyImported(s, payments);
  const live = splits.filter((s) => !hidden.includes(keyOf(s)) && matchTableSplit(s, comandas).related);
  // A que ainda não foi usada vem primeiro
  const split = live.find((s) => !wasUsed(s)) ?? live[0] ?? null;
  if (!split) return null;
  const key = keyOf(split);

  const match = matchTableSplit(split, comandas);
  const isUsed = wasUsed(split);
  const here = new Set(payments.map((p) => p.id));
  // Já foi usada e chegou pagamento novo da mesa
  const news = split.payments.filter((p) => !here.has(importedId(p.id)));
  const isUpdate = !isUsed && news.length < split.payments.length;
  const after = isUsed ? null : preview(split);
  const paid = split.payments.reduce((t, p) => t + p.amountCents, 0);
  const emptyMissing = match.missing.filter((n) => split.emptyNumbers.includes(n));
  const use = () => {
    onUse(split);
    setUsed((l) => [...l, key]);
  };

  return (
    <section aria-label="Divisão da mesa" className="flex flex-col gap-2 rounded-2xl border border-sky-300/35 bg-sky-300/[0.06] px-3.5 py-3">
      <div className="flex items-start gap-2">
        <LuReceiptText size={16} className="mt-0.5 shrink-0 text-sky-200" />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="text-sm font-semibold text-sky-100">
            Divisão da mesa{split.byName ? ` (${split.byName}, ${hour(split.sentAt)})` : ` (${hour(split.sentAt)})`}
          </p>
          <p className="text-xs text-sky-100/75">
            {split.contributions.length
              ? `Com valores fixos (${split.contributions.map((c) => `${c.label} ${formatBRL(c.cents)}`).join(", ")}): entra só com os pagamentos, sem divisão.`
              : split.mode === "igual"
                ? `Igual entre ${split.people}.`
                : MODE_LABEL[split.mode]}{" "}
            {split.service === undefined || split.service === serviceOn ? "" : split.service ? "Com os 10%. " : "Sem os 10%. "}
            {split.payments.length
              ? `${split.payments.length} ${split.payments.length === 1 ? "pagamento" : "pagamentos"} na mesa: ${formatBRL(paid)} (${[...new Set(split.payments.map((p) => kindLabel(p.kind)))].join(", ")}).`
              : "Nenhum pagamento na mesa ainda."}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setHidden((l) => [...l, key])}
          aria-label="Ignorar a divisão da mesa"
          title="Ignorar"
          className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-sky-100/60 hover:bg-sky-300/10 hover:text-sky-100"
        >
          <LuX size={15} />
        </button>
      </div>
      {after && split.totalCents > 0 && split.totalCents !== after.totalCents && match.exact && (
        <p className="text-xs text-amber-200">
          Na mesa o total era {formatBRL(split.totalCents)}; agora é {formatBRL(after.totalCents)} (mudou depois). Confira antes de fechar.
        </p>
      )}
      {after && after.paidCents > after.totalCents && match.missing.length === 0 && (
        <p role="alert" className="text-xs text-amber-200">
          Com os pagamentos já lançados aqui, passa {formatBRL(after.paidCents - after.totalCents)} do total: algum pode estar repetido.
        </p>
      )}
      {match.extra.length > 0 && <p className="text-xs text-amber-200">Esta conta tem {list(match.extra)}, que não estava na divisão da mesa.</p>}
      {match.missing.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <p className="text-xs text-amber-200">
            Para usar, junte {list(match.missing)}
            {emptyMissing.length ? ` (${emptyMissing.length === 1 ? "só entrada: abre com a entrada" : "só entrada: abrem com a entrada"})` : ""}.
          </p>
          <div className="flex flex-wrap gap-1.5">
            {match.missing.map((n) => (
              <button
                key={n}
                type="button"
                disabled={joining}
                onClick={() => onJoin(n)}
                className="h-9 cursor-pointer rounded-lg border border-amber-300/45 px-3 text-xs font-semibold text-amber-100 hover:border-amber-300 disabled:opacity-40"
              >
                Juntar {n}
              </button>
            ))}
          </div>
        </div>
      )}
      {isUsed ? (
        <p className="text-xs text-emerald-300" aria-live="polite">
          Usada. Confira os pagamentos e feche.
        </p>
      ) : (
        <button
          type="button"
          onClick={use}
          disabled={!ready || match.missing.length > 0}
          className="h-10 cursor-pointer rounded-xl bg-sky-300 px-3 text-sm font-bold text-primary-black hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {isUpdate ? `Trazer ${news.length === 1 ? "o pagamento novo" : `os ${news.length} pagamentos novos`} da mesa` : "Usar a divisão da mesa"}
        </button>
      )}
    </section>
  );
}
