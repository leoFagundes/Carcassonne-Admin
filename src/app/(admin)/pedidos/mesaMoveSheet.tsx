"use client";

/**
 * A mesa inteira mudou de lugar (Ao vivo → Mesas e Mapa; Lançar → Mesa): pede a
 * mesa nova e passa todas as comandas. As contas ficam como estão. Marcando um
 * setor, sai junto um aviso no papel ("Mesa 7 mudou para a mesa 1").
 */
import { useState } from "react";
import { LuArrowRight } from "react-icons/lu";
import { planMesaMove, type MesaMovePlan } from "@/pedidos/mesaMove";
import type { Comanda } from "@/pedidos/orders";
import BottomSheet from "../lancar/bottomSheet";
import SectorPick, { useSectorPick } from "./sectorPick";

type Props = {
  /** As comandas da mesa (ou das mesas juntas). */
  comandas: Comanda[];
  /** Todas as abertas (para dizer se a mesa nova já tem gente). */
  open: Comanda[];
  /** Onde dá para imprimir o aviso (vazio: sem essa opção). */
  sectors: string[];
  onMove: (plan: Extract<MesaMovePlan, { ok: true }>, notice: string[]) => Promise<unknown> | void;
  onClose: () => void;
};

export default function MesaMoveSheet({ comandas, open, sectors, onMove, onClose }: Props) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, toggle] = useSectorPick("mudar-mesa-aviso", sectors);
  const to = Number(value);
  const plan = value ? planMesaMove(comandas, to) : null;
  const ids = new Set(comandas.map((c) => c.id));
  const there = value ? open.filter((c) => c.table === to && !ids.has(c.id)).map((c) => c.number) : [];
  const tables = [...new Set(comandas.map((c) => c.table))].sort((a, b) => a - b);
  const many = tables.length > 1;
  const go = async () => {
    if (!plan?.ok || busy) return;
    setBusy(true);
    await onMove(plan, notice);
    setBusy(false);
  };
  return (
    <BottomSheet
      title={many ? `Mudar as mesas ${tables.join(" + ")} de lugar` : `Mudar a mesa ${tables[0]} de lugar`}
      subtitle={`${comandas.length === 1 ? "Comanda" : "Comandas"} ${comandas.map((c) => c.number).join(", ")}`}
      onClose={onClose}
      autoFocus="input"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void go();
        }}
        className="flex flex-col gap-4 pb-1"
      >
        <label className="flex flex-col gap-1.5 text-sm font-semibold text-primary-gold/85">
          Mesa nova
          <input
            value={value}
            onChange={(e) => setValue(e.target.value.replace(/\D/g, "").slice(0, 3))}
            inputMode="numeric"
            enterKeyHint="go"
            autoComplete="off"
            className="h-14 w-full rounded-xl border border-primary-gold/30 bg-primary-black/60 px-4 font-mono text-2xl text-primary-gold outline-none focus:border-primary-gold"
          />
        </label>
        {plan && (!plan.ok || there.length > 0) && (
          <p className={`text-sm ${plan.ok ? "text-primary-gold/80" : "text-orange-200"}`} aria-live="polite">
            {plan.ok ? `A mesa ${to} já tem ${there.length === 1 ? "a comanda" : "as comandas"} ${there.join(", ")}. As contas não se juntam.` : plan.reason}
          </p>
        )}
        {sectors.length > 0 && <SectorPick sectors={sectors} value={notice} onToggle={toggle} label="Imprimir aviso da mudança" />}
        <button
          type="submit"
          disabled={!plan?.ok || busy}
          className="flex h-12 cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary-gold px-5 text-base font-bold text-primary-black transition hover:brightness-105 disabled:opacity-50"
        >
          {busy ? "Mudando…" : plan?.ok ? <>{many ? tables.join(" + ") : `Mesa ${tables[0]}`} <LuArrowRight size={16} aria-hidden /> Mesa {to}</> : "Mudar de mesa"}
        </button>
      </form>
    </BottomSheet>
  );
}
