"use client";

/**
 * "Mover para…": o mesmo que arrastar, por lista (teclado, tela cheia, quem
 * não arrasta). Os destinos e as regras vêm de moveOptions (@/pedidos/dragContas).
 * Teclado: digitar filtra por comanda ou mesa ("m12" só mesa, e a primeira opção
 * passa a comanda para a mesa 12); Enter escolhe o primeiro; setas andam pela lista.
 */
import { useMemo, useRef, useState } from "react";
import { LuArrowRight } from "react-icons/lu";
import { moveOptions, planTableMove, type DropPlan, type MoveOption } from "@/pedidos/dragContas";
import { liveValueText, type LiveValue } from "@/pedidos/liveTotal";
import type { Comanda } from "@/pedidos/orders";
import type { PendingConta } from "@/pedidos/pendingConta";
import BottomSheet from "../lancar/bottomSheet";

type Props = {
  comanda: Comanda;
  open: Comanda[];
  pendings: PendingConta[];
  /** O valor mostrado (entrada ou consumo), o mesmo da Lista. */
  valueOf: (list: Comanda[]) => LiveValue;
  onPick: (plan: Extract<DropPlan, { ok: true }>) => void;
  onClose: () => void;
};

export default function MoveSheet({ comanda, open, pendings, valueOf, onPick, onClose }: Props) {
  const [q, setQ] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const { blocked, options } = useMemo(() => moveOptions(comanda.id, { open, pendings }), [comanda.id, open, pendings]);
  const byId = useMemo(() => new Map(open.map((c) => [c.id, c])), [open]);

  // "m12": passar para a mesa 12 (mesmo sem comanda aberta lá)
  const tableOpt = useMemo((): MoveOption | null => {
    const t = q.trim().toLowerCase();
    const n = t.replace(/\D/g, "");
    if (blocked || !t.startsWith("m") || !n) return null;
    const plan = planTableMove(comanda.id, Number(n), { open, pendings });
    return plan.ok ? { key: `mesa-${n}`, group: "conta", target: { kind: "mesa", table: Number(n) }, label: plan.label, ids: [], plan } : null;
  }, [q, blocked, comanda.id, open, pendings]);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return options;
    const onlyMesa = t.startsWith("m");
    const n = t.replace(/\D/g, "");
    if (!n) return options;
    return [...(tableOpt ? [tableOpt] : []), ...options.filter((o) => {
      if (o.key === "sozinha" || o.key === "nova") return false;
      const cs = o.ids.map((id) => byId.get(id)).filter((c): c is Comanda => !!c);
      return cs.some((c) => String(c.table) === n || (!onlyMesa && String(c.number).startsWith(n)));
    })];
  }, [q, options, byId, tableOpt]);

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
    if (o.key.startsWith("mesa-")) {
      const to = o.target.kind === "mesa" ? o.target.table : -1;
      const n = open.filter((c) => c.table === to).length;
      return `${n ? `${n} ${n === 1 ? "comanda aberta" : "comandas abertas"} lá` : "sem comanda aberta lá"}${o.plan.after.length ? " · sai da conta" : ""} · não junta conta`;
    }
    if (o.group === "conta" && (o.key === "sozinha" || o.key === "nova")) return null;
    const cs = o.ids.map((id) => byId.get(id)).filter((c): c is Comanda => !!c);
    const tables = [...new Set(cs.map((c) => c.table))];
    return `${cs.map((c) => c.number).join(" + ")} · ${tables.length > 1 ? `mesas ${tables.join(" + ")}` : `mesa ${tables[0]}`} · ${liveValueText(valueOf(cs))}`;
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
  const mesa = shown.filter((o) => o.key.startsWith("mesa-"));
  const here = shown.filter((o) => o.group === "conta" && !o.key.startsWith("mesa-"));
  const join = shown.filter((o) => o.group === "juntar");
  const groups = shown.filter((o) => o.group === "grupo");

  return (
    <BottomSheet title={`Mover a ${comanda.number}`} subtitle={`mesa ${comanda.table} · ${liveValueText(valueOf([comanda]))}`} onClose={onClose} autoFocus={blocked ? undefined : "input"}>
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
              <section aria-label="Mudar de mesa" className="flex flex-col gap-1.5">
                <h4 className="px-1 text-[11px] font-semibold uppercase tracking-widest text-primary-gold/60">Mudar de mesa</h4>
                {mesa.length ? mesa.map(row) : <p className="px-1 text-xs text-primary-gold/65">Digite m e a mesa (ex.: m12) para passar a {comanda.number} para outra mesa, sem juntar conta.</p>}
              </section>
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
              {groups.length > 0 && (
                <section aria-label="Entrar num grupo com a conta separada" className="flex flex-col gap-1.5">
                  <h4 className="px-1 text-[11px] font-semibold uppercase tracking-widest text-primary-gold/60">No grupo de outra conta, pagando à parte</h4>
                  {groups.map(row)}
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

/**
 * Comanda (ou a conta junta inteira) solta fora das mesas (arrastar em Mesas):
 * para qual mesa ela vai. Não junta conta (as mesmas regras do "Passar para a
 * mesa"). Enter confirma.
 */
export function TableSheet({ comandas, open, pendings, valueOf, onPick, onClose }: Omit<Props, "comanda"> & { comandas: Comanda[] }) {
  const [value, setValue] = useState("");
  const n = Number(value);
  const ids = comandas.map((c) => c.id);
  const many = comandas.length > 1;
  const plan = value ? planTableMove(many ? ids : ids[0], n, { open, pendings }) : null;
  const here = value ? open.filter((c) => c.table === n && !ids.includes(c.id)).length : 0;
  const pick = () => plan?.ok && onPick(plan);
  const nums = comandas.map((c) => c.number).join(" + ");
  const tables = [...new Set(comandas.map((c) => c.table))];
  return (
    <BottomSheet
      title={many ? `Mudar a conta ${nums} de mesa` : `Mudar a ${nums} de mesa`}
      subtitle={`hoje ${tables.length > 1 ? `nas mesas ${tables.join(" + ")}` : `na mesa ${tables[0]}`} · ${liveValueText(valueOf(comandas))}`}
      onClose={onClose}
      autoFocus="input"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          pick();
        }}
        className="flex flex-col gap-3 pb-1"
      >
        <label className="flex flex-col gap-1.5 text-sm font-semibold text-primary-gold/85">
          Mesa nova
          <input
            value={value}
            onChange={(e) => setValue(e.target.value.replace(/\D/g, "").slice(0, 3))}
            inputMode="numeric"
            enterKeyHint="go"
            placeholder="Ex.: 12"
            className="h-12 w-full rounded-xl border border-primary-gold/30 bg-primary-black/60 px-3 font-mono text-xl text-primary-gold outline-none placeholder:font-sans placeholder:text-sm placeholder:text-primary-gold/45 focus:border-primary-gold"
          />
        </label>
        <p className={`min-h-5 text-xs ${plan && !plan.ok ? "text-orange-200" : "text-primary-gold/65"}`} aria-live="polite">
          {!plan
            ? many
              ? "As comandas mudam de mesa e continuam na mesma conta."
              : "Ela só muda de mesa: não junta conta com ninguém."
            : !plan.ok
              ? plan.reason
              : `${here ? `${here} ${here === 1 ? "comanda aberta" : "comandas abertas"} na mesa ${n}` : `Mesa ${n} sem comanda aberta`}${plan.after.length ? (many ? " · a conta sai do grupo" : ` · a ${nums} sai da conta junta`) : ""}.`}
        </p>
        <button
          type="submit"
          disabled={!plan?.ok}
          className="flex h-12 cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary-gold px-5 text-base font-bold text-primary-black transition hover:brightness-105 disabled:opacity-50"
        >
          {plan?.ok ? plan.label : "Passar para a mesa"} <LuArrowRight size={16} aria-hidden />
        </button>
      </form>
    </BottomSheet>
  );
}
