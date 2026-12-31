"use client";

/**
 * Cancelar comanda (Ao vivo, quem pode dar desconto): motivo, o que acontece e
 * a confirmação digitando o número. Fecha como conta de R$ 0 com tudo
 * cancelado (fica em Contas; Reabrir desfaz no mesmo dia).
 */
import { useEffect, useMemo, useState } from "react";
import { LuBan, LuLoaderCircle } from "react-icons/lu";
import { useAlert } from "@/contexts/alertProvider";
import { CANCEL_REASONS, cancelComandaDoc, cancelProblem } from "@/pedidos/cancelComanda";
import type { ClosingRules } from "@/pedidos/closingRules";
import { liveLines, type Comanda, type ComandaOrder } from "@/pedidos/orders";
import type { PendingConta } from "@/pedidos/pendingConta";
import { hasShared } from "@/pedidos/sharedLines";
import { formatBRL } from "@/rental/money";
import type { closeConta, subscribeClosingRules } from "@/services/repositories/ContaRepository";
import BottomSheet from "../lancar/bottomSheet";

export type CancelServices = { subscribeClosingRules: typeof subscribeClosingRules; closeConta: typeof closeConta };

type Props = {
  comanda: Comanda;
  orders: ComandaOrder[];
  services: CancelServices;
  /** Conta impressa ou em montagem desta comanda (some junto; conta junta impede). */
  pending: PendingConta | null;
  byName: string;
  onDone: () => void;
  onClose: () => void;
};

const OTHER = "Outro";

export default function CancelComandaSheet({ comanda, orders, services, pending, byName, onDone, onClose }: Props) {
  const { addAlert } = useAlert();
  const [rules, setRules] = useState<ClosingRules | null>(null);
  const [choice, setChoice] = useState<string>("");
  const [other, setOther] = useState("");
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [tried, setTried] = useState(false);

  useEffect(() => services.subscribeClosingRules(setRules, (e) => console.error("Erro ao ler as regras do fechamento:", e)), [services]);

  const reason = choice === OTHER ? other : choice;
  const joinedWith = pending && pending.comandaIds.length > 1 ? pending.numbers.filter((n) => n !== comanda.number) : [];
  const shared = !!pending && hasShared(pending.options);
  const problem = cancelProblem({ reason, typed, number: comanda.number, joinedWith, shared });
  const itemCount = useMemo(() => orders.reduce((s, o) => s + liveLines(o).filter((l) => l.tag !== "obs").reduce((n, l) => n + l.qty, 0), 0), [orders]);

  async function confirm() {
    setTried(true);
    if (problem || !rules || busy) return;
    setBusy(true);
    setError("");
    try {
      const doc = cancelComandaDoc({ comanda, orders, rules, reason, byName, now: Date.now() });
      await services.closeConta({ comandas: [{ ...comanda, orderCount: orders.length }], doc, pendingId: pending?.id ?? null });
      addAlert(`Comanda ${comanda.number} cancelada. Fica em Contas, com o motivo.`);
      onDone();
    } catch (e) {
      console.error("Erro ao cancelar a comanda:", e);
      const code = (e as { code?: string })?.code;
      const message = e instanceof Error ? e.message : "";
      setError(
        code === "permission-denied"
          ? "Sem permissão para cancelar (precisa poder dar desconto e cortesia)."
          : /^(A comanda|Chegou pedido)/.test(message)
            ? message
            : "Não foi possível cancelar. Confira a internet e tente de novo (nada foi gravado).",
      );
      setBusy(false);
    }
  }

  return (
    <BottomSheet
      title={`Cancelar comanda ${comanda.number}`}
      subtitle={
        <>
          mesa <strong>{comanda.table}</strong> · {itemCount} {itemCount === 1 ? "item" : "itens"} · consumo {formatBRL(comanda.totalCents)}
        </>
      }
      onClose={onClose}
      autoFocus="[role=radio]"
      footer={
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="h-12 cursor-pointer rounded-xl border border-primary-gold/25 px-4 text-sm text-primary-gold/75 hover:text-primary-gold">
            Voltar
          </button>
          <button
            type="button"
            onClick={() => void confirm()}
            aria-disabled={!!problem || !rules || busy}
            className="flex h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-invalid-color/85 px-4 text-base font-bold text-white transition hover:bg-invalid-color aria-disabled:cursor-not-allowed aria-disabled:opacity-45"
          >
            {busy ? <LuLoaderCircle size={17} className="animate-spin" /> : <LuBan size={17} />} Cancelar comanda
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {joinedWith.length > 0 || shared ? (
          <p role="alert" className="rounded-lg border border-orange-300/40 bg-orange-300/10 px-3 py-2 text-sm text-orange-100">
            {problem}
          </p>
        ) : (
          <>
            <ul className="flex flex-col gap-1 rounded-xl border border-primary-gold/12 bg-secondary-black/50 px-3 py-2.5 text-sm leading-relaxed text-primary-gold/75">
              <li>A comanda fecha sem cobrança: cada item e a entrada ficam como cancelados.</li>
              <li>Fica registrada em Contas, com o motivo, quem cancelou e quando. Não soma no total do dia.</li>
              <li>O número fica livre para uma comanda nova.</li>
              <li>O que já foi impresso não é desfeito no bar ou na cozinha: avisar o setor.</li>
              <li className="text-primary-gold/70">Cancelou por engano: em Contas, Reabrir devolve a comanda (no mesmo dia de trabalho).</li>
            </ul>

            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1.5 text-sm font-semibold text-primary-gold">Motivo</legend>
              <div role="radiogroup" aria-label="Motivo do cancelamento" className="flex flex-wrap gap-2">
                {[...CANCEL_REASONS, OTHER].map((r) => (
                  <button
                    key={r}
                    type="button"
                    role="radio"
                    aria-checked={choice === r}
                    tabIndex={choice === r || (!choice && r === CANCEL_REASONS[0]) ? 0 : -1}
                    onClick={() => setChoice(r)}
                    onKeyDown={(e) => {
                      const all = [...CANCEL_REASONS, OTHER] as string[];
                      const i = all.indexOf(r);
                      const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
                      if (!step) return;
                      e.preventDefault();
                      const next = all[(i + step + all.length) % all.length];
                      setChoice(next);
                      (e.currentTarget.parentElement?.children[all.indexOf(next)] as HTMLElement | undefined)?.focus();
                    }}
                    className={`h-10 cursor-pointer rounded-lg border px-3 text-sm transition-colors ${
                      choice === r ? "border-primary-gold bg-primary-gold font-semibold text-primary-black" : "border-primary-gold/25 text-primary-gold/75 hover:border-primary-gold/60"
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
              {choice === OTHER && (
                <input
                  value={other}
                  onChange={(e) => setOther(e.target.value.slice(0, 60))}
                  placeholder="Qual o motivo?"
                  aria-label="Motivo do cancelamento"
                  autoFocus
                  className="h-11 rounded-lg border border-primary-gold/25 bg-primary-black/50 px-3 text-sm text-primary-gold outline-none focus:border-primary-gold"
                />
              )}
            </fieldset>

            <label className="flex flex-col gap-1.5 text-sm text-primary-gold/75">
              <span>
                Para confirmar, digite <strong className="font-mono text-primary-gold">{comanda.number}</strong>
              </span>
              <input
                value={typed}
                onChange={(e) => setTyped(e.target.value.replace(/\D/g, "").slice(0, 6))}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void confirm();
                  }
                }}
                inputMode="numeric"
                aria-label={`Digite ${comanda.number} para confirmar`}
                className="h-12 w-40 rounded-lg border border-primary-gold/25 bg-primary-black/50 px-3 text-center font-mono text-xl font-bold text-primary-gold outline-none focus:border-primary-gold"
              />
            </label>

            {((tried && problem) || error) && (
              <p role="alert" className="text-sm text-orange-200">
                {error || problem}
              </p>
            )}
          </>
        )}
      </div>
    </BottomSheet>
  );
}
