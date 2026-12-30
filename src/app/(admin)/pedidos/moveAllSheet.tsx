"use client";

/**
 * Passar todos os itens de uma comanda para outra (quem fecha conta): comanda
 * errada, ficha trocada, ficha perdida. Item por item, cada um na sua gravação
 * (se parar no meio, o que passou fica passado e dá para repetir com o resto).
 * Destino que não está aberto abre na mesa informada, como no Lançar.
 */
import { useState } from "react";
import { LuArrowRightLeft, LuLoaderCircle } from "react-icons/lu";
import { useAlert } from "@/contexts/alertProvider";
import { moveLineProblem } from "@/pedidos/lineChanges";
import { lineTotalCents, liveQty, type Comanda, type ComandaOrder } from "@/pedidos/orders";
import { formatBRL } from "@/rental/money";
import BottomSheet from "../lancar/bottomSheet";
import type { LineActionServices } from "./lineActionSheet";
import TransferTargetFields, { useTransferTarget } from "./transferTarget";

type Props = {
  comanda: Comanda;
  orders: ComandaOrder[];
  /** Comandas abertas (destino; outro número abre uma nova). */
  open: Comanda[];
  services: Pick<LineActionServices, "moveOrderLine" | "findContasByNumber">;
  onClose: () => void;
};

/** O que ainda está na comanda (sem observação, sem o que já saiu). */
export function movableLines(orders: ComandaOrder[]) {
  return orders.flatMap((o) => o.items.filter((l) => l.tag !== "obs" && liveQty(o, l) > 0).map((l) => ({ order: o, line: l, qty: liveQty(o, l) })));
}

export default function MoveAllSheet({ comanda, orders, open, services, onClose }: Props) {
  const { addAlert } = useAlert();
  const to = useTransferTarget(comanda, open, services.findContasByNumber);
  const lines = movableLines(orders);
  const cents = lines.reduce((s, x) => s + lineTotalCents({ ...x.line, qty: x.qty }), 0);
  const units = lines.reduce((s, x) => s + x.qty, 0);
  const [progress, setProgress] = useState<number | null>(null);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState("");
  const first = lines[0];
  const problem = !first ? "Não sobrou item nesta comanda." : moveLineProblem(first.order, first.line.key, first.qty, to.dest ?? to.opening);

  async function confirm() {
    setTried(true);
    if (problem || progress !== null) return;
    setProgress(0);
    setError("");
    let done = 0;
    let opened = false;
    try {
      for (const x of lines) {
        // Depois da primeira, a comanda de destino já está aberta (a gravação acha)
        const r = await services.moveOrderLine({ orderId: x.order.id, key: x.line.key, qty: x.qty, toNumber: Number(to.target), toTable: to.dest || opened ? null : Number(to.table) });
        opened = opened || r.opened;
        setProgress(++done);
      }
      addAlert(`Todos os itens da ${comanda.number} passaram para a ${to.target}${opened ? ` (aberta na mesa ${to.table})` : ""}. A ${comanda.number} ficou vazia: dá para cancelar em Cancelar comanda.`);
      onClose();
    } catch (e) {
      console.error("Erro ao passar os itens:", e);
      const code = (e as { code?: string })?.code;
      const why =
        code === "permission-denied"
          ? "Sem permissão para transferir item (precisa poder fechar contas)."
          : !code && e instanceof Error && e.message
            ? e.message
            : "Não foi possível gravar. Confira a internet.";
      setError(done ? `Passaram ${done} de ${lines.length} itens; o resto ficou na ${comanda.number}. ${why}` : why);
      setProgress(null);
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
      title="Passar todos os itens"
      subtitle={
        <>
          comanda <strong>{comanda.number}</strong> · mesa {comanda.table} · {units} {units === 1 ? "item" : "itens"} · {formatBRL(cents)}
        </>
      }
      onClose={() => progress === null && onClose()}
      autoFocus="#transferir-para"
      footer={
        <div className="flex gap-2">
          <button type="button" disabled={progress !== null} onClick={onClose} className="h-12 cursor-pointer rounded-xl border border-primary-gold/25 px-4 text-sm text-primary-gold/75 hover:text-primary-gold disabled:opacity-40">
            Voltar
          </button>
          <button
            type="button"
            onClick={() => void confirm()}
            aria-disabled={!!problem || progress !== null}
            className="flex h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-[#f0d382] to-primary-gold px-4 text-base font-bold text-primary-black transition hover:brightness-105 aria-disabled:cursor-not-allowed aria-disabled:opacity-45"
          >
            {progress !== null ? <LuLoaderCircle size={17} className="animate-spin" /> : <LuArrowRightLeft size={17} />}
            {progress !== null ? `Passando ${progress} de ${lines.length}…` : to.dest ? `Passar tudo para a ${to.target}` : to.opening && !problem ? `Abrir a ${to.target} e passar tudo` : "Passar tudo"}
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <TransferTargetFields state={to} from={comanda} open={open} cents={cents} onEnter={onEnter} />
        <p className="text-sm leading-relaxed text-primary-gold/60">
          Passa todos os itens (<strong className="text-primary-gold">{formatBRL(cents)}</strong>) para a outra comanda. Não imprime de novo; em cada item fica anotado de onde veio e para onde foi. A {comanda.number} fica aberta e vazia.
        </p>
        {((tried && problem) || error) && (
          <p role="alert" className="text-sm text-orange-200">
            {error || problem}
          </p>
        )}
      </div>
    </BottomSheet>
  );
}
