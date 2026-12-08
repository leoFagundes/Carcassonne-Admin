"use client";

/**
 * Aba "Ao vivo" (Pedidos): comandas abertas, com número, última mesa, total,
 * tempo aberta, último envio e garçom. Clicar abre os envios e a impressão.
 * Teclado: "/" busca (Enter abre quando só uma comanda bate); Enter abre/fecha a
 * comanda; dentro dela, "Fechar conta" abre o fechamento em tela cheia.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { LuChevronDown, LuRadio, LuSearch } from "react-icons/lu";
import { useAlert } from "@/contexts/alertProvider";
import type { Comanda } from "@/pedidos/orders";
import { dayLabel, splitByWorkday } from "@/pedidos/workday";
import { formatBRL } from "@/rental/money";
import type { closeComandas, subscribeComandaOrders, subscribeJobs, subscribeOpenComandas } from "@/services/repositories/ComandaRepository";
import type { cancelJob, resendJob } from "@/services/repositories/PrintJobRepository";
import ComandaDetail from "./comandaDetail";
import { useShortcut } from "./shortcuts";
import CloseBill, { type CloseServices } from "./fechar/closeBill";

/** O que a aba usa do banco (a página passa o de verdade). */
export type LiveServices = {
  subscribeOpenComandas: typeof subscribeOpenComandas;
  subscribeComandaOrders: typeof subscribeComandaOrders;
  subscribeJobs: typeof subscribeJobs;
  closeComandas: typeof closeComandas;
  resendJob: typeof resendJob;
  cancelJob: typeof cancelJob;
};

/** "agora", "há 12 min", "há 1 h 05". */
export function since(ms: number | null, now: number): string {
  if (ms === null) return "agora";
  const min = Math.max(0, Math.floor((now - ms) / 60_000));
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  return `há ${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")}`;
}

/** Fechar conta (quem tem pedidos.fechar). */
export type LiveBilling = { services: CloseServices; canDiscount: boolean; sectors: string[]; myName: string };

export default function LiveComandas({ services, canClose, billing, active = true }: { services: LiveServices; canClose: boolean; billing?: LiveBilling; /** Aba aberta (os atalhos só valem nela). */ active?: boolean }) {
  const { addAlert } = useAlert();
  const [comandas, setComandas] = useState<Comanda[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [closingFor, setClosingFor] = useState<Comanda | null>(null);
  const search = useRef<HTMLInputElement>(null);

  useEffect(
    () =>
      services.subscribeOpenComandas(
        (list) => {
          setComandas(list);
          setFailed(false);
        },
        (e) => {
          console.error("Erro ao ler as comandas:", e);
          setFailed(true);
        },
      ),
    [services],
  );
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!confirmClear) return;
    const t = setTimeout(() => setConfirmClear(false), 4000);
    return () => clearTimeout(t);
  }, [confirmClear]);
  // Atalho ("/") vai para a busca
  useShortcut("aovivo.busca", () => search.current?.focus(), active && !closingFor);

  const shown = useMemo(() => {
    const term = q.trim();
    return (comandas ?? []).filter((c) => !term || String(c.number).includes(term) || String(c.table) === term);
  }, [comandas, q]);
  // Comandas de dias anteriores (o gerente fecha no dia seguinte) ficam à parte, no topo
  const byDay = useMemo(() => splitByWorkday(shown, now), [shown, now]);
  const treino = (comandas ?? []).filter((c) => c.treino);
  const total = (comandas ?? []).reduce((s, c) => s + c.totalCents, 0);

  const row = (c: Comanda) => {
    const expanded = openId === c.id;
    return (
      <li key={c.id} className={`overflow-hidden rounded-xl border ${expanded ? "border-primary-gold/35 bg-secondary-black/60" : "border-primary-gold/12 bg-secondary-black/40"}`}>
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setOpenId(expanded ? null : c.id)}
          className="flex w-full cursor-pointer flex-wrap items-center gap-x-3 gap-y-1.5 px-3.5 py-3 text-left sm:flex-nowrap transition-colors hover:bg-primary-gold/[0.04] focus-visible:outline focus-visible:outline-1 focus-visible:outline-primary-gold/60"
        >
          <span className="flex w-16 shrink-0 flex-col leading-none">
            <span className="font-mono text-xl font-bold text-primary-gold tabular-nums">{c.number}</span>
            {c.treino && <span className="mt-1 text-[9px] font-bold uppercase tracking-widest text-sky-300/80">treino</span>}
          </span>
          <span className="flex w-14 shrink-0 flex-col leading-tight">
            <span className="text-[10px] uppercase tracking-wider text-primary-gold/40">mesa</span>
            <span className="text-base font-semibold text-primary-gold/90 tabular-nums">{c.table}</span>
          </span>
          {/* No celular, o andamento vai para a linha de baixo */}
          <span className="order-last flex min-w-0 basis-full flex-col leading-tight sm:order-none sm:flex-1 sm:basis-auto">
            <span className="truncate text-[12px] text-primary-gold/70">
              Último envio {since(c.lastOrderAt, now)}
              {c.lastWaiterName && ` · ${c.lastWaiterName}`}
            </span>
            <span className="truncate text-[11px] text-primary-gold/40">
              Aberta {since(c.openedAt, now)} · {c.itemCount} {c.itemCount === 1 ? "item" : "itens"} · {c.orderCount} {c.orderCount === 1 ? "envio" : "envios"}
            </span>
          </span>
          <span className="ml-auto shrink-0 text-right text-base font-bold text-primary-gold tabular-nums sm:ml-0">{formatBRL(c.totalCents)}</span>
          <LuChevronDown size={15} className={`shrink-0 text-primary-gold/40 transition-transform ${expanded ? "rotate-180" : ""}`} />
        </button>
        {expanded && (
          <ComandaDetail comanda={c} services={services} canClose={canClose} onClosed={() => setOpenId(null)} onCloseBill={billing ? () => setClosingFor(c) : undefined} />
        )}
      </li>
    );
  };

  async function clearTreino() {
    if (!confirmClear) return setConfirmClear(true);
    setClearing(true);
    try {
      const n = await services.closeComandas(treino);
      addAlert(n === 1 ? "1 comanda do treino fechada." : `${n} comandas do treino fechadas.`);
      setOpenId(null);
    } catch (e) {
      console.error("Erro ao limpar o treino:", e);
      addAlert("Não foi possível fechar as comandas do treino.");
    } finally {
      setClearing(false);
      setConfirmClear(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-2 text-sm text-primary-gold/80">
          <LuRadio size={15} className="text-emerald-300" />
          {comandas === null ? "Carregando…" : (
            <>
              <strong className="text-primary-gold">{comandas.length}</strong> {comandas.length === 1 ? "comanda aberta" : "comandas abertas"} ·{" "}
              <strong className="text-primary-gold tabular-nums">{formatBRL(total)}</strong>
            </>
          )}
        </span>
        <label className="ml-auto flex h-9 items-center gap-1.5 rounded-lg border border-primary-gold/20 bg-primary-black/40 px-2.5 focus-within:border-primary-gold/60">
          <LuSearch size={14} className="text-primary-gold/45" />
          <input
            ref={search}
            value={q}
            onChange={(e) => setQ(e.target.value.replace(/\D/g, ""))}
            onKeyDown={(e) => {
              if (e.key === "Escape") setQ("");
              if (e.key === "Enter" && shown.length === 1) setOpenId(shown[0].id);
            }}
            inputMode="numeric"
            placeholder="Comanda ou mesa"
            aria-label="Buscar comanda ou mesa"
            className="w-32 bg-transparent text-sm text-primary-gold outline-none placeholder:text-primary-gold/30"
          />
          <kbd className="rounded border border-primary-gold/20 px-1 text-[10px] text-primary-gold/40">/</kbd>
        </label>
        {canClose && treino.length > 0 && (
          <button
            type="button"
            disabled={clearing}
            onClick={clearTreino}
            className={`h-9 cursor-pointer rounded-lg px-3 text-xs font-semibold transition-colors disabled:opacity-50 ${
              confirmClear ? "bg-invalid-color/15 text-invalid-color" : "border border-sky-400/30 text-sky-200/85 hover:border-sky-300"
            }`}
          >
            {clearing ? "Fechando…" : confirmClear ? `Confirmar: fechar ${treino.length} do treino` : `Limpar treino (${treino.length})`}
          </button>
        )}
      </div>

      {failed && (
        <p className="rounded-xl border border-orange-300/30 px-3 py-2 text-xs text-orange-200">
          Não foi possível ler as comandas. Confira a internet e se as regras do banco foram publicadas.
        </p>
      )}

      {comandas !== null && !shown.length && (
        <div className="rounded-xl border border-dashed border-primary-gold/20 px-4 py-8 text-center text-sm text-primary-gold/50">
          {q ? `Nenhuma comanda aberta com ${q}.` : "Nenhuma comanda aberta. As comandas aparecem aqui assim que um garçom lança o primeiro pedido."}
        </div>
      )}

      {byDay.older.map((g) => (
        <section key={g.date} className="flex flex-col gap-2 rounded-2xl border border-orange-300/35 bg-orange-300/[0.04] p-2.5">
          <p className="px-1 text-sm text-orange-200">
            <strong className="capitalize">{dayLabel(g.date)}</strong>: {g.comandas.length === 1 ? "1 comanda ainda aberta" : `${g.comandas.length} comandas ainda abertas`}. O mesmo número não
            recebe pedido até fechar.
          </p>
          <ul className="flex flex-col gap-2">{g.comandas.map(row)}</ul>
        </section>
      ))}
      {byDay.older.length > 0 && byDay.today.length > 0 && <h3 className="px-1 pt-1 text-xs font-semibold uppercase tracking-widest text-primary-gold/50">Hoje</h3>}

      <ul className="flex flex-col gap-2">
        {byDay.today.map(row)}
      </ul>

      {closingFor && billing && (
        <CloseBill
          first={closingFor}
          openComandas={comandas ?? []}
          sectors={billing.sectors}
          services={billing.services}
          canDiscount={billing.canDiscount}
          myName={billing.myName}
          onClose={() => {
            setClosingFor(null);
            setOpenId(null);
          }}
        />
      )}
    </div>
  );
}
