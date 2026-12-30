"use client";

/**
 * Cortesia nas Contas da mesa: os itens de uma comanda, e quantos de cada um
 * saem por conta da casa (o gerente decide na hora). Grava como cortesia normal
 * na conta da comanda, com o motivo. Teclado (com o foco em qualquer lugar da
 * janela): ↑/↓ escolhem o item, ←/→ (ou −/+) mudam a quantidade, 0–9 dão a
 * quantidade, Ctrl+Enter confirma, Esc fecha sem mudar. No Motivo, só ↑/↓ e Ctrl+Enter.
 */
import { useMemo, useRef, useState } from "react";
import { LuGift, LuMinus, LuPlus } from "react-icons/lu";
import type { Adjustment, BillLine } from "@/pedidos/bill";
import { formatBRL } from "@/rental/money";
import BottomSheet from "../lancar/bottomSheet";
import { LayerKeydown, isTypingTarget } from "../lancar/layers";

type Props = {
  number: number;
  lines: BillLine[];
  /** As cortesias de itens desta comanda que a conta já tem. */
  current: Adjustment[];
  byName: string;
  onApply: (list: Adjustment[]) => void;
  onClose: () => void;
};

const newId = () => Math.random().toString(36).slice(2, 10);

export default function CortesiaSheet({ number, lines, current, byName, onApply, onClose }: Props) {
  const [qty, setQty] = useState<Record<string, number>>(() => {
    const out: Record<string, number> = {};
    for (const a of current) if (a.target.kind === "linha") out[a.target.lineId] = (out[a.target.lineId] ?? 0) + Math.max(1, a.target.qty);
    return out;
  });
  const [reason, setReason] = useState(() => current.find((a) => a.reason)?.reason ?? "Cortesia");
  const listRef = useRef<HTMLUListElement>(null);
  // O item que o teclado mexe (marcado na lista)
  const [cur, setCur] = useState(0);
  const total = useMemo(() => lines.reduce((s, l) => s + Math.min(l.qty, qty[l.id] ?? 0) * l.unitCents, 0), [lines, qty]);
  const count = lines.reduce((s, l) => s + Math.min(l.qty, qty[l.id] ?? 0), 0);

  const set = (l: BillLine, n: number) => setQty((q) => ({ ...q, [l.id]: Math.max(0, Math.min(l.qty, n)) }));
  const apply = () => {
    const why = reason.trim().slice(0, 60) || "Cortesia";
    onApply(
      lines.flatMap((l) => {
        const n = Math.min(l.qty, qty[l.id] ?? 0);
        return n > 0 ? [{ id: newId(), target: { kind: "linha" as const, lineId: l.id, qty: n }, mode: "cortesia" as const, amount: 0, reason: why, byName }] : [];
      }),
    );
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      return apply();
    }
    if (e.ctrlKey || e.altKey || e.metaKey || !lines.length) return;
    const i = Math.min(cur, lines.length - 1);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = Math.max(0, Math.min(lines.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)));
      setCur(next);
      listRef.current?.querySelectorAll<HTMLElement>("[data-row]")[next]?.focus({ preventScroll: false });
      return;
    }
    if (isTypingTarget(e.target)) return;
    const l = lines[i];
    const step = e.key === "ArrowRight" || e.key === "+" || e.key === "=" ? 1 : e.key === "ArrowLeft" || e.key === "-" ? -1 : 0;
    if (step) {
      e.preventDefault();
      set(l, Math.min(l.qty, qty[l.id] ?? 0) + step);
    } else if (/^[0-9]$/.test(e.key)) {
      e.preventDefault();
      set(l, Number(e.key));
    }
  };

  return (
    <BottomSheet
      title={`Cortesia na ${number}`}
      subtitle="Quantos de cada item saem por conta da casa."
      onClose={onClose}
      autoFocus="[data-row]"
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <span className="basis-full text-sm text-primary-gold/70 tabular-nums sm:mr-auto sm:basis-auto">{count ? `${count} ${count === 1 ? "item" : "itens"} · −${formatBRL(total)}` : "Nenhum item"}</span>
          <button type="button" onClick={onClose} className="h-11 cursor-pointer rounded-xl px-4 text-sm text-primary-gold/70 hover:text-primary-gold">
            Cancelar
          </button>
          <button type="button" onClick={apply} title="Ctrl+Enter" className="flex h-11 flex-1 cursor-pointer items-center justify-center gap-2 sm:flex-none rounded-xl bg-primary-gold px-5 text-sm font-bold text-primary-black hover:brightness-105">
            <LuGift size={15} aria-hidden /> {current.length && !count ? "Tirar as cortesias" : "Aplicar"}
          </button>
        </div>
      }
    >
      <LayerKeydown onKey={onKey} />
      <div className="flex flex-col gap-3">
        {lines.length ? (
          <ul ref={listRef} className="flex flex-col gap-1.5" aria-label={`Itens da comanda ${number}`}>
            {lines.map((l, i) => {
              const n = Math.min(l.qty, qty[l.id] ?? 0);
              const on = i === Math.min(cur, lines.length - 1);
              return (
                <li
                  key={l.id}
                  data-row
                  tabIndex={on ? 0 : -1}
                  aria-current={on || undefined}
                  onFocus={() => setCur(i)}
                  onPointerDown={() => setCur(i)}
                  aria-label={`${l.name}: ${n} de ${l.qty} em cortesia`}
                  className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border px-3 py-2 outline-none ${on ? "ring-1 ring-primary-gold/70" : ""} ${n ? "border-pink-300/40 bg-pink-300/[0.06]" : "border-primary-gold/15 bg-secondary-black/50"}`}
                >
                  <span className="flex min-w-0 flex-1 flex-col leading-tight">
                    <span className="text-sm font-semibold text-primary-gold">
                      {l.qty}x {l.name}
                    </span>
                    <span className="truncate text-[11px] text-primary-gold/65">
                      {l.detail ? `${l.detail} · ` : ""}
                      {formatBRL(l.unitCents)} cada
                    </span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <button type="button" tabIndex={-1} onClick={() => set(l, n - 1)} disabled={!n} aria-label={`Um ${l.name} a menos em cortesia`} className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-primary-gold/25 text-primary-gold/75 hover:border-primary-gold disabled:opacity-35">
                      <LuMinus size={14} />
                    </button>
                    <span className="w-8 text-center text-base font-bold text-primary-gold tabular-nums">{n}</span>
                    <button type="button" tabIndex={-1} onClick={() => set(l, n + 1)} disabled={n >= l.qty} aria-label={`Um ${l.name} a mais em cortesia`} className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-primary-gold/25 text-primary-gold/75 hover:border-primary-gold disabled:opacity-35">
                      <LuPlus size={14} />
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="py-6 text-center text-sm text-primary-gold/65">A comanda não tem itens.</p>
        )}
        <label className="flex flex-col gap-1 text-xs font-semibold text-primary-gold/75">
          Motivo
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value.slice(0, 60))}
            className="h-10 rounded-xl border border-primary-gold/30 bg-primary-black/60 px-3 text-sm font-normal text-primary-gold outline-none focus:border-primary-gold"
          />
        </label>
        <p className="text-[11px] text-primary-gold/60">
          Grava ao imprimir, separar ou abrir a conta. <span className="hidden md:inline">Teclado: ↑ ↓ escolhem o item (marcado), ← → ou − + mudam a quantidade, 0 a 9 dão a quantidade, Ctrl+Enter aplica.</span>
        </p>
      </div>
    </BottomSheet>
  );
}
