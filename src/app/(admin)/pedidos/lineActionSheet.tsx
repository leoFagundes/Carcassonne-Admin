"use client";

/**
 * Cancelar ou transferir um item já lançado (Ao vivo). Cancelar: gerente, com
 * motivo; se a regra liga, o setor recebe um papel "CANCELAR". Transferir: quem
 * fecha conta, para outra comanda aberta (não imprime de novo).
 */
import { useEffect, useMemo, useState } from "react";
import { LuArrowRightLeft, LuBan, LuLoaderCircle, LuMinus, LuPlus } from "react-icons/lu";
import { useAlert } from "@/contexts/alertProvider";
import type { ClosingRules } from "@/pedidos/closingRules";
import { cancelLineProblem, cancelNoticeJobs, ITEM_CANCEL_REASONS, moveLineProblem } from "@/pedidos/lineChanges";
import { lineTotalCents, liveQty, type Comanda, type ComandaOrder, type OrderLine } from "@/pedidos/orders";
import { formatBRL } from "@/rental/money";
import type { cancelOrderLine, moveOrderLine } from "@/services/repositories/ComandaRepository";
import type { subscribeClosingRules } from "@/services/repositories/ContaRepository";
import BottomSheet from "../lancar/bottomSheet";

export type LineActionMode = "cancelar" | "transferir";
export type LineActionServices = { subscribeClosingRules: typeof subscribeClosingRules; cancelOrderLine: typeof cancelOrderLine; moveOrderLine: typeof moveOrderLine };

type Props = {
  mode: LineActionMode;
  comanda: Comanda;
  order: ComandaOrder;
  line: OrderLine;
  /** Comandas abertas (destino da transferência). */
  open: Comanda[];
  sectorOrder: string[];
  byName: string;
  services: LineActionServices;
  onClose: () => void;
};

const OTHER = "Outro";
const REASONS = [...ITEM_CANCEL_REASONS, OTHER] as string[];

export default function LineActionSheet({ mode, comanda, order, line, open, sectorOrder, byName, services, onClose }: Props) {
  const { addAlert } = useAlert();
  const left = liveQty(order, line);
  const [qty, setQty] = useState(left);
  const [choice, setChoice] = useState("");
  const [other, setOther] = useState("");
  const [target, setTarget] = useState("");
  const [rules, setRules] = useState<ClosingRules | null>(null);
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState("");
  const cancel = mode === "cancelar";

  useEffect(() => services.subscribeClosingRules(setRules, (e) => console.error("Erro ao ler as regras do fechamento:", e)), [services]);

  const reason = choice === OTHER ? other : choice;
  const dest = useMemo(() => open.find((c) => c.number === Number(target)) ?? null, [open, target]);
  const suggestions = useMemo(
    () => open.filter((c) => c.number !== comanda.number && (!target || String(c.number).startsWith(target))).sort((a, b) => a.number - b.number).slice(0, 10),
    [open, comanda.number, target],
  );
  const problem = cancel ? cancelLineProblem(order, line.key, qty, reason) : target ? moveLineProblem(order, line.key, qty, dest) : "Digite a comanda que recebe o item.";
  const cents = lineTotalCents({ ...line, qty });
  const sectors = cancel && rules?.cancelNotice ? cancelNoticeJobs({ order, key: line.key, qty, reason: reason || "-", byName, sectorOrder }).map((j) => j.sector) : [];

  async function confirm() {
    setTried(true);
    if (problem || busy || (cancel && !rules)) return;
    setBusy(true);
    setError("");
    try {
      if (cancel) {
        await services.cancelOrderLine({ orderId: order.id, key: line.key, qty, reason, notice: rules?.cancelNotice === true, sectorOrder });
        addAlert(`${qty}x ${line.name} cancelado na comanda ${comanda.number}${sectors.length ? `. Aviso enviado para ${sectors.join(" e ")}.` : "."}`);
      } else {
        await services.moveOrderLine({ orderId: order.id, key: line.key, qty, toNumber: Number(target) });
        addAlert(`${qty}x ${line.name} passou da ${comanda.number} para a ${target}.`);
      }
      onClose();
    } catch (e) {
      console.error(cancel ? "Erro ao cancelar o item:" : "Erro ao transferir o item:", e);
      const code = (e as { code?: string })?.code;
      setError(
        code === "permission-denied"
          ? cancel
            ? "Sem permissão para cancelar item (precisa poder dar desconto e cortesia)."
            : "Sem permissão para transferir item (precisa poder fechar contas)."
          : !code && e instanceof Error && e.message
            ? e.message
            : "Não foi possível gravar. Confira a internet e tente de novo (nada foi gravado).",
      );
      setBusy(false);
    }
  }

  const onEnter = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      void confirm();
    }
  };

  return (
    <BottomSheet
      title={cancel ? "Cancelar item" : "Transferir item"}
      subtitle={
        <>
          <strong>{line.name}</strong> · comanda {comanda.number} · {order.waiterName || "garçom"}
        </>
      }
      onClose={onClose}
      autoFocus={cancel ? "[role=radio]" : "#transferir-para"}
      footer={
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="h-12 cursor-pointer rounded-xl border border-primary-gold/25 px-4 text-sm text-primary-gold/75 hover:text-primary-gold">
            Voltar
          </button>
          <button
            type="button"
            onClick={() => void confirm()}
            aria-disabled={!!problem || busy}
            className={`flex h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl px-4 text-base font-bold transition aria-disabled:cursor-not-allowed aria-disabled:opacity-45 ${
              cancel ? "bg-invalid-color/85 text-white hover:bg-invalid-color" : "bg-gradient-to-b from-[#f0d382] to-primary-gold text-primary-black hover:brightness-105"
            }`}
          >
            {busy ? <LuLoaderCircle size={17} className="animate-spin" /> : cancel ? <LuBan size={17} /> : <LuArrowRightLeft size={17} />}
            {cancel ? `Cancelar ${qty}x` : target && dest ? `Passar ${qty}x para a ${target}` : "Transferir"}
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {left > 1 && (
          <div className="flex items-center gap-3">
            <span className="text-sm font-semibold text-primary-gold">Quantos</span>
            <div className="flex items-center rounded-xl border border-primary-gold/25">
              <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label="Menos um" className="flex h-11 w-11 cursor-pointer items-center justify-center text-primary-gold/75 hover:text-primary-gold">
                <LuMinus size={16} />
              </button>
              <input
                value={qty}
                inputMode="numeric"
                aria-label={`Quantos ${cancel ? "cancelar" : "transferir"} (de ${left})`}
                onChange={(e) => setQty(Math.min(left, Math.max(1, Number(e.target.value.replace(/\D/g, "")) || 1)))}
                onKeyDown={(e) => {
                  if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                    e.preventDefault();
                    setQty((q) => Math.min(left, Math.max(1, q + (e.key === "ArrowUp" ? 1 : -1))));
                  }
                  onEnter(e);
                }}
                className="h-11 w-12 bg-transparent text-center font-mono text-lg font-bold text-primary-gold outline-none"
              />
              <button type="button" onClick={() => setQty((q) => Math.min(left, q + 1))} aria-label="Mais um" className="flex h-11 w-11 cursor-pointer items-center justify-center text-primary-gold/75 hover:text-primary-gold">
                <LuPlus size={16} />
              </button>
            </div>
            <span className="text-sm text-primary-gold/50">de {left}</span>
          </div>
        )}

        {cancel ? (
          <>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1.5 text-sm font-semibold text-primary-gold">Motivo</legend>
              <div role="radiogroup" aria-label="Motivo do cancelamento" className="flex flex-wrap gap-2">
                {REASONS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    role="radio"
                    aria-checked={choice === r}
                    tabIndex={choice === r || (!choice && r === REASONS[0]) ? 0 : -1}
                    onClick={() => setChoice(r)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && choice) return onEnter(e);
                      const i = REASONS.indexOf(r);
                      const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
                      if (!step) return;
                      e.preventDefault();
                      const next = REASONS[(i + step + REASONS.length) % REASONS.length];
                      setChoice(next);
                      (e.currentTarget.parentElement?.children[REASONS.indexOf(next)] as HTMLElement | undefined)?.focus();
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
                  onKeyDown={onEnter}
                  placeholder="Qual o motivo?"
                  aria-label="Motivo do cancelamento"
                  autoFocus
                  className="h-11 rounded-lg border border-primary-gold/25 bg-primary-black/50 px-3 text-sm text-primary-gold outline-none focus:border-primary-gold"
                />
              )}
            </fieldset>
            <ul className="flex flex-col gap-1 rounded-xl border border-primary-gold/12 bg-secondary-black/50 px-3 py-2.5 text-sm leading-relaxed text-primary-gold/75">
              <li>
                Sai <strong className="text-primary-gold">{formatBRL(cents)}</strong> da comanda. O item fica riscado no envio, com o motivo e quem cancelou.
              </li>
              <li>
                {!rules
                  ? "Conferindo as regras…"
                  : sectors.length
                    ? `Sai um papel "CANCELAR" em ${sectors.join(" e ")}.`
                    : rules.cancelNotice
                      ? "Esse item não imprime: nenhum setor recebe aviso."
                      : "O setor não recebe aviso impresso (liga em Regras → Aviso de item cancelado)."}
              </li>
            </ul>
          </>
        ) : (
          <>
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-primary-gold">
              Para a comanda
              <input
                id="transferir-para"
                value={target}
                onChange={(e) => setTarget(e.target.value.replace(/\D/g, "").slice(0, 6))}
                onKeyDown={onEnter}
                inputMode="numeric"
                autoComplete="off"
                placeholder="Número"
                className="h-12 w-40 rounded-lg border border-primary-gold/25 bg-primary-black/50 px-3 text-center font-mono text-xl font-bold text-primary-gold outline-none focus:border-primary-gold"
              />
            </label>
            {dest && dest.number !== comanda.number ? (
              <p className="rounded-xl border border-emerald-400/25 bg-emerald-400/[0.06] px-3 py-2 text-sm text-emerald-100/90">
                Comanda <strong className="font-mono">{dest.number}</strong> · mesa {dest.table} · consumo {formatBRL(dest.totalCents)} → {formatBRL(dest.totalCents + cents)}
              </p>
            ) : suggestions.length > 0 ? (
              <div className="flex flex-col gap-1.5">
                <span className="text-xs text-primary-gold/55">Abertas agora</span>
                <div className="flex flex-wrap gap-1.5">
                  {suggestions.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setTarget(String(c.number))}
                      className="flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-primary-gold/20 px-2.5 text-sm text-primary-gold/80 hover:border-primary-gold/55"
                    >
                      <span className="font-mono font-bold text-primary-gold">{c.number}</span>
                      <span className="text-xs text-primary-gold/50">mesa {c.table}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            <p className="text-sm leading-relaxed text-primary-gold/60">
              Passa <strong className="text-primary-gold">{formatBRL(cents)}</strong> para a outra comanda. Não imprime de novo; nas duas fica anotado de onde veio e para onde foi.
            </p>
          </>
        )}

        {((tried && problem) || error) && (
          <p role="alert" className="text-sm text-orange-200">
            {error || problem}
          </p>
        )}
      </div>
    </BottomSheet>
  );
}
