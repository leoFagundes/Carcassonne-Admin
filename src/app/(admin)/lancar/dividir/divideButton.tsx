"use client";

/** Lançar → "Dividir conta", com o número de divisões em que ainda falta receber (só as de comanda aberta). */
import { useEffect, useState } from "react";
import { LuReceiptText } from "react-icons/lu";
import { isGoing } from "@/pedidos/calcStore";
import type { subscribeOpenComandas } from "@/services/repositories/ComandaRepository";
import { useDivideStore } from "./divideStore";

export default function DivideButton({ subscribe, onClick, disabled }: { subscribe: typeof subscribeOpenComandas; onClick: () => void; disabled: boolean }) {
  const { sessions } = useDivideStore();
  const [open, setOpen] = useState<string[] | null>(null);
  const some = sessions.some((s) => s.source === "comandas");
  // Só lê as comandas abertas se há o que contar
  useEffect(() => {
    if (!some) return setOpen(null);
    return subscribe(
      (list) => setOpen(list.map((c) => c.id)),
      (e) => console.error("Erro ao ler as comandas abertas:", e),
    );
  }, [some, subscribe]);
  const going = sessions.filter((s) => s.leftCents > 0 && isGoing(s, open ?? [])).length;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={going ? `Dividir conta (${going} em andamento)` : undefined}
      className="flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-primary-gold/25 px-3.5 text-sm font-semibold text-primary-gold/85 transition-colors hover:border-primary-gold/60 hover:text-primary-gold disabled:opacity-50"
    >
      <LuReceiptText size={16} aria-hidden /> Dividir conta
      {going > 0 && <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary-gold px-1 text-xs font-bold tabular-nums text-primary-black">{going}</span>}
    </button>
  );
}
