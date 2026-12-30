"use client";

/**
 * Aniversariante no Fechar conta: a entrada da comanda sai pela regra (como o
 * desconto por consumo). A marca fica na comanda: vale também nas Contas da
 * mesa e vai junto se a comanda mudar de conta.
 */
import { useState } from "react";
import { LuCake, LuLoaderCircle } from "react-icons/lu";
import { useAlert } from "@/contexts/alertProvider";
import type { Comanda } from "@/pedidos/orders";

export default function Aniversariantes({ comandas, onToggle }: { comandas: Comanda[]; onToggle: (c: Comanda, on: boolean) => Promise<void> }) {
  const { addAlert } = useAlert();
  const [busy, setBusy] = useState<string | null>(null);
  const toggle = async (c: Comanda) => {
    if (busy) return;
    setBusy(c.id);
    try {
      await onToggle(c, !c.aniversariante);
    } catch (e) {
      console.error("Erro ao marcar o aniversariante:", e);
      addAlert("Não foi possível marcar o aniversariante. Confira a internet.");
    } finally {
      setBusy(null);
    }
  };
  const one = comandas.length === 1;
  return (
    <div className="flex flex-col gap-1.5 rounded-2xl border border-primary-gold/12 bg-secondary-black/40 px-3.5 py-3">
      <span className="flex items-baseline justify-between gap-2 text-sm font-semibold text-primary-gold/85">
        Aniversariante <span className="text-[11px] font-normal text-primary-gold/60">a entrada sai pela regra</span>
      </span>
      <div className="flex flex-wrap gap-1.5">
        {comandas.map((c) => (
          <button
            key={c.id}
            type="button"
            role="switch"
            aria-checked={c.aniversariante}
            disabled={!!busy}
            onClick={() => void toggle(c)}
            className={`flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-sm font-semibold transition-colors disabled:opacity-60 ${
              c.aniversariante ? "border-pink-300/50 bg-pink-300/15 text-pink-100" : "border-primary-gold/25 text-primary-gold/70 hover:border-primary-gold/60 hover:text-primary-gold"
            }`}
          >
            {busy === c.id ? <LuLoaderCircle size={14} className="animate-spin" aria-hidden /> : <LuCake size={14} aria-hidden />}
            {one ? (c.aniversariante ? "É aniversariante" : "Marcar aniversariante") : <span className="font-mono">{c.number}</span>}
          </button>
        ))}
      </div>
    </div>
  );
}
