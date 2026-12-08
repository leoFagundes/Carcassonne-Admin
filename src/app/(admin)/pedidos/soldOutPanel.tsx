"use client";

/**
 * Pedidos → Ao vivo → "Em falta" (Alt+E, dá para trocar): liga e desliga os acompanhamentos
 * no meio do movimento, sem ir ao Cardápio. Em falta: o garçom vê apagado e
 * não consegue lançar; o cardápio do cliente esconde. Só para quem edita o
 * cardápio ou o cardápio de vendas.
 */
import { useEffect, useRef, useState } from "react";
import { LuChevronDown, LuSoup } from "react-icons/lu";
import { AvailabilitySwitch } from "@/components/sideDishesManager";
import { useAlert } from "@/contexts/alertProvider";
import type { setSideDishAvailable, subscribeSideDishes } from "@/services/repositories/SideDishRepository";
import type { SideDish } from "@/utils/sideDishes";
import { useShortcut, useShortcutLabel } from "./shortcuts";

export type SoldOutServices = { subscribeSideDishes: typeof subscribeSideDishes; setSideDishAvailable: typeof setSideDishAvailable };

export default function SoldOutPanel({ services, active }: { services: SoldOutServices; active: boolean }) {
  const { addAlert } = useAlert();
  const [sides, setSides] = useState<SideDish[] | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(
    () =>
      services.subscribeSideDishes(setSides, (e) => {
        console.warn("Em falta indisponível:", e.message);
        setSides([]);
      }),
    [services],
  );

  // O atalho abre e fecha (só com a aba Ao vivo aberta)
  const shortcut = useShortcutLabel("aovivo.emFalta");
  useShortcut(
    "aovivo.emFalta",
    () => {
      setOpen((o) => !o);
      button.current?.focus();
    },
    active,
  );

  const toggle = async (side: SideDish) => {
    setBusy(side.id);
    try {
      await services.setSideDishAvailable(side.id, !side.available);
    } catch (e) {
      console.error("Erro ao mudar o em falta:", e);
      addAlert("Não foi possível mudar. Confira a internet e a permissão.");
    } finally {
      setBusy(null);
    }
  };

  if (!sides || sides.length === 0) return null;
  const out = sides.filter((s) => !s.available);
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-primary-gold/15 bg-secondary-black/40">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        title={`Acompanhamentos em falta (${shortcut})`}
        className="flex min-h-10 w-full cursor-pointer items-center gap-2 px-3.5 py-2 text-left text-sm"
      >
        <LuSoup size={15} className="shrink-0 text-primary-gold/60" />
        <span className="flex-1 text-primary-gold/85">
          Em falta:{" "}
          {out.length ? <strong className="text-orange-200">{out.map((s) => s.name).join(", ")}</strong> : <span className="text-primary-gold/50">nenhum acompanhamento</span>}
        </span>
        <kbd className="hidden rounded border border-primary-gold/20 px-1.5 text-[10px] text-primary-gold/45 sm:inline">{shortcut}</kbd>
        <LuChevronDown size={15} className={`shrink-0 text-primary-gold/40 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="flex flex-col gap-2 border-t border-primary-gold/10 px-3.5 pb-3 pt-2.5">
          <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {sides.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-2 rounded-lg px-1 py-0.5">
                <span className={`truncate text-sm ${s.available ? "text-primary-gold/85" : "text-primary-gold/50"}`}>{s.name}</span>
                <AvailabilitySwitch side={s} disabled={busy === s.id} onToggle={() => void toggle(s)} />
              </li>
            ))}
          </ul>
          <p className="text-[11px] text-primary-gold/45">Em falta: o garçom não consegue lançar e o cardápio do cliente esconde. Vale na hora.</p>
        </div>
      )}
    </div>
  );
}
