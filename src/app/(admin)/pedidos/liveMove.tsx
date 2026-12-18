"use client";

/**
 * "Mover para…": o mesmo que arrastar, por lista (teclado, tela cheia, quem
 * não arrasta). Os destinos e as regras vêm de moveOptions (@/pedidos/dragContas).
 * Teclado: digitar filtra por comanda ou mesa ("m12" só mesa); Enter escolhe o
 * primeiro; setas andam pela lista.
 */
import { useMemo, useRef, useState } from "react";
import { LuArrowRight } from "react-icons/lu";
import { moveOptions, type DropPlan, type MoveOption } from "@/pedidos/dragContas";
import type { Comanda } from "@/pedidos/orders";
import type { PendingConta } from "@/pedidos/pendingConta";
import { formatBRL } from "@/rental/money";
import BottomSheet from "../lancar/bottomSheet";

type Props = {
  comanda: Comanda;
  open: Comanda[];
  pendings: PendingConta[];
  onPick: (plan: Extract<DropPlan, { ok: true }>) => void;
  onClose: () => void;
};

export default function MoveSheet({ comanda, open, pendings, onPick, onClose }: Props) {
  const [q, setQ] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const { blocked, options } = useMemo(() => moveOptions(comanda.id, { open, pendings }), [comanda.id, open, pendings]);
  const byId = useMemo(() => new Map(open.map((c) => [c.id, c])), [open]);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return options;
    const onlyMesa = t.startsWith("m");
    const n = t.replace(/\D/g, "");
    if (!n) return options;
    return options.filter((o) => {
      if (o.key === "sozinha" || o.key === "nova") return false;
      const cs = o.ids.map((id) => byId.get(id)).filter((c): c is Comanda => !!c);
      return cs.some((c) => String(c.table) === n || (!onlyMesa && String(c.number).startsWith(n)));
    });
  }, [q, options, byId]);

  const pick = (o: MoveOption) => onPick(o.plan);
  const focusAt = (i: number) => {
    const btns = [...(list.current?.querySelectorAll<HTMLButtonElement>("button[data-move]") ?? [])];
    btns[Math.max(0, Math.min(btns.length - 1, i))]?.focus();
  };
  const onListKey = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const btns = [...(list.current?.querySelectorAll<HTMLButtonElement>("button[data-move]") ?? [])];
    const at = btns.indexOf(document.activeElement as HTMLButtonElement);
    e.preventDefault();
    if (e.key === "ArrowUp" && at <= 0) return list.current?.parentElement?.querySelector<HTMLInputElement>("input")?.focus();
    focusAt(at + (e.key === "ArrowDown" ? 1 : -1));
  };

  const detail = (o: MoveOption) => {
    if (o.group === "conta" && (o.key === "sozinha" || o.key === "nova")) return null;
    const cs = o.ids.map((id) => byId.get(id)).filter((c): c is Comanda => !!c);
    const tables = [...new Set(cs.map((c) => c.table))];
    return `${cs.map((c) => c.number).join(" + ")} · ${tables.length > 1 ? `mesas ${tables.join(" + ")}` : `mesa ${tables[0]}`} · ${formatBRL(cs.reduce((t, c) => t + c.totalCents, 0))}`;
  };
  const row = (o: MoveOption) => {
    const d = detail(o);
    return (
      <button
        key={o.key}
        type="button"
        data-move
        onClick={() => pick(o)}
        className="flex w-full cursor-pointer items-center gap-3 rounded-xl border border-primary-gold/15 px-3 py-2.5 text-left transition-colors hover:border-primary-gold/50 hover:bg-primary-gold/[0.04] focus-visible:border-primary-gold focus-visible:outline-none"
      >
        <span className="flex min-w-0 flex-1 flex-col leading-tight">
          <span className="text-sm font-semibold text-primary-gold">{o.label}</span>
          {d && <span className="truncate text-[11px] text-primary-gold/70 tabular-nums">{d}</span>}
          {o.plan.printed.length > 0 && <span className="text-[11px] text-orange-200/85">a conta impressa volta para montagem</span>}
        </span>
        <LuArrowRight size={15} className="shrink-0 text-primary-gold/60" aria-hidden />
      </button>
    );
  };
  const here = shown.filter((o) => o.group === "conta");
  const join = shown.filter((o) => o.group === "juntar");

  return (
    <BottomSheet title={`Mover a ${comanda.number}`} subtitle={`mesa ${comanda.table} · ${formatBRL(comanda.totalCents)}`} onClose={onClose} autoFocus={blocked ? undefined : "input"}>
      <div className="flex flex-col gap-3 pb-1">
        {blocked ? (
          <p className="rounded-xl border border-orange-300/30 bg-orange-300/[0.06] px-3 py-3 text-sm text-orange-100">{blocked}</p>
        ) : (
          <>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value.replace(/[^\dmM]/g, "").slice(0, 7))}
              onKeyDown={(e) => {
                if (e.key === "Enter" && shown[0]) {
                  e.preventDefault();
                  pick(shown[0]);
                } else if (e.key === "ArrowDown") {
                  e.preventDefault();
                  focusAt(0);
                }
              }}
              enterKeyHint="go"
              placeholder="Filtrar: comanda ou mesa (m12)"
              aria-label="Filtrar por comanda ou mesa"
              className="h-11 w-full rounded-xl border border-primary-gold/30 bg-primary-black/60 px-3 font-mono text-base text-primary-gold outline-none placeholder:font-sans placeholder:text-sm placeholder:text-primary-gold/45 focus:border-primary-gold"
            />
            <div ref={list} onKeyDown={onListKey} className="flex flex-col gap-3">
              {here.length > 0 && (
                <section aria-label="Nesta conta" className="flex flex-col gap-1.5">
                  <h4 className="px-1 text-[11px] font-semibold uppercase tracking-widest text-primary-gold/60">Nesta conta</h4>
                  {here.map(row)}
                </section>
              )}
              {join.length > 0 && (
                <section aria-label="Juntar com outra conta" className="flex flex-col gap-1.5">
                  <h4 className="px-1 text-[11px] font-semibold uppercase tracking-widest text-primary-gold/60">Juntar com</h4>
                  {join.map(row)}
                </section>
              )}
              {!shown.length && (
                <p className="px-1 py-2 text-sm text-primary-gold/70">{q ? `Nada aberto com ${q}.` : "Não há outra conta aberta para juntar."}</p>
              )}
            </div>
          </>
        )}
      </div>
    </BottomSheet>
  );
}
