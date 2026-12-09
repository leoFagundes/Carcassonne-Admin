"use client";

/**
 * Fechamento: a divisão que o garçom levou da Calculadora (divisoesMesa).
 * "Usar" preenche a divisão e os pagamentos feitos na mesa; quem fecha confere
 * e fecha. Comanda da divisão que não está na conta: botão para juntar.
 */
import { useEffect, useState } from "react";
import { LuCalculator, LuX } from "react-icons/lu";
import { CASH_KINDS } from "@/caixa/types";
import { matchTableSplit, type TableSplit } from "@/pedidos/tableSplit";
import { formatBRL } from "@/rental/money";

const hour = (ms: number | null) => (ms === null ? "" : new Date(ms).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }));
const MODE_LABEL = { igual: "igual", itens: "por item", comanda: "por comanda" } as const;
const kindLabel = (k: string) => CASH_KINDS.find((x) => x.id === k)?.label ?? k;
const list = (n: number[]) => (n.length === 1 ? `a ${n[0]}` : `as ${n.slice(0, -1).join(", ")} e ${n[n.length - 1]}`);

export default function TableSplitBanner({
  splits,
  comandas,
  billTotal,
  ready,
  hasPayments,
  onUse,
  onJoin,
  joining,
}: {
  /** Divisões que citam alguma comanda desta conta (a mais nova primeiro). */
  splits: TableSplit[];
  comandas: { id: string; number: number }[];
  billTotal: number | null;
  /** Conta e formas de pagamento carregadas. */
  ready: boolean;
  hasPayments: boolean;
  onUse: (split: TableSplit) => void;
  onJoin: (number: number) => void;
  joining: boolean;
}) {
  const [hidden, setHidden] = useState<string[]>([]);
  const [used, setUsed] = useState<string[]>([]);
  const [askReplace, setAskReplace] = useState(false);
  const split = splits.find((s) => !hidden.includes(`${s.id}@${s.sentAt}`) && matchTableSplit(s, comandas).related) ?? null;
  const key = split ? `${split.id}@${split.sentAt}` : "";
  useEffect(() => setAskReplace(false), [key]);
  useEffect(() => {
    if (!askReplace) return;
    const t = setTimeout(() => setAskReplace(false), 4000);
    return () => clearTimeout(t);
  }, [askReplace]);
  if (!split) return null;

  const match = matchTableSplit(split, comandas);
  const isUsed = used.includes(key);
  const paid = split.payments.reduce((t, p) => t + p.amountCents, 0);
  const emptyMissing = match.missing.filter((n) => split.emptyNumbers.includes(n));
  const use = () => {
    if (hasPayments && !askReplace) return setAskReplace(true);
    setAskReplace(false);
    onUse(split);
    setUsed((l) => [...l, key]);
  };

  return (
    <section aria-label="Divisão da mesa" className="flex flex-col gap-2 rounded-2xl border border-sky-300/35 bg-sky-300/[0.06] px-3.5 py-3">
      <div className="flex items-start gap-2">
        <LuCalculator size={16} className="mt-0.5 shrink-0 text-sky-200" />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="text-sm font-semibold text-sky-100">
            Divisão da mesa{split.byName ? ` (${split.byName}, ${hour(split.sentAt)})` : ` (${hour(split.sentAt)})`}
          </p>
          <p className="text-xs text-sky-100/75">
            {split.contributions.length
              ? `Com valores fixos (${split.contributions.map((c) => `${c.label} ${formatBRL(c.cents)}`).join(", ")}): entra só com os pagamentos, sem divisão.`
              : split.mode === "igual"
                ? `Igual entre ${split.people}.`
                : `Dividida ${MODE_LABEL[split.mode]}.`}{" "}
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
      {billTotal !== null && split.totalCents !== billTotal && match.exact && (
        <p className="text-xs text-amber-200">
          Na mesa o total era {formatBRL(split.totalCents)}; agora é {formatBRL(billTotal)} (mudou depois). Confira antes de fechar.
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
          className={`h-10 cursor-pointer rounded-xl px-3 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-40 ${askReplace ? "bg-amber-300 text-primary-black" : "bg-sky-300 text-primary-black hover:brightness-105"}`}
        >
          {askReplace ? "Trocar os pagamentos lançados pelos da mesa?" : "Usar a divisão da mesa"}
        </button>
      )}
    </section>
  );
}
