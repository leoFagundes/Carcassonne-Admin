"use client";

/**
 * Aba "Ao vivo" (Pedidos): comandas abertas, com número, última mesa, total,
 * tempo aberta, último envio e garçom. Clicar abre os envios e a impressão.
 * Teclado: "/" busca. Na busca: Enter abre a comanda digitada; Ctrl+Enter abre
 * direto o fechamento ("1001,1002" já junta as duas); "m42" (ou "m1,2") abre as
 * Contas da mesa quando há 2+ comandas. Conta junta: "Separar" tira uma comanda.
 * Dentro da comanda, "Abrir conta" abre o fechamento em tela cheia. M na comanda
 * (ou "Mover para…" dentro dela): juntar com outra conta ou separar, sem arrastar.
 * F9 (de qualquer aba de Pedidos): pergunta o número (aceita o mesmo da busca).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LuArrowRightLeft, LuCake, LuChefHat, LuChevronDown, LuClock, LuLayers, LuLayoutGrid, LuLink, LuList, LuLoaderCircle, LuMap, LuMegaphone, LuPrinter, LuRadio, LuReceiptText, LuSearch, LuTicket, LuUnlink, LuVolume2, LuVolumeX } from "react-icons/lu";
import { FRESH_SHOW_MS, freshComandas } from "@/pedidos/liveFresh";
import { playPrepSound, readMutedHere, unlockPrepSound, watchPrepSound, writeMutedHere } from "./prepSound";
import { useAlert } from "@/contexts/alertProvider";
import { findSector } from "@/pedidos/config";
import { planGroups } from "@/pedidos/tableContas";
import { NEW_GRUPO, scopeCalls, type DragItem, type DropPlan, type Scope, type TableMove } from "@/pedidos/dragContas";
import MoveSheet, { TableSheet } from "./liveMove";
import MesaMoveSheet from "./mesaMoveSheet";
import NoticeSheet from "./noticeSheet";
import HandOutSheet from "./handOutSheet";
import { moveNotice } from "@/pedidos/notice";
import { moveFailText, runMoves, type MesaMovePlan } from "@/pedidos/mesaMove";
import { DragDrop, DragGrip, JoinChoice, LiveDnd, NewContaZone, SeparateZone, dropClass } from "./liveDrag";
import ContasMesa from "./contasMesa";
import { ordersOnce, saveGroups } from "./contasMesaSave";
import type { Comanda } from "@/pedidos/orders";
import { dayLabel, splitByWorkday } from "@/pedidos/workday";
import { formatBRL } from "@/rental/money";
import type { cancelOrderLine, moveOrderLine, openEmptyComanda, setComandaName, setComandaTable, subscribeComandaOrders, subscribeJobs, subscribeOpenComandas, subscribeOrdersSince } from "@/services/repositories/ComandaRepository";
import type { cancelJob, resendJob, sendNotice } from "@/services/repositories/PrintJobRepository";
import BottomSheet from "../lancar/bottomSheet";
import { ShortcutLayer } from "../lancar/layers";
import ComandaDetail from "./comandaDetail";
import PrepBoard from "./prepBoard";
import LoadingSkeleton from "./loadingSkeleton";
import LiveMapView from "./liveMapView";
import type FloorPlanRepository from "@/services/repositories/FloorPlanRepository";
import type { MenuPick } from "./fechar/addToBill";
import { useShortcut } from "./shortcuts";
import type { AutoCombo, ClosingRules } from "@/pedidos/closingRules";
import { idleLabel, idleMinutes, isIdle } from "@/pedidos/idle";
import { coveredEntradas, liveValue, liveValueParts, liveValueText } from "@/pedidos/liveTotal";
import { useComboPassports } from "./useComboPassports";
import { groupByTable, linkTables, onlyShown } from "@/pedidos/tables";
import { isFromPreviousDay } from "@/pedidos/workday";
import type { findContasByNumber, subscribeClosingRules } from "@/services/repositories/ContaRepository";
import type { setPrepMarks, subscribePrepState } from "@/services/repositories/PreparoRepository";
import CloseBill, { type CloseServices } from "./fechar/closeBill";
import CancelComandaSheet from "./cancelComandaSheet";
import type { ComandaOrder, OrderLine } from "@/pedidos/orders";
import LineActionSheet, { type LineActionMode } from "./lineActionSheet";
import MoveAllSheet from "./moveAllSheet";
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
  /** Transferir para número que já fechou hoje: só para avisar. */
  findContasByNumber?: typeof findContasByNumber;
  /** Nome do cliente na comanda (Regras → Nome do cliente). */
  setComandaName: typeof setComandaName;
  /** Mudar a comanda de mesa (arrastar para o cartão da mesa). */
  setComandaTable?: typeof setComandaTable;
  /** Aviso escrito, para a impressora do setor. */
  sendNotice?: typeof sendNotice;
  /** Entregar comandas (Regras → Entrega de comandas). */
  openEmptyComanda?: typeof openEmptyComanda;
  /** Planta do Mapa (padrão: a do banco). */
  floorPlan?: Pick<typeof FloorPlanRepository, "subscribePlan" | "subscribeDay">;
  subscribeClosingRules: typeof subscribeClosingRules;
  /** Tela de preparo: envios do dia e o que já está pronto (igual em todos os aparelhos). */
  subscribeOrdersSince: typeof subscribeOrdersSince;
  subscribePrepState: typeof subscribePrepState;
  setPrepMarks: typeof setPrepMarks;
};

type View = "lista" | "mesas" | "mapa";
const VIEW_KEY = "aovivo-visao";
/** Tela de preparo aberta neste aparelho (tablet da cozinha volta nela ao recarregar). */
const PREP_KEY = "preparo-aberta";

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

export default function LiveComandas({
  services,
  billing,
  sectors = [],
  active = true,
}: {
  services: LiveServices;
  billing?: LiveBilling;
  /** Setores da impressão (filtro da tela de preparo). */
  sectors?: string[];
  /** Aba aberta (os atalhos só valem nela). */ active?: boolean;
}) {
  const [comandas, setComandas] = useState<Comanda[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  // Comanda a mostrar na lista (vinda das Mesas, do Mapa ou da busca): a tela rola até ela
  const [scrollTo, setScrollTo] = useState<{ id: string; focus: boolean } | null>(null);
  useEffect(() => {
    const el = scrollTo && document.getElementById(`comanda-${scrollTo.id}`);
    if (!el) return;
    const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
    const go = () => el.scrollIntoView({ block: "start", behavior });
    if (scrollTo.focus) el.querySelector("button")?.focus({ preventScroll: true });
    go();
    // Os itens chegam depois e a comanda cresce: acompanha até assentar, ou até alguém rolar a tela
    const grow = new ResizeObserver(go);
    grow.observe(el);
    const stop = () => grow.disconnect();
    const timer = setTimeout(stop, 2000);
    const hands = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
    hands.forEach((e) => window.addEventListener(e, stop, { passive: true }));
    return () => {
      stop();
      clearTimeout(timer);
      hands.forEach((e) => window.removeEventListener(e, stop));
    };
  }, [scrollTo]);
  const [now, setNow] = useState(() => Date.now());
  const [closingFor, setClosingFor] = useState<Comanda | null>(null);
  // Comandas que o atalho já junta no fechamento (além da primeira)
  const [closingJoin, setClosingJoin] = useState<Comanda[]>([]);
  const [searchErr, setSearchErr] = useState("");
  const [cancelFor, setCancelFor] = useState<{ comanda: Comanda; orders: ComandaOrder[] } | null>(null);
  const [lineAction, setLineAction] = useState<{ comanda: Comanda; order: ComandaOrder; line: OrderLine; mode: LineActionMode } | null>(null);
  const [moveAllFor, setMoveAllFor] = useState<{ comanda: Comanda; orders: ComandaOrder[] } | null>(null);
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
  const [prepOpen, setPrepOpen] = useState(false);
  useEffect(() => {
    // Preferência deste computador (lista ou mesas)
    const saved = localStorage.getItem(VIEW_KEY);
    if (saved === "mesas" || saved === "mapa") setViewState(saved);
    if (localStorage.getItem(PREP_KEY) === "1") setPrepOpen(true);
  }, []);
  const setPrep = (on: boolean) => {
    setPrepOpen(on);
    if (on) localStorage.setItem(PREP_KEY, "1");
    else localStorage.removeItem(PREP_KEY);
  };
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

  // ── Pedido novo: destaque por alguns segundos e o som da regra ──
  const liveSound = rules?.liveSound ?? "nenhum";
  const [mutedHere, setMutedHere] = useState(false);
  const [soundBlocked, setSoundBlocked] = useState(false);
  /** Comandas que acabaram de receber pedido → até quando ficam destacadas. */
  const [fresh, setFresh] = useState<Record<string, number>>({});
  const [freshSay, setFreshSay] = useState("");
  const seenOrders = useRef<ReturnType<typeof freshComandas>["seen"] | null>(null);
  const soundRef = useRef({ liveSound, mutedHere, prepOpen });
  soundRef.current = { liveSound, mutedHere, prepOpen };
  useEffect(() => setMutedHere(readMutedHere("aovivo")), []);
  // O navegador só toca depois de um toque/tecla na página
  useEffect(() => {
    if (liveSound === "nenhum") return setSoundBlocked(false);
    const stop = watchPrepSound(setSoundBlocked);
    const tap = () => void unlockPrepSound();
    tap();
    window.addEventListener("pointerdown", tap);
    window.addEventListener("keydown", tap);
    return () => {
      stop();
      window.removeEventListener("pointerdown", tap);
      window.removeEventListener("keydown", tap);
    };
  }, [liveSound]);
  useEffect(() => {
    if (!comandas) return;
    const t = Date.now();
    const r = freshComandas(seenOrders.current, comandas, t);
    seenOrders.current = r.seen;
    if (!r.fresh.length) return;
    setFresh((f) => ({ ...f, ...Object.fromEntries(r.fresh.map((id) => [id, t + FRESH_SHOW_MS])) }));
    const names = comandas.filter((c) => r.fresh.includes(c.id)).map((c) => `comanda ${c.number}, mesa ${c.table}`);
    setFreshSay(`Pedido novo: ${names.join("; ")}.`);
    const snd = soundRef.current;
    // A tela de preparo aberta toca o som dela
    if (snd.liveSound !== "nenhum" && !snd.mutedHere && !snd.prepOpen) playPrepSound(snd.liveSound);
  }, [comandas]);
  useEffect(() => {
    const until = Object.values(fresh);
    if (!until.length) return;
    const wait = Math.max(0, Math.min(...until) - Date.now()) + 50;
    const t = setTimeout(() => setFresh((f) => Object.fromEntries(Object.entries(f).filter(([, u]) => u > Date.now()))), wait);
    return () => clearTimeout(t);
  }, [fresh]);
  const toggleMute = () => {
    const next = !mutedHere;
    setMutedHere(next);
    writeMutedHere("aovivo", next);
    if (!next) void unlockPrepSound().then(() => playPrepSound(liveSound));
  };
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
  const mapOn = !!rules?.liveMap;
  /** A visão em uso: com o Mapa desligado nas Regras, quem estava nele vê a Lista. */
  const v: View = view === "mapa" && !mapOn ? "lista" : view;
  const VIEWS = ([
    ["lista", "Lista", <LuList key="l" size={14} aria-hidden />],
    ["mesas", "Mesas", <LuLayoutGrid key="m" size={14} aria-hidden />],
    ...(mapOn ? ([["mapa", "Mapa", <LuMap key="p" size={14} aria-hidden />]] as const) : []),
  ] as const);
  // Mapa: mesa escolhida pela busca (Enter)
  const [mapFocus, setMapFocus] = useState<{ table: number; key: number } | null>(null);
  const isPrinted = useCallback((c: Comanda) => { const p = pendingFor(pendings, c.id); return !!p && p.printedAt !== null; }, [pendings]);
  /** O valor na tela: consumo + entrada (sem a do aniversariante e a que o Passaporte do combo cobre). */
  const combos = useComboPassports(comandas, services.subscribeComandaOrders, !!rules?.entrada.enabled);
  const covered = useMemo(() => coveredEntradas(comandas ?? [], combos, pendings, rules, now), [comandas, combos, pendings, rules, now]);
  const valueOf = useCallback((list: Comanda[]) => liveValue(list, rules, now, covered), [rules, now, covered]);
  const isIdleNow = useCallback((c: Comanda) => isIdle(c, rules?.idleAlert.enabled ? rules.idleAlert : null, now), [rules, now]);
  const isFreshNow = useCallback((c: Comanda) => c.id in fresh, [fresh]);
  const saveName = (c: Comanda) => (rules?.customerName ? (name: string) => services.setComandaName(c.id, name) : undefined);
  const idleRule = rules?.idleAlert.enabled ? rules.idleAlert : null;
  const prepRule = rules?.preparo.enabled ? rules.preparo : null;
  const canNotice = !!services.sendNotice && sectors.length > 0;
  const canHandOut = !!rules?.handOut && !!services.openEmptyComanda && !!billing;
  const idleCount = useMemo(() => (comandas ?? []).filter((c) => isIdle(c, idleRule, now)).length, [comandas, idleRule, now]);
  const filterIdle = onlyIdle && idleCount > 0;
  const shown = useMemo(() => liveMatches(query, comandas ?? []).filter((c) => !filterIdle || isIdle(c, idleRule, now)), [query, comandas, filterIdle, idleRule, now]);
  // Mesas: as ligadas por conta (conta junta ou grupo com comandas de mais de uma mesa) viram um cartão só
  // Os cartões saem de todas as abertas (arrastar a mesa leva todas); a busca só esconde
  const allTables = useMemo(() => linkTables(groupByTable(comandas ?? []), pendings), [comandas, pendings]);
  const tables = useMemo(() => onlyShown(allTables, new Set(shown.map((c) => c.id))), [allTables, shown]);
  /** Da visão por mesas para a comanda, na lista. */
  const showInList = (c: Comanda, focus = true) => {
    setView("lista");
    setOpenId(c.id);
    setScrollTo({ id: c.id, focus });
  };
  // Enter na busca: abre a comanda digitada (e rola até ela)
  const openFromSearch = () => {
    const target = query.kind === "uma" ? liveTargets(query, comandas ?? []).comandas[0] : shown.length === 1 ? shown[0] : undefined;
    if (!target) return setSearchErr(shown.length ? "Mais de uma comanda: digite o número inteiro." : liveTargets(query, comandas ?? []).error ?? "");
    if (v === "mapa") return setMapFocus({ table: target.table, key: Date.now() });
    // O cursor continua na busca, para já digitar a próxima
    showInList(target, false);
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
      if (r.failed.length) addAlert("Não foi possível separar. Confira a internet.");
      else {
        // Desfazer: o arranjo de antes (a conta junta, ou o grupo inteiro)
        const groups = p.grupo
          ? pendings.filter((x) => x.grupo === p.grupo).sort((a, b) => (a.grupoN ?? 0) - (b.grupoN ?? 0)).map((x) => x.comandaIds.filter((id) => open.has(id)))
          : [inConta];
        setUndo({ text: `A ${c.number} saiu da conta junta.`, before: [{ grupo: p.grupo ?? null, groups: groups.filter((g) => g.length > 0) }] });
      }
    } catch (e) {
      console.error("Erro ao separar a comanda:", e);
      addAlert("Não foi possível separar. Confira a internet.");
    } finally {
      setSeparating(null);
    }
  }
  // ── Arrastar: juntar e separar contas (regra em @/pedidos/dragContas) ──
  const [confirmDrop, setConfirmDrop] = useState<Extract<DropPlan, { ok: true }> | null>(null);
  const [moving, setMoving] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [undo, setUndo] = useState<{ text: string; before: Scope[]; tables?: TableMove[] } | null>(null);
  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(null), 8000);
    return () => clearTimeout(t);
  }, [undo]);
  /** Grava um arranjo (contas sem pagamento). `undoTo`: o de antes, para o Desfazer. */
  async function applyScopes(scopes: Scope[], undoTo: Scope[] | null, message: string, tables?: TableMove[]) {
    if (!billing || !rules || moving) return;
    setMoving(true);
    try {
      const open = new Map((comandas ?? []).map((x) => [x.id, x]));
      // Desfazer depois de outra mudança: só as comandas ainda abertas
      // Conta junta que ganhou subconta vira grupo novo
      const gid = Math.random().toString(36).slice(2, 12);
      const live = scopes.map((sc) => ({ grupo: sc.grupo === NEW_GRUPO ? gid : sc.grupo, groups: sc.groups.map((g) => g.filter((id) => open.has(id))).filter((g) => g.length > 0) }));
      const ids = live.flatMap((sc) => sc.groups.flat());
      const orders = Object.fromEntries(await Promise.all(ids.map(async (id) => [id, await ordersOnce(billing.services.subscribeComandaOrders, id)] as const)));
      const { calls, drop } = scopeCalls(live, pendings);
      const sector = findSector(billing.sectors, rules.billSector) ?? billing.sectors[0] ?? "Bar";
      let failed = 0;
      for (const [i, call] of (calls.length ? calls : [{ grupo: null, plans: [] }]).entries()) {
        const r = await saveGroups({ plans: call.plans, drop: i === 0 ? drop : [], byId: open, orders, rules, combos: billing.combos, byName: billing.myName, sector, print: false, services: billing.services, grupo: call.grupo });
        failed += r.failed.length;
      }
      if (failed) addAlert("Não foi possível gravar tudo. Confira a internet.");
      else if (undoTo) setUndo({ text: message, before: undoTo, tables });
      else addAlert("Desfeito.");
    } catch (e) {
      console.error("Erro ao juntar/separar arrastando:", e);
      addAlert("Não foi possível gravar. Confira a internet.");
    } finally {
      setMoving(false);
    }
  }
  /** Muda as comandas de mesa (`back`: cada uma volta para a dela); false se não deu (o aviso já saiu). */
  async function moveTable(list: TableMove[], back = false): Promise<boolean> {
    if (!services.setComandaTable) return false;
    try {
      for (const m of list) await services.setComandaTable(m.id, back ? m.from : m.to);
      return true;
    } catch (e) {
      console.error("Erro ao mudar a mesa:", e);
      addAlert(e instanceof Error && /mesa|fechou/i.test(e.message) ? e.message : "Não foi possível mudar a mesa. Confira a internet.");
      return false;
    }
  }
  /** Grava um plano do arrastar: troca de mesa (se tiver) e depois as contas. */
  async function applyPlan(plan: Extract<DropPlan, { ok: true }>) {
    if (plan.tables) {
      if (moving) return;
      setMoving(true);
      const done = await moveTable(plan.tables);
      setMoving(false);
      if (!done) return;
      if (!plan.after.length) return setUndo({ text: plan.message, before: [], tables: plan.tables });
    }
    await applyScopes(plan.after, plan.before, plan.message, plan.tables);
  }
  /** Desfazer: a mesa volta (se mudou) e depois o arranjo de antes. */
  async function runUndo(u: { before: Scope[]; tables?: TableMove[] }) {
    if (u.tables) {
      setMoving(true);
      const done = await moveTable(u.tables, true);
      setMoving(false);
      if (!done) return;
      if (!u.before.length) return addAlert("Desfeito.");
    }
    await applyScopes(u.before, null, "");
  }
  const [moveFor, setMoveFor] = useState<Comanda | null>(null);
  // A mesa inteira mudou de lugar (Mesas e Mapa): as comandas que vão
  const [mesaMove, setMesaMove] = useState<string[] | null>(null);
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [handOutOpen, setHandOutOpen] = useState(false);
  const canMoveMesa = !!billing && !!services.setComandaTable;
  /** Comanda de outro dia não está mais na mesa: não vai junto. */
  const askMesaMove = (ids: string[]) => {
    const list = (comandas ?? []).filter((c) => ids.includes(c.id) && !isFromPreviousDay(c, Date.now()));
    if (list.length) setMesaMove(list.map((c) => c.id));
    else addAlert("Só tem comanda de outro dia nesta mesa: fechar antes.");
  };
  async function moveMesa(plan: Extract<MesaMovePlan, { ok: true }>, notice: string[]) {
    if (!services.setComandaTable) return;
    setUndo(null);
    const r = await runMoves(plan.moves, services.setComandaTable);
    setMesaMove(null);
    if (r.failed.length) {
      console.error("Erro ao mudar a mesa de lugar:", r.error);
      addAlert(moveFailText(r));
    }
    if (!r.done.length) return;
    setUndo({ text: plan.message, before: [], tables: r.done });
    if (!notice.length || !services.sendNotice) return;
    try {
      await services.sendNotice(moveNotice(plan.from, r.done[0].to, r.done.map((m) => m.number)), notice);
    } catch (e) {
      console.error("Erro ao imprimir o aviso da mudança:", e);
      addAlert("A mesa mudou, mas o aviso não foi para a impressora.");
    }
  }
  // Comanda (ou conta inteira) solta fora das mesas (Mesas): pergunta a mesa nova
  const [tableFor, setTableFor] = useState<string[] | null>(null);
  /** M na comanda (Lista ou ficha de Mesas): Mover para… */
  const moveKey = (c: Comanda) => (e: React.KeyboardEvent) => {
    if (!dragOn || e.ctrlKey || e.altKey || e.metaKey || e.key.toLowerCase() !== "m") return;
    e.preventDefault();
    setMoveFor(c);
  };
  const runPlan = (plan: Extract<DropPlan, { ok: true }>) => {
    setUndo(null);
    // Conta impressa que muda volta para montagem: pergunta antes
    if (plan.printed.length) setConfirmDrop(plan);
    else void applyPlan(plan);
  };
  const onDrop = (_item: DragItem, _target: unknown, plan: Extract<DropPlan, { ok: true }>) => runPlan(plan);
  /** O que acompanha o dedo. */
  const dragOverlay = (item: DragItem) => {
    if (item.kind === "mesa") {
      const ts = item.tables?.length ? item.tables : [item.table];
      const list = (comandas ?? []).filter((c) => ts.includes(c.table));
      return (
        <div className="flex items-baseline gap-2 rounded-xl border-2 border-primary-gold bg-secondary-black px-4 py-2.5">
          <span className="flex items-baseline gap-1 font-mono text-xl font-bold text-primary-gold tabular-nums">
            {ts.length > 1 ? "Mesas" : "Mesa"}
            {ts.map((n, i) => (
              <span key={n} className="flex items-baseline gap-1">
                {i > 0 && <LuLink size={12} className="self-center text-primary-gold/70" aria-hidden />}
                {n}
              </span>
            ))}
          </span>
          <span className="text-xs text-primary-gold/60 tabular-nums">
            {list.length} {list.length === 1 ? "comanda" : "comandas"} · {liveValueText(valueOf(list))}
          </span>
        </div>
      );
    }
    if (item.kind === "conta") {
      const p = pendings.find((x) => x.id === item.pendingId);
      const list = (comandas ?? []).filter((c) => p?.comandaIds.includes(c.id));
      return (
        <div className="flex items-baseline gap-2 rounded-xl border-2 border-primary-gold bg-secondary-black px-4 py-2.5">
          <LuLink size={14} className="self-center text-primary-gold/70" aria-hidden />
          <span className="font-mono text-xl font-bold text-primary-gold tabular-nums">{list.map((c) => c.number).join(" + ")}</span>
          <span className="text-xs text-primary-gold/60 tabular-nums">conta junta · {liveValueText(valueOf(list))}</span>
        </div>
      );
    }
    const c = (comandas ?? []).find((x) => x.id === item.id);
    if (!c) return null;
    return (
      <div className="flex items-baseline gap-2 rounded-xl border-2 border-primary-gold bg-secondary-black px-4 py-2.5">
        <span className="font-mono text-xl font-bold text-primary-gold tabular-nums">{c.number}</span>
        <span className="text-xs text-primary-gold/60 tabular-nums">mesa {c.table} · {liveValueText(valueOf([c]))}</span>
      </div>
    );
  };
  const dragOn = !!billing && !!rules;
  /** "1, 2, 12 e 42". */
  const mesaList = (ts: number[]) => (ts.length > 1 ? `${ts.slice(0, -1).join(", ")} e ${ts[ts.length - 1]}` : String(ts[0]));

  // Comandas de dias anteriores (o gerente fecha no dia seguinte) ficam à parte, no topo
  const byDay = useMemo(() => splitByWorkday(shown, now), [shown, now]);
  const total = valueOf(comandas ?? []);

  const row = (c: Comanda, inGroup = false) => {
    const expanded = openId === c.id;
    const pend = pendingFor(pendings, c.id);
    const draft = pend?.printedAt === null;
    const changed = !!pend && pendingChanges(pend, [c]).length > 0;
    const idle = isIdle(c, idleRule, now);
    const isFresh = c.id in fresh;
    const value = valueOf([c]);
    return (
      <DragDrop key={c.id} item={{ kind: "comanda", id: c.id }} target={{ kind: "comanda", id: c.id }} only={inGroup ? pend?.comandaIds : undefined} dragDisabled={!!pend?.payments.length}>
      {(d) => (
      <li
        ref={d.drop.ref}
        id={`comanda-${c.id}`}
        className={`relative scroll-mt-3 overflow-hidden rounded-xl border ${isFresh ? "live-fresh " : ""}${d.isDragging ? "opacity-40" : ""} ${dropClass(d.drop)} ${expanded ? "border-primary-gold/35 bg-secondary-black/60" : idle ? "border-orange-300/30 bg-secondary-black/40" : "border-primary-gold/12 bg-secondary-black/40"}`}
      >
        <button
          ref={d.ref}
          {...d.handlers}
          type="button"
          aria-expanded={expanded}
          aria-keyshortcuts={dragOn ? "M" : undefined}
          onKeyDown={moveKey(c)}
          onClick={() => setOpenId(expanded ? null : c.id)}
          className={`${d.dragClass} flex w-full cursor-pointer flex-wrap items-center gap-x-3 gap-y-1.5 px-3.5 py-3 text-left sm:flex-nowrap transition-colors hover:bg-primary-gold/[0.04] focus-visible:outline focus-visible:outline-1 focus-visible:outline-primary-gold/60`}
        >
          <span className="flex w-16 shrink-0 flex-col leading-none">
            <span className="flex items-center gap-1 font-mono text-xl font-bold text-primary-gold tabular-nums">
              {c.number}
              {c.aniversariante && <LuCake size={13} className="text-pink-300" aria-label="aniversariante" />}
            </span>
            {c.customerName && <span className="mt-1 truncate text-[11px] font-semibold text-primary-gold/80" title={c.customerName}>{c.customerName}</span>}
          </span>
          <span className="flex w-14 shrink-0 flex-col leading-tight">
            <span className="text-[10px] uppercase tracking-wider text-primary-gold/60">mesa</span>
            <span className="text-base font-semibold text-primary-gold/90 tabular-nums">{c.table}</span>
          </span>
          {/* No celular, o andamento vai para a linha de baixo */}
          <span className="order-last flex min-w-0 basis-full flex-col leading-tight sm:order-none sm:flex-1 sm:basis-auto">
            <span className="truncate text-[12px] text-primary-gold/70">
              {c.orderCount === 0 ? "Sem pedido ainda" : `Último envio ${since(c.lastOrderAt, now)}${c.lastWaiterName ? ` · ${c.lastWaiterName}` : ""}`}
            </span>
            <span className="truncate text-[11px] text-primary-gold/60">
              {c.orderCount === 0
                ? `Entregue ${since(c.openedAt, now)}${c.openedByName ? ` · ${c.openedByName}` : ""}`
                : `Aberta ${since(c.openedAt, now)} · ${c.itemCount} ${c.itemCount === 1 ? "item" : "itens"} · ${c.orderCount} ${c.orderCount === 1 ? "envio" : "envios"}`}
            </span>
            {/* No grupo, o cabeçalho já diz da conta; aqui só o que é desta comanda */}
            {((pend && (!inGroup || changed)) || idle || isFresh) && (
              <span className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                {isFresh && (
                  <span className="live-fresh-chip flex items-center gap-1 rounded bg-emerald-400/15 px-1.5 py-0.5 font-semibold text-emerald-200">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" aria-hidden /> Chegou pedido
                  </span>
                )}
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
          <span className="ml-auto flex shrink-0 flex-col items-end leading-tight sm:ml-0">
            <span className="text-base font-bold text-primary-gold tabular-nums">{formatBRL(value.cents)}</span>
            {value.kind && (
              <span className="max-w-20 text-right text-[11px] text-primary-gold/60 tabular-nums sm:max-w-none">
                {/* No celular não cabem as duas partes ao lado do número */}
                {value.kind === "soma" && <span className="sm:hidden">com entrada</span>}
                <span className={value.kind === "soma" ? "max-sm:hidden" : ""}>{liveValueParts(value)}</span>
              </span>
            )}
          </span>
          <LuChevronDown size={15} className={`shrink-0 text-primary-gold/60 transition-transform ${expanded ? "rotate-180" : ""}`} />
        </button>
        {expanded && (
          <ComandaDetail comanda={c} services={services} onCloseBill={billing ? () => openClosing([c]) : undefined}
            onCancel={billing?.canDiscount ? (orders) => setCancelFor({ comanda: c, orders }) : undefined}
            onLineAction={billing ? (order, line, mode) => setLineAction({ comanda: c, order, line, mode }) : undefined}
            lineActions={billing ? { cancel: billing.canDiscount, move: true } : undefined}
            onMove={dragOn ? () => setMoveFor(c) : undefined} onSaveName={saveName(c)}
            onMoveAll={billing ? (orders) => setMoveAllFor({ comanda: c, orders }) : undefined} />
        )}
      </li>
      )}
      </DragDrop>
    );
  };

  /** Organizar: qual comanda paga com qual, sem arrastar (as Contas da mesa, com as comandas do grupo). */
  const organizeButton = (list: Comanda[]) =>
    billing && (
      <button
        type="button"
        onClick={() => openMesa(list, [...new Set(list.map((c) => c.table))])}
        title="Escolher quais comandas pagam juntas, separar em contas ou pôr outra comanda no grupo"
        className="flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-primary-gold/35 px-3 text-xs font-semibold text-primary-gold/85 transition-colors hover:border-primary-gold hover:text-primary-gold"
      >
        <LuLayers size={13} aria-hidden /> Organizar
      </button>
    );

  // Comandas da mesma conta (juntas no fechamento): um contorno em volta, com o fechar da conta toda
  const groupBox = (g: ContaGroup<Comanda>, n?: number) => {
    const p = g.pending;
    const inMesa = n !== undefined;
    const draft = p.printedAt === null;
    const numbers = g.comandas.map((c) => c.number);
    const total = valueOf(g.comandas);
    return (
      <DragDrop key={`conta-${p.id}`} item={g.comandas.length > 1 ? { kind: "conta", pendingId: p.id } : undefined} target={{ kind: "conta", pendingId: p.id }} dragDisabled={!!p.payments.length}>
      {(d) => (
      <li ref={d.drop.ref} className={`relative rounded-2xl ${d.isDragging ? "opacity-40" : ""}`}>
        <section
          aria-label={inMesa ? `Conta ${n}: comandas ${numbers.join(", ")}` : `Conta junta das comandas ${numbers.join(", ")}`}
          className={`relative flex flex-col gap-2 rounded-2xl border-2 border-dashed p-2 ${dropClass(d.drop)} ${draft ? "border-sky-300/35 bg-sky-300/[0.03]" : "border-amber-300/40 bg-amber-300/[0.03]"}`}
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-1.5 pt-0.5">
            <span
              ref={d.ref}
              {...d.handlers}
              title={d.handlers ? "Segure aqui para mover as comandas juntas" : undefined}
              className={`${d.dragClass} flex items-center gap-1.5 rounded-md text-sm font-semibold ${d.handlers ? "cursor-grab" : ""} ${draft ? "text-sky-100" : "text-amber-100"}`}
            >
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
            <span className="text-xs text-primary-gold/70 tabular-nums">{liveValueText(total)}</span>
            <span className="ml-auto flex flex-wrap items-center gap-1.5">
            {!inMesa && organizeButton(g.comandas)}
            {billing && (
              <button
                type="button"
                onClick={() => openClosing(g.comandas)}
                className={inMesa
                  ? "flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-primary-gold/35 px-2.5 text-xs font-semibold text-primary-gold/85 transition-colors hover:border-primary-gold hover:text-primary-gold"
                  : "flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-primary-gold px-3 text-xs font-bold text-primary-black transition hover:brightness-105"}
              >
                <LuReceiptText size={14} aria-hidden /> {inMesa ? `Abrir a conta ${n}` : "Abrir conta compartilhada"}
              </button>
            )}
            </span>
          </div>
          <ul className="flex flex-col gap-2">{g.comandas.map((c) => row(c, true))}</ul>
          {dragOn && !inMesa && <NewContaZone target={{ kind: "sub", pendingId: p.id }} from={p.comandaIds} />}
          {billing && g.comandas.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5 px-1.5 pb-0.5 text-[11px] text-primary-gold/70">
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
          <JoinChoice pendingId={p.id} ids={p.comandaIds} name={`Conta ${n}`} joinOnly={inMesa} />
        </section>
      </li>
      )}
      </DragDrop>
    );
  };
  // Mesa separada em contas: um contorno da mesa, com cada conta (numerada) dentro
  const mesaBox = (g: MesaGroup<Comanda>) => {
    const all = g.contas.flatMap((k) => k.comandas);
    const tables = [...new Set(all.map((c) => c.table))].sort((a, b) => a - b);
    const total = valueOf(all);
    return (
      <DragDrop key={`mesa-${g.grupo}`} target={{ kind: "nova", grupo: g.grupo }}>
      {(d) => (
      <li ref={d.drop.ref} className="rounded-2xl">
        <section
          aria-label={`Grupo ${tables.length > 1 ? `das mesas ${tables.join(" + ")}` : `da mesa ${tables[0]}`}: ${g.contas.length} contas`}
          className={`flex flex-col gap-2 rounded-2xl border border-primary-gold/35 bg-primary-gold/[0.03] p-2 ${d.drop.isOver ? dropClass(d.drop) : ""}`}
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-1.5 pt-0.5">
            <span className="flex items-center gap-1.5 text-sm font-semibold text-primary-gold">
              <LuLayers size={14} aria-hidden /> Grupo · {tables.length > 1 ? `mesas ${tables.join(" + ")}` : `mesa ${tables[0]}`} · {g.contas.length} contas
            </span>
            <span className="text-xs text-primary-gold/70 tabular-nums">{liveValueText(total)}</span>
            <span className="ml-auto flex flex-wrap items-center gap-1.5">
            {organizeButton(all)}
            {billing && printMesaButton(g)}
            {billing && (
              <button
                type="button"
                onClick={() => openClosing(all)}
                className="flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-primary-gold px-3 text-xs font-bold text-primary-black transition hover:brightness-105"
              >
                <LuReceiptText size={14} aria-hidden /> Abrir as {g.contas.length} contas
              </button>
            )}
            </span>
          </div>
          <ul className="flex flex-col gap-2">{g.contas.map((k) => groupBox({ pending: k.pending, comandas: k.comandas }, k.n))}</ul>
          {dragOn && <NewContaZone target={{ kind: "nova", grupo: g.grupo }} />}
        </section>
      </li>
      )}
      </DragDrop>
    );
  };
  const rows = (list: Comanda[]) => groupByMesa(list, pendings).map((x) => ("contas" in x ? mesaBox(x) : "pending" in x ? groupBox(x) : row(x)));

  return (
    <div className="flex flex-col gap-3">
      <p className="sr-only" aria-live="polite">{active ? freshSay : ""}</p>
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-2 text-sm text-primary-gold/80">
          <LuRadio size={15} className="shrink-0 text-emerald-300" />
          {comandas === null ? "Carregando…" : (
            <span>
              <strong className="text-primary-gold">{comandas.length}</strong> {comandas.length === 1 ? "comanda aberta" : "comandas abertas"} ·{" "}
              <strong className="text-primary-gold tabular-nums" title={liveValueParts(total) || undefined}>{formatBRL(total.cents)}</strong>
              {total.kind === "entrada" ? " de entrada" : total.kind === "soma" ? " com entrada" : ""}
            </span>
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
        {liveSound !== "nenhum" &&
          (soundBlocked && !mutedHere ? (
            <button
              type="button"
              onClick={() => void unlockPrepSound()}
              className="ml-auto flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-amber-300/40 bg-amber-300/10 px-3 text-xs font-semibold text-amber-100 hover:bg-amber-300/15"
            >
              <LuVolume2 size={14} aria-hidden /> Toque para ligar o som
            </button>
          ) : (
            <button
              type="button"
              aria-pressed={mutedHere}
              onClick={toggleMute}
              title={mutedHere ? "Sem som neste computador. Toque para voltar a tocar quando chega pedido." : "Toca quando chega pedido. Toque para silenciar só neste computador."}
              className={`ml-auto flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                mutedHere ? "border-orange-300/40 text-orange-200 hover:border-orange-300/70" : "border-primary-gold/20 bg-primary-black/40 text-primary-gold/80 hover:border-primary-gold/50 hover:text-primary-gold"
              }`}
            >
              {mutedHere ? <LuVolumeX size={14} aria-hidden /> : <LuVolume2 size={14} aria-hidden />}
              {mutedHere ? "Mudo aqui" : "Som"}
            </button>
          ))}
        {canHandOut && (
          <button
            type="button"
            onClick={() => setHandOutOpen(true)}
            title="Entregar comandas: a mesa e os números, antes do primeiro pedido"
            className={`${liveSound !== "nenhum" ? "" : "ml-auto "}flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-primary-gold/20 bg-primary-black/40 px-3 text-xs font-semibold text-primary-gold/80 transition-colors hover:border-primary-gold/50 hover:text-primary-gold`}
          >
            <LuTicket size={14} aria-hidden /> Entregar
          </button>
        )}
        {canNotice && (
          <button
            type="button"
            onClick={() => setNoticeOpen(true)}
            aria-label="Imprimir aviso"
            title="Imprimir aviso: um texto para a cozinha ou o bar"
            className={`${liveSound !== "nenhum" || canHandOut ? "" : "ml-auto "}flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-primary-gold/20 bg-primary-black/40 text-primary-gold/80 transition-colors hover:border-primary-gold/50 hover:text-primary-gold`}
          >
            <LuMegaphone size={15} aria-hidden />
          </button>
        )}
        {prepRule && (
          <button
            type="button"
            onClick={() => setPrep(true)}
            title="Tela de preparo: os pedidos como comandas, para o bar ou a cozinha"
            className={`${liveSound !== "nenhum" || canHandOut || canNotice ? "" : "ml-auto "}flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-primary-gold/20 bg-primary-black/40 px-3 text-xs font-semibold text-primary-gold/80 transition-colors hover:border-primary-gold/50 hover:text-primary-gold`}
          >
            <LuChefHat size={14} aria-hidden /> Preparo
          </button>
        )}
        <div role="radiogroup" aria-label="Como mostrar as comandas" className={`${prepRule || canHandOut || canNotice || liveSound !== "nenhum" ? "" : "ml-auto "}flex h-9 rounded-lg border border-primary-gold/20 bg-primary-black/40 p-0.5`}>
          {VIEWS.map(([id, label, icon]) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={v === id}
              tabIndex={v === id ? 0 : -1}
              onClick={() => setView(id)}
              onKeyDown={(e) => {
                if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
                e.preventDefault();
                const i = VIEWS.findIndex((x) => x[0] === v);
                const next = VIEWS[(i + (e.key === "ArrowRight" ? 1 : VIEWS.length - 1)) % VIEWS.length][0];
                setView(next);
                (e.currentTarget.parentElement?.querySelector(`[data-v="${next}"]`) as HTMLElement | null)?.focus();
              }}
              data-v={id}
              className={`flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold transition-colors ${
                v === id ? "bg-primary-gold/15 text-primary-gold" : "text-primary-gold/65 hover:text-primary-gold/80"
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
          <LuSearch size={14} className="text-primary-gold/60" />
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
            className="min-w-0 flex-1 bg-transparent text-base text-primary-gold outline-none placeholder:text-primary-gold/45 sm:w-52 sm:flex-none sm:text-sm"
          />
          <kbd className="hidden rounded border border-primary-gold/20 px-1 text-[10px] text-primary-gold/60 sm:inline">/</kbd>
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

      {comandas === null && !failed && <LoadingSkeleton kind={v === "lista" ? "linhas" : "cartoes"} count={v === "lista" ? 4 : 3} label="Carregando as comandas…" />}

      {comandas !== null && !shown.length && v !== "mapa" && (
        <div className="rounded-xl border border-dashed border-primary-gold/20 px-4 py-8 text-center text-sm text-primary-gold/65">
          {filterIdle ? "Nenhuma comanda parada com essa busca." : q ? `Nenhuma comanda aberta com ${q}.` : "Nenhuma comanda aberta. As comandas aparecem aqui assim que um garçom lança o primeiro pedido."}
        </div>
      )}

      <LiveDnd
        enabled={dragOn && !moving}
        open={comandas ?? []}
        pendings={pendings}
        overlay={dragOverlay}
        onDrop={onDrop}
        onDragging={setDragging}
        outside={
          v === "mesas" && services.setComandaTable
            ? {
                label: "Solte fora das mesas para mudar de mesa",
                onDrop: (it) => {
                  const p = it.kind === "conta" ? pendings.find((x) => x.id === it.pendingId) : pendingFor(pendings, it.id);
                  const ids = it.kind === "conta" ? (p?.comandaIds ?? []) : [it.id];
                  if (!p?.payments.length && (comandas ?? []).some((x) => ids.includes(x.id))) setTableFor(ids);
                },
              }
            : null
        }
      >
      {v === "mesas" && tables.length > 0 && (
        <ul className="grid grid-flow-row-dense grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3" aria-label="Mesas com comanda aberta">
          {tables.map((t) => {
            const idleHere = t.comandas.filter((c) => isIdle(c, idleRule, now));
            const freshHere = t.comandas.some((c) => c.id in fresh);
            const old = t.comandas.some((c) => isFromPreviousDay(c, now));
            const canJoin = !!billing;
            const parts = groupByMesa(t.comandas, pendings);
            // A mesa toda já separada em contas: o botão abre o Fechar conta com todas
            const separated = parts.length === 1 && "contas" in parts[0] ? parts[0].contas.length : 0;
            const joined = t.tables.length > 1;
            const tValue = valueOf(t.comandas);
            // Comanda só entregue não conta como pedido
            const ordered = t.comandas.filter((c) => c.orderCount > 0);
            const mesaRef = { kind: "mesa" as const, table: t.table, ids: t.allIds, ...(joined ? { tables: t.tables } : {}) };
            return (
              <DragDrop key={`${t.tables.join("+")}:${t.allIds[0]}`} item={mesaRef} target={mesaRef}>
              {(dm) => (
              <li
                ref={dm.drop.ref}
                className={`relative flex flex-col ${joined ? "sm:col-span-2" : ""} ${freshHere ? "live-fresh " : ""}gap-2.5 rounded-2xl border p-3 ${dm.isDragging ? "opacity-40" : ""} ${dropClass(dm.drop)} ${old ? "border-orange-300/40 bg-orange-300/[0.04]" : idleHere.length ? "border-orange-300/30 bg-secondary-black/50" : joined ? "border-primary-gold/50 bg-primary-gold/[0.05] ring-4 ring-primary-gold/[0.07]" : "border-primary-gold/15 bg-secondary-black/50"}`}
              >
                {/* Segurar o topo do cartão arrasta a mesa inteira */}
                <div ref={dm.ref} {...dm.handlers} title={dragOn ? `Segure e arraste para juntar ${joined ? "estas mesas" : "esta mesa"} com outra` : undefined} className={`${dm.dragClass} ${dragOn ? "cursor-grab active:cursor-grabbing" : ""} flex items-center justify-between gap-2`}>
                  <span className="flex items-baseline gap-1.5">
                    {dragOn && <span className="self-center"><DragGrip label="Arrastar a mesa" /></span>}
                    <span className="text-[10px] uppercase tracking-widest text-primary-gold/60">{joined ? "mesas" : "mesa"}</span>
                    {joined ? (
                      <span className="flex items-baseline gap-1 font-mono text-2xl font-bold text-primary-gold tabular-nums" aria-label={`Mesas ${mesaList(t.tables)}`}>
                        {t.tables.map((n, i) => (
                          <span key={n} className="flex items-baseline gap-1">
                            {i > 0 && <LuLink size={13} className="self-center text-primary-gold/70" aria-hidden />}
                            {n}
                          </span>
                        ))}
                      </span>
                    ) : (
                      <span className="font-mono text-2xl font-bold text-primary-gold tabular-nums">{t.table}</span>
                    )}
                  </span>
                  <span className="text-right leading-tight">
                    <span className="block text-base font-bold whitespace-nowrap text-primary-gold tabular-nums">
                      {(tValue.kind === "entrada" || tValue.kind === "soma") && <span className="mr-1 text-[11px] font-normal text-primary-gold/60">{tValue.kind === "soma" ? "com entrada" : "entrada"}</span>}
                      {formatBRL(tValue.cents)}
                    </span>
                    <span className="block text-[11px] text-primary-gold/60">
                      <span className="whitespace-nowrap">
                        {t.comandas.length} {t.comandas.length === 1 ? "comanda" : "comandas"} ·
                      </span>{" "}
                      <span className="whitespace-nowrap">{ordered.length ? `último ${since(Math.max(...ordered.map((c) => c.lastOrderAt ?? now)), now)}` : "sem pedido ainda"}</span>
                    </span>
                  </span>
                </div>
                {joined && (
                  <span className="flex w-fit items-center gap-1.5 rounded-full border border-primary-gold/35 bg-primary-gold/10 px-2.5 py-0.5 text-[11px] font-semibold text-primary-gold">
                    <LuLink size={11} aria-hidden /> Mesas juntas{separated ? ` · ${separated} contas` : ""}
                  </span>
                )}
                <div role="group" className="flex flex-col gap-1.5" aria-label={joined ? `Comandas das mesas ${mesaList(t.tables)}` : `Comandas da mesa ${t.table}`}>
                  {parts.reduce<(Exclude<(typeof parts)[number], Comanda> | { solos: Comanda[] })[]>((acc, p) => {
                    // Comandas soltas seguidas ficam lado a lado (duas por linha quando cabe)
                    if (!("id" in p)) acc.push(p);
                    else if (acc.length && "solos" in acc[acc.length - 1]) (acc[acc.length - 1] as { solos: Comanda[] }).solos.push(p);
                    else acc.push({ solos: [p] });
                    return acc;
                  }, []).map((part) => {
                    // Fichas da mesma largura (as da conta junta ficam alinhadas, uma embaixo da outra)
                    const chips = (list: Comanda[], boxed = false) => list.map((c) => {
                    const pend = pendingFor(pendings, c.id);
                    const idle = isIdle(c, idleRule, now);
                    // Numa conta com outras (mesmo de outra mesa): o separar fica colado à direita da ficha (como na Lista)
                    const canSep = !!billing && !!pend && (comandas ?? []).some((x) => x.id !== c.id && pend.comandaIds.includes(x.id));
                    const asking = sepAsk === c.id;
                    const value = valueOf([c]);
                    return (
                      <DragDrop key={c.id} item={{ kind: "comanda", id: c.id }} target={{ kind: "comanda", id: c.id }} only={boxed ? pend?.comandaIds : undefined} dragDisabled={!!pend?.payments.length}>
                      {(d) => (
                      <li ref={d.drop.ref} className={`relative flex min-w-0 max-w-full flex-auto rounded-lg ${d.isDragging ? "opacity-40" : ""} ${dropClass(d.drop)}`}>
                        <button
                          ref={d.ref}
                          {...d.handlers}
                          type="button"
                          onClick={() => showInList(c)}
                          onKeyDown={moveKey(c)}
                          aria-keyshortcuts={dragOn ? "M" : undefined}
                          title={`Ver a comanda ${c.number} na lista${dragOn ? " · M: mover para outra conta" : ""}`}
                          className={`${d.dragClass} flex h-10 min-w-0 flex-auto cursor-pointer items-center gap-2 border px-2.5 text-left transition-colors hover:border-primary-gold/60 ${canSep ? "rounded-l-lg" : "rounded-lg"} ${
                            c.id in fresh ? "border-emerald-300/70 bg-emerald-400/10" : idle ? "border-orange-300/45" : pend ? (pend.printedAt === null ? "border-sky-300/40" : "border-amber-300/45") : "border-primary-gold/20"
                          }`}
                        >
                          <span className="flex shrink-0 items-center gap-1 font-mono text-sm font-bold text-primary-gold tabular-nums">
                            {c.number}
                            {c.aniversariante && <LuCake size={12} className="text-pink-300" aria-label="aniversariante" />}
                          </span>
                          {/* Nunca quebra linha: a ficha que não cabe vai inteira para a linha de baixo */}
                          <span className="ml-auto flex min-w-0 flex-col items-end text-right text-[10px] leading-tight text-primary-gold/70 [&>span]:max-w-full [&>span]:truncate">
                            <span className="tabular-nums" title={liveValueParts(value) || undefined}>
                              {joined && <span className="font-semibold text-primary-gold/80">mesa {c.table} · </span>}
                              {value.kind === "entrada" && "entrada "}
                              {formatBRL(value.cents)}
                            </span>
                            {idle ? (
                              <span className="text-orange-200">há {idleLabel(idleMinutes(c, now))}</span>
                            ) : pend ? (
                              <span className={pend.printedAt === null ? "text-sky-200" : "text-amber-200"}>{pend.printedAt === null ? "em montagem" : "conta impressa"}</span>
                            ) : null}
                          </span>
                        </button>
                        {canSep && pend && (
                          <button
                            type="button"
                            onClick={() => void separate(pend, c)}
                            disabled={!!pend.payments.length || !!separating || !rules}
                            title={pend.payments.length ? "Tem pagamento lançado: separar no fechamento" : asking ? "A conta impressa volta para montagem. Toque de novo para separar" : `Tirar a ${c.number} desta conta`}
                            aria-label={asking ? `Separar a comanda ${c.number}? A conta impressa volta para montagem` : `Separar a comanda ${c.number} da conta`}
                            className={`-ml-px flex h-10 shrink-0 cursor-pointer items-center justify-center gap-1 rounded-r-lg border px-2 text-[11px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                              asking
                                ? "border-orange-300/60 bg-orange-300/15 text-orange-100"
                                : `${idle ? "border-orange-300/45" : pend.printedAt === null ? "border-sky-300/40" : "border-amber-300/45"} text-primary-gold/60 hover:bg-primary-gold/10 hover:text-primary-gold`
                            }`}
                          >
                            {separating === c.id ? <LuLoaderCircle size={13} className="animate-spin" aria-hidden /> : <LuUnlink size={13} aria-hidden />}
                            {asking && "Separar?"}
                          </button>
                        )}
                        {asking && (
                          <span className="pointer-events-none absolute left-0 top-full z-10 mt-1 whitespace-nowrap rounded-md bg-orange-300/20 px-1.5 py-0.5 text-[10px] font-semibold text-orange-100 backdrop-blur-md">
                            A conta impressa volta para montagem
                          </span>
                        )}
                      </li>
                      )}
                      </DragDrop>
                    );
                    });
                    if ("contas" in part)
                      return (
                        <DragDrop key={`mesa-${part.grupo}`} target={{ kind: "nova", grupo: part.grupo }}>
                        {(dg) => (
                        <div ref={dg.drop.ref} className={`flex flex-col gap-1.5 rounded-xl border border-primary-gold/25 bg-primary-gold/[0.03] p-1.5 ${dg.drop.isOver ? dropClass(dg.drop) : ""}`}>
                          <span className="flex items-center gap-1.5 px-0.5 text-[11px] font-semibold text-primary-gold/70">
                            <LuLayers size={12} aria-hidden /> Grupo · {part.contas.length} contas
                          </span>
                          {part.contas.map((k) => (
                            <DragDrop key={k.pending.id} item={k.comandas.length > 1 ? { kind: "conta", pendingId: k.pending.id } : undefined} target={{ kind: "conta", pendingId: k.pending.id }} dragDisabled={!!k.pending.payments.length}>
                            {(d) => (
                            <div ref={d.drop.ref} className={`relative flex items-stretch rounded-lg border border-dashed ${k.comandas.length > 1 ? "border-primary-gold/30" : "border-transparent"} ${d.isDragging ? "opacity-40" : ""} ${dropClass(d.drop)}`}>
                              <span
                                ref={d.ref}
                                {...d.handlers}
                                title={d.handlers ? `Conta ${k.n}: segure aqui para mover as comandas juntas` : `Conta ${k.n}`}
                                aria-label={`Conta ${k.n}`}
                                className={`${d.dragClass} m-1 mr-0 flex w-7 shrink-0 items-center justify-center rounded-md bg-primary-gold/15 text-xs font-bold text-primary-gold tabular-nums ${d.handlers ? "cursor-grab hover:bg-primary-gold/25" : ""}`}
                              >
                                {k.n}
                              </span>
                              <ul className="flex min-w-0 flex-1 flex-wrap gap-1.5 p-1">{chips(k.comandas, true)}</ul>
                              <JoinChoice pendingId={k.pending.id} ids={k.pending.comandaIds} name={`Conta ${k.n}`} joinOnly compact />
                            </div>
                            )}
                            </DragDrop>
                          ))}
                          {dragOn && <NewContaZone target={{ kind: "nova", grupo: part.grupo }} />}
                        </div>
                        )}
                        </DragDrop>
                      );
                    if ("pending" in part)
                      return (
                        <div key={`conta-${part.pending.id}`} className="flex flex-col gap-1.5">
                        <DragDrop item={{ kind: "conta", pendingId: part.pending.id }} target={{ kind: "conta", pendingId: part.pending.id }} dragDisabled={!!part.pending.payments.length}>
                        {(d) => (
                        <div ref={d.drop.ref} className={`relative flex items-stretch rounded-lg border border-dashed border-primary-gold/30 ${d.isDragging ? "opacity-40" : ""} ${dropClass(d.drop)}`}>
                          <span
                            ref={d.ref}
                            {...d.handlers}
                            title={dragOn ? "Conta junta: segure aqui para mover as comandas juntas" : "Conta junta"}
                            aria-label="Conta junta"
                            className={`${d.dragClass} flex w-7 shrink-0 items-center justify-center rounded-l-lg border-r border-dashed border-primary-gold/20 text-primary-gold/65 ${dragOn ? "cursor-grab hover:bg-primary-gold/10 hover:text-primary-gold" : ""}`}
                          >
                            <LuLink size={13} aria-hidden />
                          </span>
                          <ul className="flex min-w-0 flex-1 flex-wrap gap-1.5 p-1">{chips(part.comandas, true)}</ul>
                          <JoinChoice pendingId={part.pending.id} ids={part.pending.comandaIds} name="conta" compact />
                        </div>
                        )}
                        </DragDrop>
                        {dragOn && <NewContaZone target={{ kind: "sub", pendingId: part.pending.id }} from={part.pending.comandaIds} />}
                        </div>
                      );
                    return <ul key={part.solos[0].id} className="flex flex-wrap gap-1.5">{chips(part.solos)}</ul>;
                  })}
                </div>
                {old && <p className="text-[11px] text-orange-200">Tem comanda de outro dia: fechar antes de lançar de novo.</p>}
                {canJoin && separated > 0 && "contas" in parts[0] && <div className="mt-auto">{printMesaButton(parts[0], true)}</div>}
                {canJoin && (
                  <div className={`${separated ? "" : "mt-auto "}flex flex-wrap gap-1.5`}>
                  {canMoveMesa && (
                    <button
                      type="button"
                      onClick={() => askMesaMove(t.allIds)}
                      aria-label={joined ? `Mudar as mesas ${mesaList(t.tables)} de lugar` : `Mudar a mesa ${t.table} de lugar`}
                      title="Todas as comandas daqui passam para outra mesa"
                      className="flex h-9 flex-auto cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-primary-gold/20 px-2.5 text-xs font-semibold text-primary-gold/75 transition-colors hover:border-primary-gold hover:text-primary-gold"
                    >
                      <LuArrowRightLeft size={13} aria-hidden /> Mudar
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => (separated ? openClosing(t.comandas) : openMesa(t.comandas, t.tables))}
                    className={`flex h-9 flex-auto cursor-pointer whitespace-nowrap px-2 items-center justify-center gap-1.5 rounded-lg border border-primary-gold/30 text-xs font-semibold text-primary-gold/85 transition-colors hover:border-primary-gold hover:text-primary-gold`}
                  >
                    <LuReceiptText size={13} aria-hidden /> {separated ? `Abrir as ${separated} contas` : t.comandas.length === 1 ? `Abrir conta da ${t.comandas[0].number}` : `Contas ${joined ? "das mesas" : "da mesa"}`}
                  </button>
                  </div>
                )}
              </li>
              )}
              </DragDrop>
            );
          })}
        </ul>
      )}

      {v === "lista" && byDay.older.map((g) => (
        <section key={g.date} className="flex flex-col gap-2 rounded-2xl border border-orange-300/35 bg-orange-300/[0.04] p-2.5">
          <p className="px-1 text-sm text-orange-200">
            <strong className="capitalize">{dayLabel(g.date)}</strong>: {g.comandas.length === 1 ? "1 comanda ainda aberta" : `${g.comandas.length} comandas ainda abertas`}. O mesmo número não
            recebe pedido até fechar.
          </p>
          <ul className="flex flex-col gap-2">{rows(g.comandas)}</ul>
        </section>
      ))}
      {v === "lista" && byDay.older.length > 0 && byDay.today.length > 0 && <h3 className="px-1 pt-1 text-xs font-semibold uppercase tracking-widest text-primary-gold/65">Hoje</h3>}

      {v === "lista" && <ul className="flex flex-col gap-2">{rows(byDay.today)}</ul>}
      <SeparateZone />
      </LiveDnd>

      {v === "mapa" && comandas !== null && (
        <LiveMapView
          comandas={shown}
          services={services}
          now={now}
          printed={isPrinted}
          idle={isIdleNow}
          fresh={isFreshNow}
          idleOn={!!idleRule}
          valueOf={valueOf}
          focus={mapFocus}
          onClose={billing ? (c) => openClosing([c]) : undefined}
          onMesa={billing ? (list, table) => openMesa(list, [table]) : undefined}
          onMoveMesa={canMoveMesa ? (table) => askMesaMove((comandas ?? []).filter((c) => c.table === table).map((c) => c.id)) : undefined}
          onShowInList={showInList}
          detail={(c) => (
            <ComandaDetail
              comanda={c}
              services={services}
              onCancel={billing?.canDiscount ? (orders) => setCancelFor({ comanda: c, orders }) : undefined}
              onLineAction={billing ? (order, line, mode) => setLineAction({ comanda: c, order, line, mode }) : undefined}
              lineActions={billing ? { cancel: billing.canDiscount, move: true } : undefined}
              onMove={dragOn ? () => setMoveFor(c) : undefined}
              onMoveAll={billing ? (orders) => setMoveAllFor({ comanda: c, orders }) : undefined}
              onSaveName={saveName(c)}
            />
          )}
        />
      )}

      {asking && (
        <BottomSheet
          title="Abrir conta"
          subtitle="Número da comanda: 1001,1002 junta as duas; m42 junta a mesa. Enter abre a conta."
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
          services={{ subscribeClosingRules: billing.services.subscribeClosingRules, cancelOrderLine: services.cancelOrderLine, moveOrderLine: services.moveOrderLine, findContasByNumber: services.findContasByNumber }}
          onClose={() => setLineAction(null)}
        />
      )}

      {moveAllFor && billing && (
        <MoveAllSheet
          key={moveAllFor.comanda.id}
          comanda={moveAllFor.comanda}
          orders={moveAllFor.orders}
          open={comandas ?? []}
          services={{ moveOrderLine: services.moveOrderLine, findContasByNumber: services.findContasByNumber }}
          onClose={() => setMoveAllFor(null)}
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

      {moveFor && billing && (
        <MoveSheet
          valueOf={valueOf}
          comanda={(comandas ?? []).find((x) => x.id === moveFor.id) ?? moveFor}
          open={comandas ?? []}
          pendings={pendings}
          onPick={(plan) => {
            setMoveFor(null);
            runPlan(plan);
          }}
          onClose={() => setMoveFor(null)}
        />
      )}
      {tableFor && (comandas ?? []).some((x) => tableFor.includes(x.id)) && (
        <TableSheet
          valueOf={valueOf}
          comandas={(comandas ?? []).filter((x) => tableFor.includes(x.id))}
          open={comandas ?? []}
          pendings={pendings}
          onPick={(plan) => {
            setTableFor(null);
            runPlan(plan);
          }}
          onClose={() => setTableFor(null)}
        />
      )}

      {mesaMove && (comandas ?? []).some((x) => mesaMove.includes(x.id)) && (
        <MesaMoveSheet
          comandas={(comandas ?? []).filter((x) => mesaMove.includes(x.id))}
          open={comandas ?? []}
          sectors={services.sendNotice ? sectors : []}
          onMove={moveMesa}
          onClose={() => setMesaMove(null)}
        />
      )}
      {noticeOpen && services.sendNotice && <NoticeSheet sectors={sectors} onSend={services.sendNotice} onClose={() => setNoticeOpen(false)} />}
      {handOutOpen && services.openEmptyComanda && (
        <HandOutSheet
          services={{ subscribeOpenComandas: services.subscribeOpenComandas, openEmptyComanda: services.openEmptyComanda }}
          byName={billing?.myName}
          onClose={() => setHandOutOpen(false)}
        />
      )}

      {confirmDrop && (
        <BottomSheet title="A conta impressa vai mudar" subtitle={confirmDrop.label} onClose={() => setConfirmDrop(null)} autoFocus="[data-confirm]">
          <div className="flex flex-col gap-3 pb-1">
            <p className="text-sm text-primary-gold/80">
              {confirmDrop.printed.length === 1 ? `A conta impressa de ${confirmDrop.printed[0].join(" + ")} volta` : `As contas impressas de ${confirmDrop.printed.map((x) => x.join(" + ")).join(" e ")} voltam`} para montagem e
              precisa{confirmDrop.printed.length === 1 ? "" : "m"} ser impressa{confirmDrop.printed.length === 1 ? "" : "s"} de novo.
            </p>
            <div className="flex gap-2">
              <button type="button" onClick={() => setConfirmDrop(null)} className="h-12 flex-1 cursor-pointer rounded-xl border border-primary-gold/25 text-sm text-primary-gold/75 hover:border-primary-gold/60">
                Cancelar
              </button>
              <button
                type="button"
                data-confirm
                onClick={() => {
                  const p = confirmDrop;
                  setConfirmDrop(null);
                  void applyPlan(p);
                }}
                className="h-12 flex-1 cursor-pointer rounded-xl bg-primary-gold text-sm font-bold text-primary-black hover:brightness-105"
              >
                Continuar
              </button>
            </div>
          </div>
        </BottomSheet>
      )}

      {(undo || moving) && !dragging && (
        <div role="status" className="pointer-events-none fixed inset-x-3 bottom-4 z-40 flex justify-center">
          <div className="pointer-events-auto flex max-w-md items-center gap-3 rounded-2xl border border-primary-gold/30 bg-secondary-black/95 px-4 py-3 text-sm text-primary-gold shadow-2xl backdrop-blur-md">
            {moving ? (
              <span className="flex items-center gap-2"><LuLoaderCircle size={14} className="animate-spin" aria-hidden /> Gravando…</span>
            ) : (
              undo && (
                <>
                  <span className="flex-1">{undo.text}</span>
                  <button
                    type="button"
                    onClick={() => {
                      const u = undo;
                      setUndo(null);
                      void runUndo(u);
                    }}
                    className="h-9 shrink-0 cursor-pointer rounded-lg border border-primary-gold/40 px-3 text-xs font-bold hover:border-primary-gold"
                  >
                    Desfazer
                  </button>
                </>
              )
            )}
          </div>
        </div>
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
      {prepOpen && prepRule && active && <PrepBoard sectors={sectors} rule={prepRule} services={services} onClose={() => setPrep(false)} />}
    </div>
  );
}
