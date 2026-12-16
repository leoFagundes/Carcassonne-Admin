"use client";

/**
 * Aba "Ao vivo" (Pedidos): comandas abertas, com número, última mesa, total,
 * tempo aberta, último envio e garçom. Clicar abre os envios e a impressão.
 * Teclado: "/" busca. Na busca: Enter abre a comanda digitada; Ctrl+Enter abre
 * direto o fechamento ("1001,1002" já junta as duas); "m42" (ou "m1,2") abre as
 * Contas da mesa quando há 2+ comandas. Conta junta: "Separar" tira uma comanda.
 * Dentro da comanda, "Fechar conta" abre o fechamento em tela cheia.
 * F9 (de qualquer aba de Pedidos): pergunta o número (aceita o mesmo da busca).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { LuChevronDown, LuClock, LuLayers, LuLayoutGrid, LuLink, LuList, LuLoaderCircle, LuPrinter, LuRadio, LuReceiptText, LuSearch, LuUnlink } from "react-icons/lu";
import { useAlert } from "@/contexts/alertProvider";
import { findSector } from "@/pedidos/config";
import { planGroups } from "@/pedidos/tableContas";
import ContasMesa from "./contasMesa";
import { ordersOnce, saveGroups } from "./contasMesaSave";
import type { Comanda } from "@/pedidos/orders";
import { dayLabel, splitByWorkday } from "@/pedidos/workday";
import { formatBRL } from "@/rental/money";
import type { cancelOrderLine, moveOrderLine, subscribeComandaOrders, subscribeJobs, subscribeOpenComandas } from "@/services/repositories/ComandaRepository";
import type { cancelJob, resendJob } from "@/services/repositories/PrintJobRepository";
import BottomSheet from "../lancar/bottomSheet";
import { ShortcutLayer } from "../lancar/layers";
import ComandaDetail from "./comandaDetail";
import type { MenuPick } from "./fechar/addToBill";
import { useShortcut } from "./shortcuts";
import type { AutoCombo, ClosingRules } from "@/pedidos/closingRules";
import { idleLabel, idleMinutes, isIdle } from "@/pedidos/idle";
import { groupByTable } from "@/pedidos/tables";
import { isFromPreviousDay } from "@/pedidos/workday";
import type { subscribeClosingRules } from "@/services/repositories/ContaRepository";
import CloseBill, { type CloseServices } from "./fechar/closeBill";
import CancelComandaSheet from "./cancelComandaSheet";
import type { ComandaOrder, OrderLine } from "@/pedidos/orders";
import LineActionSheet, { type LineActionMode } from "./lineActionSheet";
import { groupByMesa, pendingChanges, pendingFor, type ContaGroup, type MesaGroup, type PendingConta } from "@/pedidos/pendingConta";
import { cleanLiveQuery, liveMatches, liveTargets, missingNumbers, parseLiveQuery } from "@/pedidos/liveSearch";

/** O que a aba usa do banco (a página passa o de verdade). */
export type LiveServices = {
  subscribeOpenComandas: typeof subscribeOpenComandas;
  subscribeComandaOrders: typeof subscribeComandaOrders;
  subscribeJobs: typeof subscribeJobs;
  resendJob: typeof resendJob;
  cancelJob: typeof cancelJob;
  cancelOrderLine: typeof cancelOrderLine;
  moveOrderLine: typeof moveOrderLine;
  subscribeClosingRules: typeof subscribeClosingRules;
};

type View = "lista" | "mesas";
const VIEW_KEY = "aovivo-visao";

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
  const [lineAction, setLineAction] = useState<{ comanda: Comanda; order: ComandaOrder; line: OrderLine; mode: LineActionMode } | null>(null);
  // Contas impressas, aguardando pagamento (só quem fecha conta)
  const [pendings, setPendings] = useState<PendingConta[]>([]);
  const { addAlert } = useAlert();
  // Contas da mesa (2+ comandas da mesa, ou "Separar em contas" do fechamento)
  const [contasFor, setContasFor] = useState<{ title: string; list: Comanda[]; key: number } | null>(null);
  // Gravou as contas e vai abrir o fechamento de uma: espera a conta junta chegar
  const [awaitOpen, setAwaitOpen] = useState<{ list: Comanda[]; until: number } | null>(null);
  // Separar: conta impressa pede um segundo toque
  const [sepAsk, setSepAsk] = useState<string | null>(null);
  // Mesa separada: imprimir as contas sem abrir o fechamento (grupo imprimindo; "de novo?" pedindo confirmação)
  const [printingMesa, setPrintingMesa] = useState<string | null>(null);
  const [againAsk, setAgainAsk] = useState<string | null>(null);
  const [separating, setSeparating] = useState<string | null>(null);
  const search = useRef<HTMLInputElement>(null);
  const [rules, setRules] = useState<ClosingRules | null>(null);
  const [onlyIdle, setOnlyIdle] = useState(false);
  const [view, setViewState] = useState<View>("lista");
  useEffect(() => {
    // Preferência deste computador (lista ou mesas)
    if (localStorage.getItem(VIEW_KEY) === "mesas") setViewState("mesas");
  }, []);
  const setView = (v: View) => {
    setViewState(v);
    localStorage.setItem(VIEW_KEY, v);
  };
  useEffect(() => services.subscribeClosingRules(setRules, (e) => console.error("Erro ao ler as regras do fechamento:", e)), [services]);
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
  // Comanda que não pediu nada (só paga a entrada): abrir vazia e fechar
  const [askMissing, setAskMissing] = useState<number[]>([]);
  const [askTable, setAskTable] = useState("");
  const [openingEmpty, setOpeningEmpty] = useState(false);
  /** Abriu as comandas vazias: espera chegarem na lista para abrir o fechamento. */
  const [awaitClose, setAwaitClose] = useState<{ text: string; until: number } | null>(null);
  const askTableRef = useRef<HTMLInputElement>(null);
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
  /** Mesa com 2+ comandas: Contas da mesa; com uma, o fechamento dela. */
  const openMesa = (list: Comanda[], tables: number[]) => {
    if (!billing || !list.length) return;
    if (list.length === 1) return openClosing(list);
    setContasFor({ title: tables.length > 1 ? `Contas das mesas ${tables.join(" + ")}` : `Contas da mesa ${tables[0]}`, list, key: Date.now() });
  };
  /** Número sem comanda aberta: mostra a oferta (a mesa vem das outras comandas digitadas, se houver). */
  const offerEmpty = (parsed: ReturnType<typeof parseLiveQuery>, missing: number[]) => {
    const known = parsed.kind === "varias" ? (comandas ?? []).find((c) => parsed.numbers.includes(c.number)) : undefined;
    setAskMissing(missing);
    setAskTable(known ? String(known.table) : "");
    setAskErr(missing.length === 1 ? `A comanda ${missing[0]} não está aberta (não pediu nada).` : `As comandas ${missing.join(", ")} não estão abertas (não pediram nada).`);
    if (!known) setTimeout(() => askTableRef.current?.focus(), 60);
  };
  const closeNumber = () => {
    const parsed = parseLiveQuery(askText);
    const missing = missingNumbers(parsed, comandas ?? []);
    if (missing.length && billing) {
      // Enter de novo: vai para a mesa (ou já abre, se a mesa veio das outras comandas)
      if (askMissing.join() === missing.join()) {
        if (askTable.trim()) return void openEmptyAndClose();
        return askTableRef.current?.focus();
      }
      return offerEmpty(parsed, missing);
    }
    if (parsed.kind === "mesa") {
      const list = liveMatches(parsed, comandas ?? []);
      if (!list.length) return setAskErr(liveTargets(parsed, []).error ?? "");
      setAsking(false);
      return openMesa(list, parsed.tables);
    }
    const { comandas: list, error } = liveTargets(parsed, comandas ?? []);
    if (error) return setAskErr(error);
    setAsking(false);
    openClosing(list);
  };

  async function openEmptyAndClose() {
    if (!billing || openingEmpty || !askMissing.length) return;
    const table = Number(askTable);
    if (!Number.isInteger(table) || table < 1 || table > 999) {
      setAskErr("Informe a mesa (1 a 999).");
      return askTableRef.current?.focus();
    }
    setOpeningEmpty(true);
    try {
      for (const n of askMissing) await billing.services.openEmptyComanda({ number: n, table });
      setAwaitClose({ text: askText, until: Date.now() + 10_000 });
    } catch (e) {
      console.error("Erro ao abrir a comanda sem pedido:", e);
      setAskErr(e instanceof Error && !/permission|insufficient/i.test(e.message) ? e.message : "Não foi possível abrir a comanda. Confira a internet e a permissão de fechar conta.");
    } finally {
      setOpeningEmpty(false);
    }
  }
  // As comandas abertas agora chegaram na lista: abre o fechamento
  useEffect(() => {
    if (!awaitClose) return;
    const { comandas: list, error } = liveTargets(parseLiveQuery(awaitClose.text), comandas ?? []);
    if (!error) {
      setAwaitClose(null);
      setAsking(false);
      setAskMissing([]);
      openClosing(list);
      return;
    }
    const t = setTimeout(() => {
      setAwaitClose(null);
      setAskErr("A comanda abriu, mas demorou para aparecer. Tente fechar de novo.");
    }, Math.max(0, awaitClose.until - Date.now()));
    return () => clearTimeout(t);
    // openClosing muda a cada render; só a lista e a espera importam
  }, [awaitClose, comandas]);

  const query = useMemo(() => parseLiveQuery(q), [q]);
  const idleRule = rules?.idleAlert.enabled ? rules.idleAlert : null;
  const idleCount = useMemo(() => (comandas ?? []).filter((c) => isIdle(c, idleRule, now)).length, [comandas, idleRule, now]);
  const filterIdle = onlyIdle && idleCount > 0;
  const shown = useMemo(() => liveMatches(query, comandas ?? []).filter((c) => !filterIdle || isIdle(c, idleRule, now)), [query, comandas, filterIdle, idleRule, now]);
  const tables = useMemo(() => groupByTable(shown), [shown]);
  /** Da visão por mesas para a comanda, na lista. */
  const showInList = (c: Comanda) => {
    setView("lista");
    setOpenId(c.id);
    requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById(`comanda-${c.id}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" })));
  };
  // Enter na busca: abre a comanda digitada (e rola até ela)
  const openFromSearch = () => {
    const target = query.kind === "uma" ? liveTargets(query, comandas ?? []).comandas[0] : shown.length === 1 ? shown[0] : undefined;
    if (!target) return setSearchErr(shown.length ? "Mais de uma comanda: digite o número inteiro." : liveTargets(query, comandas ?? []).error ?? "");
    setOpenId(target.id);
    requestAnimationFrame(() => document.getElementById(`comanda-${target.id}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  };
  // Ctrl+Enter na busca: fechamento direto
  const closeFromSearch = () => {
    const missing = missingNumbers(query, comandas ?? []);
    if (missing.length && billing) {
      setAskText(cleanLiveQuery(q));
      setAsking(true);
      setQ("");
      offerEmpty(query, missing);
      return;
    }
    if (query.kind === "mesa") {
      const list = liveMatches(query, comandas ?? []);
      if (!list.length) return setSearchErr(liveTargets(query, []).error ?? "");
      setQ("");
      return openMesa(list, query.tables);
    }
    const { comandas: list, error } = liveTargets(query, comandas ?? []);
    if (error) return setSearchErr(error);
    setQ("");
    openClosing(list);
  };

  // Contas da mesa → Abrir: a conta junta gravada chega e o fechamento abre com ela
  useEffect(() => {
    if (!awaitOpen) return;
    const ids = awaitOpen.list.map((c) => c.id);
    const p = pendingFor(pendings, ids[0]);
    const ready = ids.length === 1 ? !p || p.comandaIds.length === 1 : !!p && p.comandaIds.length === ids.length && ids.every((id) => p.comandaIds.includes(id));
    const go = () => {
      setAwaitOpen(null);
      openClosing(awaitOpen.list);
    };
    if (ready) return go();
    const t = setTimeout(go, Math.max(0, awaitOpen.until - Date.now()));
    return () => clearTimeout(t);
    // openClosing muda a cada render; só a espera e as contas importam
  }, [awaitOpen, pendings]);

  useEffect(() => {
    if (!sepAsk) return;
    const t = setTimeout(() => setSepAsk(null), 4000);
    return () => clearTimeout(t);
  }, [sepAsk]);
  useEffect(() => {
    if (!againAsk) return;
    const t = setTimeout(() => setAgainAsk(null), 4000);
    return () => clearTimeout(t);
  }, [againAsk]);

  /** Contas da mesa separada que ainda não saíram no papel (ou mudaram depois). */
  const mesaMissing = (g: MesaGroup<Comanda>) => g.contas.filter((k) => k.pending.printedAt === null || pendingChanges(k.pending, k.comandas).length > 0);
  /** Imprime as contas da mesa separada que faltam; todas já impressas: de novo, com um segundo toque. */
  async function printMesa(g: MesaGroup<Comanda>) {
    if (!billing || !rules || printingMesa) return;
    const missing = mesaMissing(g);
    const again = !missing.length;
    if (again && againAsk !== g.grupo) return setAgainAsk(g.grupo);
    setAgainAsk(null);
    setPrintingMesa(g.grupo);
    try {
      const open = new Map((comandas ?? []).map((x) => [x.id, x]));
      // As comandas de cada conta, todas (a busca pode estar escondendo alguma)
      const groups = g.contas.map((k) => k.pending.comandaIds.filter((id) => open.has(id)));
      const orders = Object.fromEntries(await Promise.all(groups.flat().map(async (id) => [id, await ordersOnce(billing.services.subscribeComandaOrders, id)] as const)));
      const { plans, drop } = planGroups(groups, g.contas.map((k) => k.pending));
      const want = new Set((again ? g.contas : missing).map((k) => k.pending.id));
      const sector = findSector(billing.sectors, rules.billSector) ?? billing.sectors[0] ?? "Bar";
      const r = await saveGroups({ plans, drop, byId: open, orders, rules, combos: billing.combos, byName: billing.myName, sector, print: true, services: billing.services, grupo: g.grupo, reprint: (p) => want.has(p.id) });
      addAlert(
        r.failed.length
          ? `Não foi possível imprimir: ${r.failed.map((x) => `${x.numbers.join("+")} (${x.message})`).join(" · ")}.`
          : r.printed === 1
            ? `1 conta enviada para a impressora (${sector}).`
            : `${r.printed} contas enviadas para a impressora (${sector}).`,
      );
    } catch (e) {
      console.error("Erro ao imprimir as contas da mesa:", e);
      addAlert("Não foi possível imprimir as contas. Confira a internet.");
    } finally {
      setPrintingMesa(null);
    }
  }
  /** Botão "Imprimir as N contas" da mesa separada (Lista e cartão). */
  const printMesaButton = (g: MesaGroup<Comanda>, full = false) => {
    const missing = mesaMissing(g).length;
    const n = g.contas.length;
    const asking = againAsk === g.grupo;
    const text =
      printingMesa === g.grupo
        ? "Imprimindo…"
        : asking
          ? `Imprimir as ${n} de novo?`
          : !missing
            ? "Imprimir de novo"
            : missing === n
              ? `Imprimir as ${n} contas`
              : missing === 1
                ? "Imprimir a que falta"
                : `Imprimir as ${missing} que faltam`;
    return (
      <button
        type="button"
        onClick={() => void printMesa(g)}
        disabled={!!printingMesa || !rules}
        title={missing ? "Imprime de uma vez as contas que ainda não saíram (ou que mudaram)" : "Todas já saíram: toque de novo para imprimir todas outra vez"}
        className={`flex h-9 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-xs font-semibold transition-colors disabled:opacity-50 ${full ? "w-full" : ""} ${
          asking ? "border-orange-300/60 bg-orange-300/15 text-orange-100" : "border-primary-gold/35 text-primary-gold/85 hover:border-primary-gold hover:text-primary-gold"
        }`}
      >
        {printingMesa === g.grupo ? <LuLoaderCircle size={13} className="animate-spin" aria-hidden /> : <LuPrinter size={13} aria-hidden />} {text}
      </button>
    );
  };

  /** Tira uma comanda da conta junta (fica em montagem; com uma só, a conta junta some). */
  async function separate(p: PendingConta, c: Comanda) {
    if (!billing || !rules || separating || p.payments.length) return;
    if (p.printedAt !== null && sepAsk !== c.id) return setSepAsk(c.id);
    setSepAsk(null);
    setSeparating(c.id);
    try {
      const open = new Map((comandas ?? []).map((x) => [x.id, x]));
      const inConta = p.comandaIds.filter((id) => open.has(id));
      const orders = Object.fromEntries(await Promise.all(inConta.map(async (id) => [id, await ordersOnce(billing.services.subscribeComandaOrders, id)] as const)));
      const { plans, drop } = planGroups([inConta.filter((id) => id !== c.id), [c.id]], [p]);
      const sector = findSector(billing.sectors, rules.billSector) ?? billing.sectors[0] ?? "Bar";
      const r = await saveGroups({ plans, drop, byId: open, orders, rules, combos: billing.combos, byName: billing.myName, sector, print: false, services: billing.services,
        // Mesa separada: as duas continuam no grupo (o fechamento abre todas juntas)
        grupo: p.grupo ?? null,
      });
      addAlert(r.failed.length ? "Não foi possível separar. Confira a internet." : `A ${c.number} saiu da conta junta.`);
    } catch (e) {
      console.error("Erro ao separar a comanda:", e);
      addAlert("Não foi possível separar. Confira a internet.");
    } finally {
      setSeparating(null);
    }
  }
  // Comandas de dias anteriores (o gerente fecha no dia seguinte) ficam à parte, no topo
  const byDay = useMemo(() => splitByWorkday(shown, now), [shown, now]);
  const total = (comandas ?? []).reduce((s, c) => s + c.totalCents, 0);

  const row = (c: Comanda, inGroup = false) => {
    const expanded = openId === c.id;
    const pend = pendingFor(pendings, c.id);
    const draft = pend?.printedAt === null;
    const changed = !!pend && pendingChanges(pend, [c]).length > 0;
    const idle = isIdle(c, idleRule, now);
    return (
      <li key={c.id} id={`comanda-${c.id}`} className={`overflow-hidden rounded-xl border ${expanded ? "border-primary-gold/35 bg-secondary-black/60" : idle ? "border-orange-300/30 bg-secondary-black/40" : "border-primary-gold/12 bg-secondary-black/40"}`}>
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
            {((pend && (!inGroup || changed)) || idle) && (
              <span className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                {idle && (
                  <span className="flex items-center gap-1 rounded bg-orange-400/15 px-1.5 py-0.5 font-semibold text-orange-200">
                    <LuClock size={11} aria-hidden /> sem pedido há {idleLabel(idleMinutes(c, now))}
                  </span>
                )}
                {pend && !inGroup && (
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
            onCancel={billing?.canDiscount ? (orders) => setCancelFor({ comanda: c, orders }) : undefined}
            onLineAction={billing ? (order, line, mode) => setLineAction({ comanda: c, order, line, mode }) : undefined}
            lineActions={billing ? { cancel: billing.canDiscount, move: true } : undefined} />
        )}
      </li>
    );
  };

  // Comandas da mesma conta (juntas no fechamento): um contorno em volta, com o fechar da conta toda
  const groupBox = (g: ContaGroup<Comanda>, n?: number) => {
    const p = g.pending;
    const inMesa = n !== undefined;
    const draft = p.printedAt === null;
    const numbers = g.comandas.map((c) => c.number);
    const total = g.comandas.reduce((s, c) => s + c.totalCents, 0);
    return (
      <li key={`conta-${p.id}`}>
        <section
          aria-label={inMesa ? `Conta ${n}: comandas ${numbers.join(", ")}` : `Conta junta das comandas ${numbers.join(", ")}`}
          className={`flex flex-col gap-2 rounded-2xl border-2 border-dashed p-2 ${draft ? "border-sky-300/35 bg-sky-300/[0.03]" : "border-amber-300/40 bg-amber-300/[0.03]"}`}
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-1.5 pt-0.5">
            <span className={`flex items-center gap-1.5 text-sm font-semibold ${draft ? "text-sky-100" : "text-amber-100"}`}>
              {inMesa ? (
                <span className="flex h-6 min-w-6 items-center justify-center rounded-md bg-primary-gold px-1 text-xs font-bold text-primary-black tabular-nums">{n}</span>
              ) : (
                <LuLink size={14} aria-hidden />
              )}
              {inMesa ? `Conta ${n}` : "Conta junta"} · {numbers.join(" + ")}
            </span>
            <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${draft ? "bg-sky-300/15 text-sky-200" : "bg-amber-300/15 text-amber-200"}`}>
              {draft ? "em montagem" : `impressa ${since(p.printedAt, now)} · ${formatBRL(p.printed.totalCents)}`}
            </span>
            <span className="text-xs text-primary-gold/55 tabular-nums">consumo {formatBRL(total)}</span>
            {billing && (
              <button
                type="button"
                onClick={() => openClosing(g.comandas)}
                className={inMesa
                  ? "ml-auto flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-primary-gold/35 px-2.5 text-xs font-semibold text-primary-gold/85 transition-colors hover:border-primary-gold hover:text-primary-gold"
                  : "ml-auto flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-primary-gold px-3 text-xs font-bold text-primary-black transition hover:brightness-105"}
              >
                <LuReceiptText size={14} aria-hidden /> {inMesa ? `Abrir a conta ${n}` : "Fechar conta compartilhada"}
              </button>
            )}
          </div>
          <ul className="flex flex-col gap-2">{g.comandas.map((c) => row(c, true))}</ul>
          {billing && g.comandas.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5 px-1.5 pb-0.5 text-[11px] text-primary-gold/55">
              <span>Separar da conta:</span>
              {g.comandas.map((c) => {
                const asking = sepAsk === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => void separate(p, c)}
                    disabled={!!p.payments.length || !!separating || !rules}
                    title={p.payments.length ? "Tem pagamento lançado: separar no fechamento" : `Tirar a ${c.number} desta conta`}
                    aria-label={`Separar a comanda ${c.number} da conta junta`}
                    className={`flex h-8 cursor-pointer items-center gap-1 rounded-lg border px-2 font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                      asking ? "border-orange-300/60 bg-orange-300/15 text-orange-100" : "border-primary-gold/25 text-primary-gold/75 hover:border-primary-gold/60 hover:text-primary-gold"
                    }`}
                  >
                    <LuUnlink size={12} aria-hidden />
                    {separating === c.id ? "Separando…" : asking ? `Separar a ${c.number}? A conta impressa volta para montagem` : c.number}
                  </button>
                );
              })}
              {p.payments.length > 0 && <span className="text-orange-200/80">tem pagamento lançado: separar no fechamento</span>}
            </div>
          )}
        </section>
      </li>
    );
  };
  // Mesa separada em contas: um contorno da mesa, com cada conta (numerada) dentro
  const mesaBox = (g: MesaGroup<Comanda>) => {
    const all = g.contas.flatMap((k) => k.comandas);
    const tables = [...new Set(all.map((c) => c.table))];
    const total = all.reduce((s, c) => s + c.totalCents, 0);
    return (
      <li key={`mesa-${g.grupo}`}>
        <section
          aria-label={`${tables.length > 1 ? `Mesas ${tables.join(" + ")}` : `Mesa ${tables[0]}`} separada em ${g.contas.length} contas`}
          className="flex flex-col gap-2 rounded-2xl border border-primary-gold/35 bg-primary-gold/[0.03] p-2"
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-1.5 pt-0.5">
            <span className="flex items-center gap-1.5 text-sm font-semibold text-primary-gold">
              <LuLayers size={14} aria-hidden /> {tables.length > 1 ? `Mesas ${tables.join(" + ")}` : `Mesa ${tables[0]}`} · separada em {g.contas.length} contas
            </span>
            <span className="text-xs text-primary-gold/55 tabular-nums">consumo {formatBRL(total)}</span>
            {billing && <span className="ml-auto">{printMesaButton(g)}</span>}
            {billing && (
              <button
                type="button"
                onClick={() => openClosing(all)}
                className="flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-primary-gold px-3 text-xs font-bold text-primary-black transition hover:brightness-105"
              >
                <LuReceiptText size={14} aria-hidden /> Fechar as {g.contas.length} contas
              </button>
            )}
          </div>
          <ul className="flex flex-col gap-2">{g.contas.map((k) => groupBox({ pending: k.pending, comandas: k.comandas }, k.n))}</ul>
        </section>
      </li>
    );
  };
  const rows = (list: Comanda[]) => groupByMesa(list, pendings).map((x) => ("contas" in x ? mesaBox(x) : "pending" in x ? groupBox(x) : row(x)));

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
        {idleCount > 0 && idleRule && (
          <button
            type="button"
            aria-pressed={filterIdle}
            onClick={() => setOnlyIdle((v) => !v)}
            title={filterIdle ? "Mostrar todas" : "Mostrar só as comandas sem pedido novo"}
            className={`flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors ${
              filterIdle ? "border-orange-300 bg-orange-300/20 text-orange-100" : "border-orange-300/40 text-orange-200 hover:border-orange-300/70"
            }`}
          >
            <LuClock size={12} aria-hidden />
            {idleCount} sem pedido há {idleLabel(idleRule.minutes)}+{filterIdle ? " · ver todas" : ""}
          </button>
        )}
        <div role="radiogroup" aria-label="Como mostrar as comandas" className="ml-auto flex h-9 rounded-lg border border-primary-gold/20 bg-primary-black/40 p-0.5">
          {([
            ["lista", "Lista", <LuList key="l" size={14} aria-hidden />],
            ["mesas", "Mesas", <LuLayoutGrid key="m" size={14} aria-hidden />],
          ] as const).map(([v, label, icon]) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={view === v}
              tabIndex={view === v ? 0 : -1}
              onClick={() => setView(v)}
              onKeyDown={(e) => {
                if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
                e.preventDefault();
                const next = view === "lista" ? "mesas" : "lista";
                setView(next);
                (e.currentTarget.parentElement?.querySelector(`[data-v="${next}"]`) as HTMLElement | null)?.focus();
              }}
              data-v={v}
              className={`flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold transition-colors ${
                view === v ? "bg-primary-gold/15 text-primary-gold" : "text-primary-gold/50 hover:text-primary-gold/80"
              }`}
            >
              {icon} {label}
            </button>
          ))}
        </div>
        <label
          className="flex h-10 w-full items-center gap-1.5 rounded-lg border border-primary-gold/20 bg-primary-black/40 px-2.5 focus-within:border-primary-gold/60 sm:h-9 sm:w-auto"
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
            className="min-w-0 flex-1 bg-transparent text-base text-primary-gold outline-none placeholder:text-primary-gold/30 sm:w-44 sm:flex-none sm:text-sm"
          />
          <kbd className="hidden rounded border border-primary-gold/20 px-1 text-[10px] text-primary-gold/40 sm:inline">/</kbd>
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
          {filterIdle ? "Nenhuma comanda parada com essa busca." : q ? `Nenhuma comanda aberta com ${q}.` : "Nenhuma comanda aberta. As comandas aparecem aqui assim que um garçom lança o primeiro pedido."}
        </div>
      )}

      {view === "mesas" && tables.length > 0 && (
        <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3" aria-label="Mesas com comanda aberta">
          {tables.map((t) => {
            const idleHere = t.comandas.filter((c) => isIdle(c, idleRule, now));
            const old = t.comandas.some((c) => isFromPreviousDay(c, now));
            const canJoin = !!billing;
            const parts = groupByMesa(t.comandas, pendings);
            // A mesa toda já separada em contas: o botão abre o Fechar conta com todas
            const separated = parts.length === 1 && "contas" in parts[0] ? parts[0].contas.length : 0;
            return (
              <li
                key={t.table}
                className={`flex flex-col gap-2.5 rounded-2xl border p-3 ${old ? "border-orange-300/40 bg-orange-300/[0.04]" : idleHere.length ? "border-orange-300/30 bg-secondary-black/50" : "border-primary-gold/15 bg-secondary-black/50"}`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="flex items-baseline gap-1.5">
                    <span className="text-[10px] uppercase tracking-widest text-primary-gold/45">mesa</span>
                    <span className="font-mono text-2xl font-bold text-primary-gold tabular-nums">{t.table}</span>
                  </span>
                  <span className="text-right leading-tight">
                    <span className="block text-base font-bold text-primary-gold tabular-nums">{formatBRL(t.totalCents)}</span>
                    <span className="block text-[11px] text-primary-gold/45">
                      {t.comandas.length} {t.comandas.length === 1 ? "comanda" : "comandas"} · último {since(t.lastOrderAt, now)}
                    </span>
                  </span>
                </div>
                <div role="group" className="flex flex-col gap-1.5" aria-label={`Comandas da mesa ${t.table}`}>
                  {parts.map((part) => {
                    const chips = (list: Comanda[]) => list.map((c) => {
                    const pend = pendingFor(pendings, c.id);
                    const idle = isIdle(c, idleRule, now);
                    return (
                      <li key={c.id}>
                        <button
                          type="button"
                          onClick={() => showInList(c)}
                          title={`Ver a comanda ${c.number} na lista`}
                          className={`flex h-10 cursor-pointer items-center gap-2 rounded-lg border px-2.5 text-left transition-colors hover:border-primary-gold/60 ${
                            idle ? "border-orange-300/45" : pend ? (pend.printedAt === null ? "border-sky-300/40" : "border-amber-300/45") : "border-primary-gold/20"
                          }`}
                        >
                          <span className="font-mono text-sm font-bold text-primary-gold tabular-nums">{c.number}</span>
                          <span className="flex flex-col text-[10px] leading-tight text-primary-gold/55">
                            <span className="tabular-nums">{formatBRL(c.totalCents)}</span>
                            {idle ? (
                              <span className="text-orange-200">há {idleLabel(idleMinutes(c, now))}</span>
                            ) : pend ? (
                              <span className={pend.printedAt === null ? "text-sky-200" : "text-amber-200"}>{pend.printedAt === null ? "em montagem" : "conta impressa"}</span>
                            ) : null}
                          </span>
                        </button>
                      </li>
                    );
                    });
                    if ("contas" in part)
                      return (
                        <div key={`mesa-${part.grupo}`} className="flex flex-col gap-1.5 rounded-xl border border-primary-gold/25 bg-primary-gold/[0.03] p-1.5">
                          <span className="flex items-center gap-1.5 px-0.5 text-[11px] font-semibold text-primary-gold/70">
                            <LuLayers size={12} aria-hidden /> Separada em {part.contas.length} contas
                          </span>
                          {part.contas.map((k) => (
                            <div key={k.pending.id} className="flex items-center gap-1.5">
                              <span title={`Conta ${k.n}`} aria-label={`Conta ${k.n}`} className="flex h-7 min-w-7 shrink-0 items-center justify-center rounded-md bg-primary-gold/15 px-1 text-xs font-bold text-primary-gold tabular-nums">
                                {k.n}
                              </span>
                              <ul className={`flex flex-wrap gap-1.5 ${k.comandas.length > 1 ? "rounded-lg border border-dashed border-primary-gold/30 p-1" : ""}`}>{chips(k.comandas)}</ul>
                            </div>
                          ))}
                        </div>
                      );
                    if ("pending" in part)
                      return (
                        <div key={`conta-${part.pending.id}`} className="flex items-center gap-1.5">
                          <LuLink size={13} className="shrink-0 text-primary-gold/50" aria-label="Conta junta" />
                          <ul className="flex flex-wrap gap-1.5 rounded-lg border border-dashed border-primary-gold/30 p-1">{chips(part.comandas)}</ul>
                        </div>
                      );
                    return <ul key={part.id} className="flex flex-wrap gap-1.5">{chips([part])}</ul>;
                  })}
                </div>
                {old && <p className="text-[11px] text-orange-200">Tem comanda de outro dia: fechar antes de lançar de novo.</p>}
                {canJoin && separated > 0 && "contas" in parts[0] && <div className="mt-auto">{printMesaButton(parts[0], true)}</div>}
                {canJoin && (
                  <button
                    type="button"
                    onClick={() => (separated ? openClosing(t.comandas) : openMesa(t.comandas, [t.table]))}
                    className={`${separated ? "" : "mt-auto "}flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-primary-gold/30 text-xs font-semibold text-primary-gold/85 transition-colors hover:border-primary-gold hover:text-primary-gold`}
                  >
                    <LuReceiptText size={13} aria-hidden /> {separated ? `Fechar as ${separated} contas` : t.comandas.length === 1 ? `Fechar a ${t.comandas[0].number}` : `Contas da mesa (${t.comandas.length} comandas)`}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {view === "lista" && byDay.older.map((g) => (
        <section key={g.date} className="flex flex-col gap-2 rounded-2xl border border-orange-300/35 bg-orange-300/[0.04] p-2.5">
          <p className="px-1 text-sm text-orange-200">
            <strong className="capitalize">{dayLabel(g.date)}</strong>: {g.comandas.length === 1 ? "1 comanda ainda aberta" : `${g.comandas.length} comandas ainda abertas`}. O mesmo número não
            recebe pedido até fechar.
          </p>
          <ul className="flex flex-col gap-2">{rows(g.comandas)}</ul>
        </section>
      ))}
      {view === "lista" && byDay.older.length > 0 && byDay.today.length > 0 && <h3 className="px-1 pt-1 text-xs font-semibold uppercase tracking-widest text-primary-gold/50">Hoje</h3>}

      {view === "lista" && <ul className="flex flex-col gap-2">{rows(byDay.today)}</ul>}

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
                setAskMissing([]);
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
            {askMissing.length > 0 && (
              <div className="flex flex-col gap-2 rounded-xl border border-primary-gold/25 bg-primary-gold/[0.05] p-3">
                <p className="text-sm text-primary-gold/85">
                  Fechar {askMissing.length === 1 ? `a ${askMissing[0]}` : `as ${askMissing.join(", ")}`} só com a entrada? {askMissing.length === 1 ? "A comanda abre agora, vazia," : "As comandas abrem agora, vazias,"} e vai direto para o fechamento.
                </p>
                <label className="flex items-center gap-2 text-sm text-primary-gold/75">
                  Mesa
                  <input
                    ref={askTableRef}
                    value={askTable}
                    onChange={(e) => setAskTable(e.target.value.replace(/\D/g, "").slice(0, 3))}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void openEmptyAndClose();
                      }
                    }}
                    inputMode="numeric"
                    placeholder="Ex.: 12"
                    aria-label="Mesa da comanda sem pedido"
                    className="h-11 w-24 rounded-lg border border-primary-gold/30 bg-primary-black/60 px-3 text-center font-mono text-lg font-bold text-primary-gold outline-none focus:border-primary-gold"
                  />
                </label>
                <button
                  type="button"
                  disabled={openingEmpty || !!awaitClose}
                  onClick={() => void openEmptyAndClose()}
                  className="h-12 cursor-pointer rounded-xl bg-primary-gold text-base font-bold text-primary-black hover:brightness-105 disabled:opacity-50"
                >
                  {openingEmpty || awaitClose ? "Abrindo…" : "Abrir só com a entrada e fechar"}
                </button>
              </div>
            )}
            {askMissing.length === 0 && (
              <button type="button" onClick={closeNumber} className="h-12 cursor-pointer rounded-xl bg-primary-gold text-base font-bold text-primary-black hover:brightness-105">
                Abrir o fechamento
              </button>
            )}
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

      {lineAction && billing && (
        <LineActionSheet
          key={`${lineAction.order.id}:${lineAction.line.key}:${lineAction.mode}`}
          {...lineAction}
          open={comandas ?? []}
          sectorOrder={billing.sectors}
          byName={billing.myName}
          services={{ subscribeClosingRules: billing.services.subscribeClosingRules, cancelOrderLine: services.cancelOrderLine, moveOrderLine: services.moveOrderLine }}
          onClose={() => setLineAction(null)}
        />
      )}

      {closingFor && billing && (
        <ShortcutLayer>
        <CloseBill
          first={closingFor}
          alsoJoin={closingJoin}
          pendings={pendings}
          rules={rules}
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

      {contasFor && billing && !closingFor && (
        <ContasMesa
          key={contasFor.key}
          title={contasFor.title}
          start={contasFor.list}
          open={comandas ?? []}
          pendings={pendings}
          rules={rules}
          billing={billing}
          onOpen={(list) => {
            setContasFor(null);
            setAwaitOpen({ list, until: Date.now() + 6000 });
          }}
          onClose={() => setContasFor(null)}
        />
      )}
    </div>
  );
}
