"use client";

/**
 * Fechar a conta (Pedidos → Ao vivo), em tela cheia por cima da página. Esta é a
 * casca: as comandas (juntar, tirar), a mesa separada em contas e o que vale
 * para todas (imprimir todas, sair). Cada conta é um bloco (contaBlock.tsx) com
 * a conta, os ajustes, a divisão, os pagamentos, imprimir e fechar.
 * Mesa separada (grupo): uma aba por conta no topo (contaTabs.tsx; Alt+1…Alt+9);
 * aparece a escolhida, com o pagamento à direita e o rodapé dela. Ali também
 * ficam imprimir e fechar todas de uma vez (closeAllSheet.tsx).
 * O dia a dia fica à vista (itens, serviço, forma e valor); juntar, tirar e
 * separar comandas ficam no botão Comandas. Segurar Alt mostra o atalho em cada botão.
 * Teclado: Esc sai (duas vezes se já tem ajuste ou pagamento). Atalhos que dá
 * para trocar (ajuda: "?"): Alt+J juntar comanda; Alt+S serviço; Alt+C combos;
 * Alt+M montar combo; Alt+U desconto por consumo; Alt+O desconto na conta (Alt+D é do navegador); Alt+V valor do pagamento;
 * Alt+P imprimir a conta; Ctrl+Enter fechar.
 * Desenho: docs/superpowers/specs/2026-12-15-contas-no-fechamento-design.md
 */
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { LuChevronDown, LuLoaderCircle, LuPlus, LuUnlink, LuX } from "react-icons/lu";
import { Key } from "./quiet";
import { useBackToClose } from "@/components/useBackToClose";
import { useAlert } from "@/contexts/alertProvider";
import type { Adjustment } from "@/pedidos/bill";
import type { AutoCombo, ClosingRules } from "@/pedidos/closingRules";
import type { CashMethod } from "@/caixa/types";
import { initialContas, regroup, type ContaSlot } from "@/pedidos/closeGroups";
import { dayLabel, sameWorkday, workdayDate } from "@/pedidos/workday";
import { MAX_COMANDAS_PER_CONTA } from "@/pedidos/contas";
import { parseComandaInput, type Comanda } from "@/pedidos/orders";
import type { PendingConta } from "@/pedidos/pendingConta";
import { hasShared } from "@/pedidos/sharedLines";
import { formatBRL } from "@/rental/money";
import type { openEmptyComanda, setComandaAniversariante, subscribeComandaOrders } from "@/services/repositories/ComandaRepository";
import type {
  closeConta,
  deletePendingConta,
  printConta,
  savePrintedConta,
  saveDraftConta,
  saveDraftContaAt,
  subscribeClosingRules,
  subscribePaymentMethods,
  subscribePendingContas,
  subscribeRepiqueStaff,
  fetchStaffMonth,
  updatePendingConta,
} from "@/services/repositories/ContaRepository";
import type { deleteTableSplit, subscribeRecentTableSplits, subscribeTableSplits } from "@/services/repositories/TableSplitRepository";
import type { MenuPick } from "./addToBill";
import ContaBlock, { type ContaHandle, type ContaSummary, type GroupShare } from "./contaBlock";
import CloseAllSheet from "./closeAllSheet";
import ContaTabs, { type ContaTab } from "./contaTabs";
import ContasMesa from "../contasMesa";
import { LayerContext, LayerKeydown, useLayerKeys } from "../../lancar/layers";
import { useShortcut, useShortcutLabel } from "../shortcuts";

/** O que a tela usa do banco (a página passa o de verdade). */
export type CloseServices = {
  subscribeComandaOrders: typeof subscribeComandaOrders;
  subscribeClosingRules: typeof subscribeClosingRules;
  subscribePaymentMethods: typeof subscribePaymentMethods;
  /** Equipe do Caixa para "Descontar do repique" (regra Consumo da equipe). */
  subscribeRepiqueStaff?: typeof subscribeRepiqueStaff;
  /** Quanto a pessoa já tem descontado do repique no mês (aviso ao escolher quem consumiu). */
  fetchStaffMonth?: typeof fetchStaffMonth;
  closeConta: typeof closeConta;
  printConta: typeof printConta;
  subscribePendingContas: typeof subscribePendingContas;
  savePrintedConta: typeof savePrintedConta;
  saveDraftConta: typeof saveDraftConta;
  saveDraftContaAt: typeof saveDraftContaAt;
  updatePendingConta: typeof updatePendingConta;
  deletePendingConta: typeof deletePendingConta;
  openEmptyComanda: typeof openEmptyComanda;
  subscribeTableSplits: typeof subscribeTableSplits;
  /** Ao vivo: o que já foi recebido na mesa (Lançar → Dividir conta). */
  subscribeRecentTableSplits?: typeof subscribeRecentTableSplits;
  deleteTableSplit: typeof deleteTableSplit;
  /** Aniversariante na comanda (a entrada sai pela regra). */
  setComandaAniversariante?: typeof setComandaAniversariante;
};

type Props = {
  first: Comanda;
  /** Já juntar estas também (atalho "1001,1002" ou a mesa). */
  alsoJoin?: Comanda[];
  /** Comandas abertas, ao vivo (para juntar e para saber se alguma fechou em outro lugar). */
  openComandas: Comanda[];
  /** Contas gravadas: a da comanda retoma como estava, e as outras do mesmo grupo (mesa separada) vêm junto. */
  pendings: PendingConta[];
  /** Regras do fechamento (a janela de separar mostra o total de cada conta). */
  rules: ClosingRules | null;
  sectors: string[];
  services: CloseServices;
  canDiscount: boolean;
  /** Nome de quem está fechando (vai nos ajustes). */
  myName: string;
  /** Combos para montar na mão (cardápio de vendas + Regras de fechamento). */
  combos: AutoCombo[];
  /** Itens do cardápio para pôr na conta no fechamento. */
  menu: MenuPick[];
  /** Código → categoria do cardápio (modelos de desconto por categoria). */
  codeCategory: Record<number, string>;
  onClose: () => void;
};

type Slot = ContaSlot & { closed?: { totalCents: number; numbers: number[] } };

const MAX_CONTAS = 9;
const newGrupo = () => Math.random().toString(36).slice(2, 12);

export default function CloseBill({ first, alsoJoin = [], openComandas, pendings, rules, sectors, services, canDiscount, myName, combos, menu, codeCategory, onClose }: Props) {
  const { addAlert } = useAlert();
  // As contas com que a tela abre (a mesa separada traz as outras contas do grupo)
  const [start] = useState(() => {
    const r = initialContas(
      [first.id, ...alsoJoin.map((c) => c.id)],
      pendings,
      openComandas.map((c) => c.id),
    );
    const contas = r.contas.slice(0, MAX_CONTAS).map((c) => ({ ...c, ids: c.ids.slice(0, MAX_COMANDAS_PER_CONTA) }));
    return { contas, grupo: r.grupo ?? (contas.length > 1 ? newGrupo() : null) };
  });
  const [slots, setSlots] = useState<Slot[]>(start.contas);
  const [grupo, setGrupo] = useState<string | null>(start.grupo);
  const [activeKey, setActiveKey] = useState<string>(() => start.contas.find((c) => c.ids.includes(first.id))?.key ?? start.contas[0]?.key ?? "");
  const [summaries, setSummaries] = useState<Record<string, ContaSummary>>({});
  const [incoming, setIncoming] = useState<Record<string, { nonce: number; adjustments: Adjustment[] }>>({});
  const handles = useRef<Record<string, ContaHandle | null>>({});
  const closingKeys = useRef(new Set<string>());
  const seq = useRef(1);
  const nonce = useRef(0);
  const [join, setJoin] = useState("");
  const [joinError, setJoinError] = useState("");
  const [notice, setNotice] = useState("");
  // Número sem comanda aberta: oferece abrir só com a entrada (não pediu nada)
  const [emptyOffer, setEmptyOffer] = useState<number | null>(null);
  const [openingEmpty, setOpeningEmpty] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  const [separating, setSeparating] = useState(false);
  const [editing, setEditing] = useState(false);
  // Segurando Alt: os botões mostram o atalho
  const [alt, setAlt] = useState(false);
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key !== "Alt") return;
      e.preventDefault();
      setAlt(true);
    };
    const up = (e: KeyboardEvent) => e.key === "Alt" && (e.preventDefault(), setAlt(false));
    const off = () => setAlt(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", off);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", off);
    };
  }, []);
  const [printingAll, setPrintingAll] = useState(false);
  const [printAllWanted, setPrintAllWanted] = useState(false);
  // Fechar todas: as formas de pagamento e se imprime (lidas das contas ao abrir)
  const [closingAll, setClosingAll] = useState<{ methods: CashMethod[]; print: boolean } | null>(null);
  // Lugares da conta escolhida: avisos (topo), pagamento (direita), rodapé
  const [topEl, setTopEl] = useState<HTMLDivElement | null>(null);
  const [sideEl, setSideEl] = useState<HTMLDivElement | null>(null);
  const [footEl, setFootEl] = useState<HTMLDivElement | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const joinRef = useRef<HTMLInputElement>(null);

  useEffect(() => box.current?.focus({ preventScroll: true }), []);
  useEffect(() => {
    if (!confirmExit) return;
    const t = setTimeout(() => setConfirmExit(false), 3500);
    return () => clearTimeout(t);
  }, [confirmExit]);

  const byId = useMemo(() => new Map(openComandas.map((c) => [c.id, c])), [openComandas]);
  const openSlots = slots.filter((s) => !s.closed);
  const many = slots.length > 1;
  const active = openSlots.find((s) => s.key === activeKey) ?? openSlots[0] ?? null;
  const activeIndex = active ? slots.indexOf(active) : -1;
  const comandasOf = (s: Slot) => s.ids.map((id) => byId.get(id)).filter((c): c is Comanda => !!c);
  const allOpen = openSlots.flatMap(comandasOf);
  const contaOf = (id: string) => slots.findIndex((s) => s.ids.includes(id));

  const onSummary = useCallback((key: string, s: ContaSummary) => setSummaries((p) => ({ ...p, [key]: s })), []);
  const onClosing = useCallback((key: string, on: boolean) => {
    if (on) closingKeys.current.add(key);
    else closingKeys.current.delete(key);
  }, []);

  // Mesa separada (2+ contas abertas): todas num grupo; voltou a uma conta: sem grupo
  useEffect(() => {
    if (openSlots.length > 1 && !grupo) setGrupo(newGrupo());
    if (openSlots.length <= 1 && slots.length <= 1 && grupo) setGrupo(null);
  }, [openSlots.length, slots.length, grupo]);

  // Comanda fechada em outro lugar sai da conta (com aviso); conta vazia some
  useEffect(() => {
    const gone = openSlots.filter((s) => !closingKeys.current.has(s.key)).flatMap((s) => s.ids.filter((id) => !byId.has(id)));
    if (!gone.length) return;
    const next = slots.map((s) => (s.closed || closingKeys.current.has(s.key) ? s : { ...s, ids: s.ids.filter((id) => !gone.includes(id)) }));
    for (const s of next) if (!s.closed && !s.ids.length) void handles.current[s.key]?.discard();
    setSlots(next.filter((s) => s.closed || s.ids.length));
    setNotice(gone.length === 1 ? "Uma comanda desta conta foi fechada em outro lugar e saiu da conta." : `${gone.length} comandas desta conta foram fechadas em outro lugar e saíram da conta.`);
    // openSlots vem de slots
  }, [byId, slots]);

  // Fechou uma conta: vira uma linha "fechada"; a escolhida passa a ser a próxima aberta
  const onClosed = useCallback((key: string, closed: { totalCents: number; numbers: number[] }) => {
    closingKeys.current.delete(key);
    setSlots((list) => list.map((s) => (s.key === key ? { ...s, closed } : s)));
  }, []);
  // Fechou todas: sai
  const allClosed = slots.length > 0 && slots.every((s) => s.closed);
  useEffect(() => {
    if (allClosed && !closingAll) onClose();
  }, [allClosed, closingAll, onClose]);

  const dirty = openSlots.some((s) => summaries[s.key]?.dirty);

  /** O que as outras contas do grupo mandam para esta (item dividido entre contas). */
  const closedIds = slots.filter((s) => s.closed).flatMap((s) => s.ids);
  const groupOf = (key: string): GroupShare => {
    const others = slots.map((s, i) => ({ s, conta: i + 1 })).filter((x) => !x.s.closed && x.s.key !== key);
    return {
      mates: others.flatMap(({ s, conta }) => comandasOf(s).map((c) => ({ id: c.id, number: c.number, conta }))),
      incoming: others.flatMap(({ s }) => summaries[s.key]?.outs ?? []),
      ready: others.filter(({ s }) => summaries[s.key]?.ready).flatMap(({ s }) => s.ids),
      closed: closedIds,
    };
  };

  // ── Juntar comanda: entra na conta escolhida, ou no grupo com uma conta só dela ──
  function addTo(c: Comanda, separate = false) {
    if (!active) return;
    // Já numa conta com outras: vem a conta inteira (senão a comanda ficaria em duas)
    const theirs = pendings.find((p) => p.comandaIds.includes(c.id)) ?? null;
    const together = theirs ? theirs.comandaIds.filter((id) => byId.has(id)) : [c.id];
    const k = contaOf(c.id);
    if (k >= 0) return setJoinError(many ? `A comanda ${c.number} já está na conta ${k + 1}.` : `A comanda ${c.number} já está na conta.`);
    // Item dividido com outra conta do grupo dela: vem o grupo inteiro ou nada
    if (theirs && hasShared(theirs.options)) return setJoinError(`A comanda ${c.number} tem item dividido com outra conta. Desfaça a divisão no fechamento dela antes de trazer.`);
    if (separate) {
      if (slots.length >= MAX_CONTAS) return setJoinError(`Um grupo vai até ${MAX_CONTAS} contas.`);
      const key = theirs?.id ?? `nova-${++seq.current}`;
      setSlots((list) => [...list, { key, ids: together, pending: theirs }]);
      setActiveKey(key);
      setJoin("");
      setJoinError("");
      return;
    }
    if (together.length > 1)
      return setJoinError(`A comanda ${c.number} está numa conta com ${together.filter((id) => id !== c.id).map((id) => byId.get(id)!.number).join(", ")}. Separe no Ao vivo antes, ou use Conta separada para trazer a conta inteira.`);
    if (active.ids.length >= MAX_COMANDAS_PER_CONTA) return setJoinError(`No máximo ${MAX_COMANDAS_PER_CONTA} comandas numa conta.`);
    if (!sameWorkday([...comandasOf(active), c]) && c.openedAt !== null)
      return setJoinError(`A comanda ${c.number} é de ${dayLabel(workdayDate(c.openedAt))}: não junta com comandas de outro dia.`);
    if (theirs) {
      // A conta gravada só dela acaba aqui: os ajustes vêm junto; o que não dá para trazer pede conta separada
      if (theirs.payments.length || theirs.options.addedLines?.length || theirs.options.manualCombos?.length)
        return setJoinError(`A comanda ${c.number} já tem conta com pagamento, combo ou item posto no fechamento: use Conta separada.`);
      if (theirs.adjustments.length) setIncoming((p) => ({ ...p, [active.key]: { nonce: ++nonce.current, adjustments: theirs.adjustments } }));
      void services.deletePendingConta(theirs.id).catch((e) => console.error("Erro ao apagar a conta antiga da comanda:", e));
    }
    setSlots((list) => list.map((s) => (s.key === active.key ? { ...s, ids: [...s.ids, c.id] } : s)));
    setJoin("");
    setJoinError("");
  }

  function addComanda(separate = false) {
    const parsed = parseComandaInput(join);
    if (!parsed) return setJoinError("Digite o número da comanda.");
    const c = openComandas.find((x) => x.number === parsed.number);
    if (!c) {
      // Enter de novo no mesmo número: abre só com a entrada
      if (emptyOffer === parsed.number) return void openEmpty(parsed.number);
      setEmptyOffer(parsed.number);
      return setJoinError(`A comanda ${parsed.number} não está aberta (não pediu nada).`);
    }
    addTo(c, separate);
  }

  async function openEmpty(number: number) {
    if (openingEmpty || !active) return;
    if (active.ids.length >= MAX_COMANDAS_PER_CONTA) return setJoinError(`No máximo ${MAX_COMANDAS_PER_CONTA} comandas numa conta.`);
    const mine = comandasOf(active);
    if (!sameWorkday([...mine, { number, openedAt: Date.now() }])) return setJoinError("Esta conta é de outro dia: não dá para juntar uma comanda aberta agora.");
    setOpeningEmpty(true);
    try {
      const id = await services.openEmptyComanda({ number, table: mine[0]?.table ?? first.table });
      if (contaOf(id) >= 0) return setJoinError(`A comanda ${number} já está na conta.`);
      setSlots((list) => list.map((s) => (s.key === active.key ? { ...s, ids: [...s.ids, id] } : s)));
      setJoin("");
      setJoinError("");
      setEmptyOffer(null);
      addAlert(`Comanda ${number} aberta só com a entrada e juntada na conta.`);
    } catch (e) {
      console.error("Erro ao abrir a comanda sem pedido:", e);
      setJoinError(e instanceof Error && !/permission|insufficient/i.test(e.message) ? e.message : "Não foi possível abrir a comanda. Confira a internet e a permissão de fechar conta.");
    } finally {
      setOpeningEmpty(false);
    }
  }

  function joinNumber(number: number) {
    const c = openComandas.find((x) => x.number === number);
    if (!c) return void openEmpty(number);
    if (contaOf(c.id) >= 0) return;
    addTo(c);
  }

  // ── Tirar comanda (X): os ajustes dela saem; conta que fica vazia some ──
  function removeComanda(id: string) {
    const s = slots.find((x) => !x.closed && x.ids.includes(id));
    if (!s) return;
    handles.current[s.key]?.take(id);
    const ids = s.ids.filter((x) => x !== id);
    if (!ids.length) void handles.current[s.key]?.discard();
    setSlots((list) => list.map((x) => (x.key === s.key ? { ...x, ids } : x)).filter((x) => x.closed || x.ids.length));
  }

  // ── Separar em contas (janela de hoje, aplicada aqui) ──
  function applyGroups(groups: string[][], print: boolean) {
    const closed = slots.filter((s) => s.closed);
    const r = regroup(openSlots, groups, () => `nova-${++seq.current}`, locked);
    const carry: Record<string, Adjustment[]> = {};
    for (const m of r.moved) {
      const a = handles.current[m.from]?.take(m.id) ?? [];
      if (a.length) (carry[m.to] ??= []).push(...a);
    }
    for (const d of r.dropped) void handles.current[d.key]?.discard();
    if (Object.keys(carry).length)
      setIncoming((p) => {
        const next = { ...p };
        for (const [k, adjustments] of Object.entries(carry)) next[k] = { nonce: ++nonce.current, adjustments };
        return next;
      });
    const next = [...closed, ...r.contas];
    setSlots(next);
    if (!r.contas.some((c) => c.key === activeKey)) setActiveKey(r.contas[0]?.key ?? "");
    if (r.contas.length > 1 && !grupo) setGrupo(newGrupo());
    setSeparating(false);
    if (print) setPrintAllWanted(true);
    addAlert(r.contas.length > 1 ? `Mesa separada em ${r.contas.length} contas.` : "As comandas ficaram numa conta só.");
  }

  // ── Imprimir as contas que ainda não saíram (ou mudaram) ──
  const toPrint = openSlots.filter((s) => {
    const m = summaries[s.key];
    return !m || !m.printed || m.changed;
  });
  const allReady = openSlots.every((s) => {
    const m = summaries[s.key];
    return !!m && m.ready && m.numbers.length === s.ids.length;
  });
  async function printAll() {
    if (printingAll) return;
    setPrintingAll(true);
    try {
      for (const s of toPrint) await handles.current[s.key]?.print();
    } finally {
      setPrintingAll(false);
    }
  }
  // Separar e imprimir: espera as contas novas carregarem
  useEffect(() => {
    if (!printAllWanted || !allReady) return;
    setPrintAllWanted(false);
    void printAll();
    // printAll lê o estado atual
  }, [printAllWanted, allReady]);

  // Esc (fixo) sai, com a tela por cima (gaveta aberta: Esc fecha a gaveta); Tab fica na tela
  const layer = useContext(LayerContext);
  useLayerKeys(layer, box, () => {
    if (dirty && !confirmExit) return setConfirmExit(true);
    onClose();
  });
  // O "voltar" do celular faz o mesmo que o Esc
  useBackToClose(
    true,
    () => {
      if (!dirty || confirmExit) return onClose();
      setConfirmExit(true);
      return false;
    },
    { esc: false },
  );
  /** Fecha uma conta do Fechar todas. */
  const settle = async (key: string, method: CashMethod | null, print: boolean) => (await handles.current[key]?.settle(method, print)) ?? null;
  const openCloseAll = () => {
    const h = openSlots.map((s) => handles.current[s.key]).find((x) => !!x);
    if (h) setClosingAll({ methods: h.methods(), print: h.printOnClose() });
  };
  const tabs: ContaTab[] = slots.map((s, i) => ({ key: s.key, n: i + 1, numbers: s.closed?.numbers ?? comandasOf(s).map((c) => c.number), summary: summaries[s.key] ?? null, closed: s.closed ?? null }));
  const free = !separating && !closingAll;
  useShortcut("fechar.imprimirTodas", () => void printAll(), free && openSlots.length > 1 && allReady && toPrint.length > 0);
  useShortcut("fechar.fecharTodas", openCloseAll, free && openSlots.length > 1 && allReady);
  /** Número digitado de uma comanda aberta que ainda não está aqui: dá para escolher onde ela entra. */
  const joinNum = parseComandaInput(join)?.number;
  const joinable = openComandas.find((c) => c.number === joinNum && contaOf(c.id) < 0) ?? null;
  useShortcut(
    "fechar.juntar",
    () => {
      setEditing(true);
      requestAnimationFrame(() => joinRef.current?.focus());
    },
    free,
  );
  const joinKey = useShortcutLabel("fechar.juntar");
  const mesaTotal = openSlots.reduce((s, x) => s + (summaries[x.key]?.totalCents ?? 0), 0);
  // Não saem da conta: todas as de conta com pagamento; com divisão que já não muda, só as que participam dela
  const locked = openSlots.flatMap((s) => (summaries[s.key]?.hasPayments ? s.ids : (summaries[s.key]?.fixedIds ?? [])));

  return (
    <div
      ref={box}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-labelledby="close-title"
      data-alt={alt || undefined}
      className="group/fechar fixed inset-0 z-50 flex flex-col bg-primary-black outline-none"
    >
      <LayerKeydown
        onKey={(e) => {
          if (!many || !e.altKey || e.ctrlKey || e.metaKey || !/^Digit[1-9]$/.test(e.code)) return;
          const s = slots[Number(e.code.slice(5)) - 1];
          if (!s || s.closed) return;
          e.preventDefault();
          setActiveKey(s.key);
        }}
      />
      <header className="shrink-0 border-b border-primary-gold/15 bg-[#120f0c] px-3 py-2.5 sm:px-5">
        <div className="mx-auto flex max-w-6xl items-center gap-2">
          <div className="flex min-w-0 flex-col sm:flex-row sm:items-baseline sm:gap-2">
          <h1 id="close-title" className="shrink-0 text-lg font-semibold leading-tight text-primary-gold">
            Fechar conta
          </h1>
          {!many && active && (
            <span className="min-w-0 truncate text-xs text-primary-gold/70 sm:text-sm">
              <span className="font-mono font-bold text-primary-gold">{comandasOf(active).map((c) => c.number).join(" + ")}</span> · mesa {[...new Set(comandasOf(active).map((c) => c.table))].join(" + ")}
              {summaries[active.key]?.teste && <span className="font-semibold text-violet-200"> · teste</span>}
            </span>
          )}
          </div>
          <button
            type="button"
            aria-expanded={editing}
            onClick={() => setEditing((v) => !v)}
            title="Juntar, tirar ou separar comandas"
            className={`relative ml-auto flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-sm transition-colors ${editing ? "bg-primary-gold/15 text-primary-gold" : "text-primary-gold/75 hover:bg-primary-gold/10 hover:text-primary-gold"}`}
          >
            Comandas <LuChevronDown size={14} aria-hidden className={`transition-transform ${editing ? "rotate-180" : ""}`} />
            <Key>{joinKey}</Key>
          </button>
          <button
            type="button"
            onClick={() => (dirty && !confirmExit ? setConfirmExit(true) : onClose())}
            className={`relative flex h-9 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-sm transition-colors ${
              confirmExit ? "bg-invalid-color/15 font-semibold text-invalid-color" : "text-primary-gold/60 hover:text-primary-gold"
            }`}
          >
            {confirmExit ? "Sair sem fechar?" : "Sair"}
            <Key>Esc</Key>
          </button>
        </div>
        {many && (
          <ContaTabs
            tabs={tabs}
            activeKey={active?.key ?? null}
            onPick={setActiveKey}
            openTotal={mesaTotal}
            printing={printingAll}
            toPrint={toPrint.length}
            ready={allReady}
            onPrintAll={() => void printAll()}
            onCloseAll={openCloseAll}
          />
        )}
        {editing && (
          <div className="mx-auto mt-2.5 max-w-6xl rounded-xl bg-primary-gold/[0.05] p-2.5">
            <div className="flex flex-wrap items-center gap-2">
          <ul className="flex flex-wrap items-center gap-1.5 " aria-label={many ? `Comandas da conta ${activeIndex + 1}` : "Comandas na conta"}>
            {(active ? [active] : []).flatMap((s) =>
              comandasOf(s).map((c) => {
                const lastPaid = (s.ids.length === 1 && !!summaries[s.key]?.hasPayments) || !!summaries[s.key]?.fixed;
                return (
                  <li
                    key={c.id}
                    className={`flex h-9 items-center gap-1.5 rounded-lg border bg-secondary-black/70 border-primary-gold/25 pl-1.5 pr-1 text-sm`}
                  >
                    <span className="pl-1 font-mono font-bold text-primary-gold">{c.number}</span>
                    <span className="text-xs text-primary-gold/65">mesa {c.table}</span>
                    {allOpen.length > 1 && !lastPaid ? (
                      <button
                        type="button"
                        onClick={() => removeComanda(c.id)}
                        aria-label={`Tirar a comanda ${c.number} da conta`}
                        className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-primary-gold/60 hover:bg-invalid-color/10 hover:text-invalid-color"
                      >
                        <LuX size={13} />
                      </button>
                    ) : (
                      <span className="w-1" />
                    )}
                  </li>
                );
              }),
            )}
          </ul>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              addComanda();
            }}
            className="flex h-9 items-center gap-1 rounded-lg border border-dashed border-primary-gold/30 pl-2 pr-1 focus-within:border-primary-gold"
          >
            <LuPlus size={14} className="text-primary-gold/65" aria-hidden />
            <input
              ref={joinRef}
              value={join}
              onChange={(e) => {
                setJoin(e.target.value.replace(/[^\d.,]/g, ""));
                setJoinError("");
                setEmptyOffer(null);
              }}
              onKeyDown={(e) => {
                if (e.key !== "Enter" || !e.shiftKey || e.ctrlKey) return;
                e.preventDefault();
                addComanda(true);
              }}
              inputMode="numeric"
              autoComplete="off"
              placeholder={many && activeIndex >= 0 ? `Juntar na conta ${activeIndex + 1}` : "Juntar comanda"}
              aria-label={many && activeIndex >= 0 ? `Juntar outra comanda na conta ${activeIndex + 1} (número)` : "Juntar outra comanda (número)"}
              className={`${many ? "w-36" : "w-28"} bg-transparent text-sm text-primary-gold outline-none placeholder:text-primary-gold/45`}
            />
                      </form>
          {allOpen.length > 1 && (
            <button
              type="button"
              onClick={() => setSeparating(true)}
              title="Escolher quais comandas pagam juntas (cada grupo vira uma conta, aqui mesmo)"
              className="flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-primary-gold/25 px-2.5 text-xs font-semibold text-primary-gold/75 transition-colors hover:border-primary-gold hover:text-primary-gold"
            >
              <LuUnlink size={13} aria-hidden /> {many ? "Mudar as contas" : "Separar em contas"}
            </button>
          )}
            </div>
        {joinable && active && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-primary-gold/75">
            <span className="mr-1">
              Comanda <strong className="font-mono text-primary-gold">{joinable.number}</strong> (mesa {joinable.table}):
            </span>
            <button type="button" onClick={() => addTo(joinable)} className="flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-primary-gold px-3 font-bold text-primary-black hover:brightness-105">
              Entrar {many ? `na Conta ${activeIndex + 1}` : "nesta conta"} <kbd className="font-normal opacity-65 max-sm:hidden">Enter</kbd>
            </button>
            <button type="button" onClick={() => addTo(joinable, true)} className="flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-primary-gold/45 px-3 font-semibold text-primary-gold hover:border-primary-gold">
              Conta separada <kbd className="font-normal opacity-65 max-sm:hidden">Shift+Enter</kbd>
            </button>
          </div>
        )}
          </div>
        )}
        <div ref={setTopEl} />
        {(joinError || notice) && (
          <div role="alert" className="mx-auto mt-1.5 flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-orange-300">
            {joinError || notice}
            {emptyOffer !== null && joinError && (
              <button
                type="button"
                disabled={openingEmpty}
                onClick={() => void openEmpty(emptyOffer)}
                className="flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-primary-gold/40 px-3 font-semibold text-primary-gold transition-colors hover:border-primary-gold disabled:opacity-50"
              >
                {openingEmpty ? <LuLoaderCircle size={13} className="animate-spin" /> : null}
                Juntar a {emptyOffer} só com a entrada <span className="font-normal text-primary-gold/65">(Enter)</span>
              </button>
            )}
          </div>
        )}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {!openSlots.length ? (
          <div className="mx-auto flex max-w-md flex-col items-center gap-3 px-4 py-16 text-center text-sm text-primary-gold/60">
            Esta conta não tem mais comandas abertas.
            <button type="button" onClick={onClose} className="h-10 cursor-pointer rounded-lg border border-primary-gold/30 px-4 text-primary-gold">
              Voltar
            </button>
          </div>
        ) : (
          <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-4 p-3 sm:p-5 lg:grid-cols-[minmax(0,1fr)_380px]">
            <div className="flex min-w-0 flex-col gap-3">
              {slots.map((s, i) =>
                s.closed ? null : (
                  <ContaBlock
                    key={s.key}
                    ref={(h) => {
                      handles.current[s.key] = h;
                    }}
                    slot={s}
                    index={i}
                    count={slots.length}
                    grupo={grupo}
                    active={s.key === active?.key}
                    openComandas={openComandas}
                    sectors={sectors}
                    services={services}
                    canDiscount={canDiscount}
                    myName={myName}
                    combos={combos}
                    menu={menu}
                    codeCategory={codeCategory}
                    targets={{ top: topEl, side: sideEl, foot: footEl }}
                    incoming={incoming[s.key]}
                    group={groupOf(s.key)}
                    onSummary={onSummary}
                    onClosing={onClosing}
                    onClosed={onClosed}
                    onJoinNumber={joinNumber}
                  />
                ),
              )}
              {!canDiscount && <p className="text-[11px] text-primary-gold/60">Desconto, cortesia e cancelar item: só quem tem a permissão &ldquo;Dar desconto e cortesia&rdquo;.</p>}
            </div>

            <div ref={setSideEl} className="flex min-w-0 flex-col gap-3 lg:sticky lg:top-0 lg:self-start" />
          </div>
        )}
      </div>

      {openSlots.length > 0 && (
        <footer className="shrink-0 border-t border-primary-gold/15 bg-[#120f0c] px-3 pt-2.5 sm:px-5" style={{ paddingBottom: "max(0.625rem, env(safe-area-inset-bottom))" }}>
          <div ref={setFootEl} className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-2 gap-y-2 sm:gap-x-3" />
        </footer>
      )}

      {closingAll && (
        <CloseAllSheet
          contas={tabs}
          methods={closingAll.methods}
          printDefault={closingAll.print}
          onSettle={settle}
          onOpen={(key) => {
            setActiveKey(key);
            setClosingAll(null);
          }}
          onDone={(n, cents) => addAlert(`${n === 1 ? "1 conta fechada" : `${n} contas fechadas`}: ${formatBRL(cents)}.`)}
          onClose={() => setClosingAll(null)}
        />
      )}
      {separating && (
        <ContasMesa
          title={many ? "Mudar as contas" : "Separar em contas"}
          start={allOpen}
          open={openComandas}
          pendings={pendings}
          rules={rules}
          billing={{ services, canDiscount, sectors, myName, combos, menu, codeCategory }}
          initial={openSlots.map((s) => s.ids)}
          locked={locked}
          onApply={applyGroups}
          onClose={() => setSeparating(false)}
        />
      )}
    </div>
  );
}
