"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { LuArrowRight } from "react-icons/lu";
import { todaySP } from "@/rental/dates";
import { forgetReserve, onDeviceReservesChange, readDeviceReserves } from "@/reserves/deviceReserves";
import type { DeviceReserveView } from "@/reserves/clientEdit";
import { reserveApi } from "@/services/reserveApi";
import ReserveCard from "./reserveCard";

/**
 * "Sua reserva": as reservas feitas neste navegador, com a situação de agora
 * (vem do servidor). Sem nenhuma guardada, não mostra nada.
 */
export default function DeviceReservesPanel({
  title = "Sua reserva",
  showMoreLink = true,
  onEdit,
}: {
  title?: string;
  showMoreLink?: boolean;
  onEdit?: (code: string) => void;
}) {
  const [list, setList] = useState<DeviceReserveView[] | null>(null);
  const today = todaySP();

  const load = useCallback(async () => {
    const saved = readDeviceReserves();
    if (!saved.length) {
      setList([]);
      return;
    }
    const res = await reserveApi.mine(saved.map((r) => r.id));
    // Sem conexão: não mostra nada (melhor do que um cartão com dado velho)
    if (!res.ok) return;
    setList(res.data.reserves);
    // Reserva apagada pela equipe: some daqui também
    const found = new Set(res.data.reserves.map((r) => r.id));
    for (const s of saved) if (!found.has(s.id)) forgetReserve(s.id);
  }, []);

  useEffect(() => {
    load();
    return onDeviceReservesChange(load);
  }, [load]);

  if (!list?.length) return null;

  return (
    <section aria-label={list.length > 1 ? "Suas reservas" : title} className="flex w-full flex-col gap-2">
      <span className="text-[10px] font-semibold uppercase tracking-[0.25em] text-primary-gold/50">{list.length > 1 ? "Suas reservas" : title}</span>
      {list.map((r) => (
        <ReserveCard key={r.id} r={r} today={today} onForget={() => forgetReserve(r.id)} onEdit={onEdit} />
      ))}
      {showMoreLink && (
        <Link href="/minhas-reservas" className="flex items-center justify-end gap-1 text-[11px] text-primary-gold/50 transition-colors hover:text-primary-gold">
          Consultar outra reserva <LuArrowRight size={12} />
        </Link>
      )}
    </section>
  );
}
