"use client";

/**
 * Aba "Ao vivo" (Pedidos): comandas abertas, com número, última mesa, total,
 * tempo aberta, último envio e garçom. Clicar abre os envios e a impressão.
 * Teclado: "/" busca. Na busca: Enter abre a comanda digitada; Ctrl+Enter abre
 * direto o fechamento ("1001,1002" já junta as duas; "m42" junta a mesa).
 * Dentro da comanda, "Fechar conta" abre o fechamento em tela cheia.
 * F9 (de qualquer aba de Pedidos): pergunta o número (aceita o mesmo da busca).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { LuChevronDown, LuLink, LuRadio, LuReceiptText, LuSearch } from "react-icons/lu";
import type { Comanda } from "@/pedidos/orders";
import { dayLabel, splitByWorkday } from "@/pedidos/workday";
import { formatBRL } from "@/rental/money";
import type { subscribeComandaOrders, subscribeJobs, subscribeOpenComandas } from "@/services/repositories/ComandaRepository";
import type { cancelJob, resendJob } from "@/services/repositories/PrintJobRepository";
import BottomSheet from "../lancar/bottomSheet";
import { ShortcutLayer } from "../lancar/layers";
import ComandaDetail from "./comandaDetail";
import type { MenuPick } from "./fechar/addToBill";
import { useShortcut } from "./shortcuts";
import type { AutoCombo } from "@/pedidos/closingRules";
import CloseBill, { type CloseServices } from "./fechar/closeBill";
import CancelComandaSheet from "./cancelComandaSheet";
import type { ComandaOrder } from "@/pedidos/orders";
import { groupByConta, pendingChanges, pendingFor, type ContaGroup, type PendingConta } from "@/pedidos/pendingConta";
import { cleanLiveQuery, liveMatches, liveTargets, parseLiveQuery } from "@/pedidos/liveSearch";

/** O que a aba usa do banco (a página passa o de verdade). */
export type LiveServices = {
  subscribeOpenComandas: typeof subscribeOpenComandas;
  subscribeComandaOrders: typeof subscribeComandaOrders;
  subscribeJobs: typeof subscribeJobs;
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
export type LiveBilling = {
  services: CloseServices;
  canDiscount: boolean;
  sectors: string[];
  myName: string;
  combos: AutoCombo[];
  /** Itens do cardápio para pôr na conta no fechamento. */
  menu: MenuPick[];
  codeCategory: Record<number, string>;
  /** Mostra a aba Ao vivo (F9 de outra aba). */
  onShow?: () => void;
};

export default function LiveComandas({ services, billing, active = true }: { services: LiveServices; billing?: LiveBilling; /** Aba aberta (os atalhos só valem nela). */ active?: boolean }) {
  const [comandas, setComandas] = useState<Comanda[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [closingFor, setClosingFor] = useState<Comanda | null>(null);
  // Comandas que o atalho já junta no fechamento (além da primeira)
  const [closingJoin, setClosingJoin] = useState<Comanda[]>([]);
  const [searchErr, setSearchErr] = useState("");
  const [cancelFor, setCancelFor] = useState<{ comanda: Comanda; orders: ComandaOrder[] } | null>(null);
  // Contas impressas, aguardando pagamento (só quem fecha conta)
  const [pendings, setPendings] = useState<PendingConta[]>([]);
  const search = useRef<HTMLInputElement>(null);
  const pendingServices = billing?.services;
  useEffect(() => {
    if (!pendingServices) return;
    return pendingServices.subscribePendingContas(setPendings, (e) => console.error("Erro ao ler as contas impressas:", e));
  }, [pendingServices]);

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
  // Atalho ("/") vai para a busca
  useShortcut("aovivo.busca", () => search.current?.focus(), active && !closingFor);
  // F9: qual comanda fechar (de qualquer aba)
  const [asking, setAsking] = useState(false);
  const [askText, setAskText] = useState("");
  const [askErr, setAskErr] = useState("");
  useShortcut(
    "aovivo.fecharComanda",
    () => {
      billing?.onShow?.();
      setAskText("");
      setAskErr("");
      setAsking(true);
    },
    !!billing && !closingFor,
  );
  /** Abre o fechamento já com estas comandas juntas (a primeira manda). */
  const openClosing = (list: Comanda[]) => {
    if (!billing || !list.length) return;
    setOpenId(list[0].id);
    setClosingJoin(list.slice(1));
    setClosingFor(list[0]);
  };
  const closeNumber = () => {
    const { comandas: list, error } = liveTargets(parseLiveQuery(askText), comandas ?? []);
    if (error) return setAskErr(error);
    setAsking(false);
    openClosing(list);
  };

  const query = useMemo(() => parseLiveQuery(q), [q]);
  const shown = useMemo(() => liveMatches(query, comandas ?? []), [query, comandas]);
  // Enter na busca: abre a comanda digitada (e rola até ela)
  const openFromSearch = () => {
    const target = query.kind === "uma" ? liveTargets(query, comandas ?? []).comandas[0] : shown.length === 1 ? shown[0] : undefined;
    if (!target) return setSearchErr(shown.length ? "Mais de uma comanda: digite o número inteiro." : liveTargets(query, comandas ?? []).error ?? "");
    setOpenId(target.id);
    requestAnimationFrame(() => document.getElementById(`comanda-${target.id}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  };
  // Ctrl+Enter na busca: fechamento direto
  const closeFromSearch = () => {
    const { comandas: list, error } = liveTargets(query, comandas ?? []);
    if (error) return setSearchErr(error);
    setQ("");
    openClosing(list);
  };
  // Comandas de dias anteriores (o gerente fecha no dia seguinte) ficam à parte, no topo
  const byDay = useMemo(() => splitByWorkday(shown, now), [shown, now]);
  const total = (comandas ?? []).reduce((s, c) => s + c.totalCents, 0);

  const row = (c: Comanda, inGroup = false) => {
    const expanded = openId === c.id;
    const pend = pendingFor(pendings, c.id);
    const draft = pend?.printedAt === null;
    const changed = !!pend && pendingChanges(pend, [c]).length > 0;
    return (
      <li key={c.id} id={`comanda-${c.id}`} className={`overflow-hidden rounded-xl border ${expanded ? "border-primary-gold/35 bg-secondary-black/60" : "border-primary-gold/12 bg-secondary-black/40"}`}>
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setOpenId(expanded ? null : c.id)}
          className="flex w-full cursor-pointer flex-wrap items-center gap-x-3 gap-y-1.5 px-3.5 py-3 text-left sm:flex-nowrap transition-colors hover:bg-primary-gold/[0.04] focus-visible:outline focus-visible:outline-1 focus-visible:outline-primary-gold/60"
        >
          <span className="flex w-16 shrink-0 flex-col leading-none">
            <span className="font-mono text-xl font-bold text-primary-gold tabular-nums">{c.number}</span>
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
            {/* No grupo, o cabeçalho já diz da conta; aqui só o que é desta comanda */}
            {pend && (!inGroup || changed) && (
              <span className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                {!inGroup && (
                  <span className={`rounded px-1.5 py-0.5 font-semibold ${draft ? "bg-sky-300/15 text-sky-200" : "bg-amber-300/15 text-amber-200"}`}>
                    {draft ? "Conta em montagem" : `Conta impressa ${since(pend.printedAt, now)}`}
                    {pend.comandaIds.length > 1 ? ` · junto com ${pend.numbers.filter((n) => n !== c.number).join(", ")}` : ""}
                  </span>
                )}
                {changed && <span className="rounded bg-orange-300/15 px-1.5 py-0.5 font-semibold text-orange-200">pedido novo depois</span>}
              </span>
            )}
          </span>
          <span className="ml-auto shrink-0 text-right text-base font-bold text-primary-gold tabular-nums sm:ml-0">{formatBRL(c.totalCents)}</span>
          <LuChevronDown size={15} className={`shrink-0 text-primary-gold/40 transition-transform ${expanded ? "rotate-180" : ""}`} />
        </button>
        {expanded && (
          <ComandaDetail comanda={c} services={services} onCloseBill={billing ? () => openClosing([c]) : undefined}
            onCancel={billing?.canDiscount ? (orders) => setCancelFor({ comanda: c, orders }) : undefined} />
        )}
      </li>
    );
  };

  // Comandas da mesma conta (juntas no fechamento): um contorno em volta, com o fechar da conta toda
  const groupBox = (g: ContaGroup<Comanda>) => {
    const p = g.pending;
    const draft = p.printedAt === null;
    const numbers = g.comandas.map((c) => c.number);
    const total = g.comandas.reduce((s, c) => s + c.totalCents, 0);
    return (
      <li key={`conta-${p.id}`}>
        <section
          aria-label={`Conta junta das comandas ${numbers.join(", ")}`}
          className={`flex flex-col gap-2 rounded-2xl border-2 border-dashed p-2 ${draft ? "border-sky-300/35 bg-sky-300/[0.03]" : "border-amber-300/40 bg-amber-300/[0.03]"}`}
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-1.5 pt-0.5">
            <span className={`flex items-center gap-1.5 text-sm font-semibold ${draft ? "text-sky-100" : "text-amber-100"}`}>
              <LuLink size={14} aria-hidden /> Conta junta · {numbers.join(" + ")}
            </span>
            <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${draft ? "bg-sky-300/15 text-sky-200" : "bg-amber-300/15 text-amber-200"}`}>
              {draft ? "em montagem" : `impressa ${since(p.printedAt, now)} · ${formatBRL(p.printed.totalCents)}`}
            </span>
            <span className="text-xs text-primary-gold/55 tabular-nums">consumo {formatBRL(total)}</span>
            {billing && (
              <button
                type="button"
                onClick={() => openClosing(g.comandas)}
                className="ml-auto flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-primary-gold px-3 text-xs font-bold text-primary-black transition hover:brightness-105"
              >
                <LuReceiptText size={14} aria-hidden /> Fechar conta compartilhada
              </button>
            )}
          </div>
          <ul className="flex flex-col gap-2">{g.comandas.map((c) => row(c, true))}</ul>
        </section>
      </li>
    );
  };
  const rows = (list: Comanda[]) => groupByConta(list, pendings).map((x) => ("pending" in x ? groupBox(x) : row(x)));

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
        <label
          className="ml-auto flex h-9 items-center gap-1.5 rounded-lg border border-primary-gold/20 bg-primary-black/40 px-2.5 focus-within:border-primary-gold/60"
          title={billing ? "Enter abre a comanda. Ctrl+Enter fecha a conta (1001,1002 junta as duas; m42 junta a mesa)." : "Enter abre a comanda."}
        >
          <LuSearch size={14} className="text-primary-gold/45" />
          <input
            ref={search}
            value={q}
            onChange={(e) => {
              setQ(cleanLiveQuery(e.target.value));
              setSearchErr("");
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setQ("");
                setSearchErr("");
              }
              if (e.key !== "Enter") return;
              e.preventDefault();
              if ((e.ctrlKey || e.metaKey) && billing) closeFromSearch();
              else openFromSearch();
            }}
            placeholder={billing ? "Comanda, mesa ou 1001,1002" : "Comanda ou mesa"}
            aria-label="Buscar comanda ou mesa"
            aria-describedby={searchErr ? "aovivo-busca-erro" : undefined}
            aria-invalid={!!searchErr}
            className="w-44 bg-transparent text-sm text-primary-gold outline-none placeholder:text-primary-gold/30"
          />
          <kbd className="rounded border border-primary-gold/20 px-1 text-[10px] text-primary-gold/40">/</kbd>
        </label>
      </div>

      {searchErr && (
        <p id="aovivo-busca-erro" role="alert" className="self-end text-xs text-orange-200">
          {searchErr}
        </p>
      )}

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
          <ul className="flex flex-col gap-2">{rows(g.comandas)}</ul>
        </section>
      ))}
      {byDay.older.length > 0 && byDay.today.length > 0 && <h3 className="px-1 pt-1 text-xs font-semibold uppercase tracking-widest text-primary-gold/50">Hoje</h3>}

      <ul className="flex flex-col gap-2">
        {rows(byDay.today)}
      </ul>

      {asking && (
        <BottomSheet
          title="Fechar a conta"
          subtitle="Número da comanda: 1001,1002 junta as duas; m42 junta a mesa. Enter abre o fechamento."
          onClose={() => setAsking(false)}
          autoFocus="input"
        >
          <div className="flex flex-col gap-2 pb-1">
            <input
              value={askText}
              onChange={(e) => {
                setAskText(cleanLiveQuery(e.target.value));
                setAskErr("");
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  closeNumber();
                }
              }}
              enterKeyHint="go"
              placeholder="Ex.: 1001"
              aria-label="Número da comanda"
              aria-invalid={!!askErr}
              className="h-14 w-full rounded-xl border border-primary-gold/30 bg-primary-black/60 px-4 text-center font-mono text-2xl font-bold text-primary-gold outline-none focus:border-primary-gold"
            />
            {askErr && <p className="text-sm text-orange-200">{askErr}</p>}
            <button type="button" onClick={closeNumber} className="h-12 cursor-pointer rounded-xl bg-primary-gold text-base font-bold text-primary-black hover:brightness-105">
              Abrir o fechamento
            </button>
          </div>
        </BottomSheet>
      )}

      {cancelFor && billing && (
        <CancelComandaSheet
          comanda={cancelFor.comanda}
          orders={cancelFor.orders}
          services={billing.services}
          pending={pendingFor(pendings, cancelFor.comanda.id)}
          byName={billing.myName}
          onDone={() => {
            setCancelFor(null);
            setOpenId(null);
          }}
          onClose={() => setCancelFor(null)}
        />
      )}

      {closingFor && billing && (
        <ShortcutLayer>
        <CloseBill
          first={closingFor}
          alsoJoin={closingJoin}
          pending={pendingFor(pendings, closingFor.id)}
          openComandas={comandas ?? []}
          sectors={billing.sectors}
          services={billing.services}
          canDiscount={billing.canDiscount}
          myName={billing.myName}
          combos={billing.combos}
          menu={billing.menu}
          codeCategory={billing.codeCategory}
          onClose={() => {
            setClosingFor(null);
            setClosingJoin([]);
            setOpenId(null);
          }}
        />
        </ShortcutLayer>
      )}
    </div>
  );
}
