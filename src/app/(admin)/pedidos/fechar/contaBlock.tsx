"use client";

/**
 * Uma conta dentro do Fechar conta: a conta já com entrada, combos automáticos,
 * desconto por consumo e serviço; ajustes do gerente; dividir; pagamentos;
 * imprimir e fechar. A casca (closeBill.tsx) decide as comandas de cada conta;
 * com a mesa separada, há um bloco por conta (só o da aba escolhida aparece; os
 * outros seguem montados, para imprimir e fechar todas), e o bloco escolhido
 * manda o pagamento, os avisos e o rodapé para os lugares da casca.
 * Divisão feita na mesa (Lançar → Dividir conta): aviso "Divisão da mesa…
 * Usar", que preenche a divisão, os 10% e os pagamentos; ao fechar, ela é apagada.
 */
import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import { createPortal } from "react-dom";
import { LuCake, LuEllipsis, LuFlaskConical, LuIdCard, LuLoaderCircle, LuPrinter } from "react-icons/lu";
import { Key, MenuCheck, QuietMenu } from "./quiet";
import { useAlert } from "@/contexts/alertProvider";
import { DEFAULT_METHODS } from "@/caixa/defaults";
import type { CashMethod } from "@/caixa/types";
import {
  addedLineId,
  billLinesFromOrders,
  computeBill,
  MAX_ADDED_LINES,
  splitByOwners,
  splitEqual,
  withAddedLines,
  type AddedLine,
  type AdjustMode,
  type Adjustment,
  type BillComanda,
  type BillOptions,
  type BillRow,
  sharedOutOf,
  wholeGross,
} from "@/pedidos/bill";
import { hasShared, syncShared, type SharedIn, type SharedOut } from "@/pedidos/sharedLines";
import type { AutoCombo, ClosingRules } from "@/pedidos/closingRules";
import type { ContaSlot } from "@/pedidos/closeGroups";
import { manualComboChoices, MAX_MANUAL_COMBOS, readyCombos, type ManualPick } from "@/pedidos/manualCombo";
import { contaWorkday, dayLabel, payDayChoice } from "@/pedidos/workday";
import { findSector } from "@/pedidos/config";
import { cpfProblem, maskCpf } from "@/pedidos/cpfNota";
import { adjustSharesForPayments, billPrintRows, contaDocFrom, paidCents, printableFromBill, type Payment, type SplitMode, type SplitShare } from "@/pedidos/contas";
import type { Comanda, ComandaOrder } from "@/pedidos/orders";
import { formatBRL } from "@/rental/money";
import { cleanMoves, movesToList, splitByComanda, type ComandaMoves } from "@/pedidos/comandaSplit";
import { ownersToList, pendingDocFrom, splitSourceFrom } from "@/pedidos/pendingConta";
import { importTableSplit, mergeImported, type TableSplit } from "@/pedidos/tableSplit";
import { fillPayments } from "@/pedidos/closeAll";
import { kindMethods } from "@/pedidos/payKinds";
import { STAFF_METHOD_ID, withStaffMethod } from "@/pedidos/staffPay";
import { CASH_KINDS } from "@/caixa/types";
import { applyTemplate, freeUnits as looseUnits, isFromTemplate, templateScope, type DiscountTemplate } from "@/pedidos/discountTemplates";
import AddToBill, { type MenuPick } from "./addToBill";
import Aniversariantes from "./aniversariantes";
import AdjustSheet from "./adjustSheet";
import BillLines from "./billLines";
import ComboBuilder from "./comboBuilder";
import PaymentArea from "./paymentArea";
import SplitBoard from "./splitBoard";
import { rowOwner } from "@/pedidos/comandaSplit";
import { useOnline } from "../../lancar/sendQueueStore";
import TableSplitBanner from "./tableSplitBanner";
import { useShortcut, useShortcutLabel } from "../shortcuts";
import type { CloseServices } from "./closeBill";

/** O que a casca sabe de cada conta (títulos, rodapé da mesa, imprimir todas, sair). */
export type ContaSummary = {
  numbers: number[];
  totalCents: number;
  remainingCents: number;
  paidCents: number;
  hasPayments: boolean;
  printed: boolean;
  /** Impressa e mudou desde a impressão. */
  changed: boolean;
  ready: boolean;
  /** Tem ajuste ou pagamento que ainda não ficou gravado (sair pede confirmação). */
  dirty: boolean;
  /** Marcada como conta de teste. */
  teste: boolean;
  /** Partes de itens daqui que ficam com comandas de outras contas do grupo. */
  outs: SharedIn[];
  /** Divide item com conta que já fechou: as comandas daqui não mudam mais de conta. */
  fixed: boolean;
  /** As comandas desta conta que participam dessas divisões (não mudam de conta). */
  fixedIds: string[];
};

/** Comanda aberta de outra conta do grupo. */
export type Mate = { id: string; number: number; conta: number };
/** O que as outras contas do grupo mandam para esta. */
export type GroupShare = { mates: Mate[]; incoming: SharedIn[]; ready: string[]; closed: string[] };

export type ContaHandle = {
  /** Grava como impressa e manda para a impressora. */
  print: () => Promise<void>;
  /** A comanda sai desta conta: devolve os ajustes dela (linha e entrada), que saem daqui. */
  take: (comandaId: string) => Adjustment[];
  /** A conta some (ficou sem comanda): apaga a conta gravada. */
  discard: () => Promise<void>;
  /** As formas para receber de uma vez (sem Descontar do repique, que pede a pessoa). */
  methods: () => CashMethod[];
  printOnClose: () => boolean;
  /** Fechar todas: lança o que falta nesta forma e fecha. Devolve o motivo se não fechou (nada muda na conta). */
  settle: (method: CashMethod | null, print: boolean) => Promise<string | null>;
};

export type ContaTargets = { top: HTMLElement | null; side: HTMLElement | null; foot: HTMLElement | null };

type Props = {
  slot: ContaSlot;
  /** Posição da conta (0, 1…) e quantas contas a tela tem. */
  index: number;
  count: number;
  /** Mesa separada: grupo das contas (cada uma grava o grupo e o número dela). */
  grupo: string | null;
  active: boolean;
  openComandas: Comanda[];
  sectors: string[];
  services: CloseServices;
  canDiscount: boolean;
  myName: string;
  combos: AutoCombo[];
  menu: MenuPick[];
  codeCategory: Record<number, string>;
  targets: ContaTargets;
  /** Ajustes que vieram com comandas de outra conta (cada nonce entra uma vez). */
  incoming?: { nonce: number; adjustments: Adjustment[] };
  /** Outras contas do grupo: para dividir um item com uma comanda de lá. */
  group: GroupShare;
  onSummary: (key: string, s: ContaSummary) => void;
  onClosing: (key: string, on: boolean) => void;
  onClosed: (key: string, closed: { totalCents: number; numbers: number[] }) => void;
  /** Divisão da mesa citou uma comanda fora da conta: juntar (ou abrir só com a entrada). */
  onJoinNumber: (number: number) => void;
  ref?: Ref<ContaHandle>;
};

type Editing = { kind: "linha" | "entrada"; row: BillRow } | { kind: "conta" } | null;

const newId = () => Math.random().toString(36).slice(2, 10);

function errorText(e: unknown): string {
  const code = (e as { code?: string })?.code;
  const message = e instanceof Error ? e.message : "";
  if (code === "permission-denied") return "Sem permissão para fechar contas (ou para dar desconto). Peça para liberar em Usuários.";
  if (/^(A comanda|Chegou pedido|No máximo|Nenhuma comanda)/.test(message)) return message;
  return "Não foi possível fechar. Confira a internet e tente de novo (nada foi gravado).";
}

/**
 * Comanda marcada como teste: um véu leve na tela toda (listras roxas bem
 * fracas e um brilho nas bordas), para ninguém fechar como venda sem perceber.
 * Não pega clique; some ao desmarcar.
 */
function TestAura() {
  return (
    <div aria-hidden className="teste-aura pointer-events-none fixed inset-0 z-[60]">
      <div className="absolute inset-0 bg-[repeating-linear-gradient(135deg,rgba(196,181,253,0.035)_0_16px,transparent_16px_32px)]" />
      <div className="absolute inset-0 shadow-[inset_0_0_0_2px_rgba(196,181,253,0.32),inset_0_0_110px_rgba(167,139,250,0.13)]" />
      <div className="absolute left-1/2 top-2 hidden -translate-x-1/2 items-center gap-1.5 rounded-full border border-dashed border-violet-300/50 bg-[#17131f]/85 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.22em] text-violet-200/90 backdrop-blur-sm sm:flex">
        <LuFlaskConical size={11} /> Comanda de teste
      </div>
    </div>
  );
}

export default function ContaBlock({
  slot,
  index,
  count,
  grupo,
  active,
  openComandas,
  sectors,
  services,
  canDiscount,
  myName,
  combos,
  menu,
  codeCategory,
  targets,
  incoming,
  group,
  onSummary,
  onClosing,
  onClosed,
  onJoinNumber,
  ref,
}: Props) {
  const { addAlert } = useAlert();
  const pending = slot.pending;
  const ids = slot.ids;
  const many = count > 1;
  const label = `Conta ${index + 1}`;
  const grupoN = grupo ? index + 1 : undefined;
  const [orders, setOrders] = useState<Record<string, ComandaOrder[]>>({});
  const [ordersFailed, setOrdersFailed] = useState(false);
  const [rules, setRules] = useState<ClosingRules | null>(null);
  const [rulesFailed, setRulesFailed] = useState(false);
  const [methods, setMethods] = useState<CashMethod[] | null>(null);
  const [methodsFallback, setMethodsFallback] = useState(false);
  // Regra "só o tipo": Dinheiro, Crédito, Débito, Pix, na ordem das formas do Caixa (a forma é separada no Caixa)
  // Equipe do Caixa (Descontar do repique): só com a regra Consumo da equipe ligada
  const [staff, setStaff] = useState<{ id: string; name: string }[]>([]);
  const staffOn = !!rules?.staffCharge;
  const payMethods = useMemo(() => {
    const base = methods && rules?.payByKind ? kindMethods(methods) : methods;
    return base ? withStaffMethod(base, staffOn, staff.length) : base;
  }, [methods, rules?.payByKind, staffOn, staff.length]);
  const [adjustments, setAdjustments] = useState<Adjustment[]>(pending?.adjustments ?? []);
  const [options, setOptions] = useState<BillOptions>(pending?.options ?? { service: true, autoCombos: true, consumo: true, skipCombos: [] });
  const [mode, setMode] = useState<SplitMode>(pending?.split.mode ?? "livre");
  const [people, setPeople] = useState(pending?.split.people ?? 2);
  const [owners, setOwners] = useState<Record<string, number[]>>(pending?.split.owners ?? {});
  const [tab, setTab] = useState<"consumo" | "divisao" | "pagar">(pending?.split.mode === "comanda" || pending?.split.mode === "itens" ? "divisao" : "consumo");
  // Por comanda: as exceções (meia pizza da 12 para a 34...)
  const [moves, setMoves] = useState<ComandaMoves>(pending?.split.moves ?? {});
  const [payments, setPayments] = useState<Payment[]>(pending?.payments ?? []);
  // Conta impressa: id e a foto da impressão (quando, por quem, total, pedidos de cada comanda)
  const [pendingId, setPendingId] = useState<string | null>(pending?.id ?? null);
  const [printed, setPrinted] = useState<{ at: number | null; byName: string; totalCents: number; orderCounts: Record<string, number> } | null>(
    // Em montagem (printedAt null) não é impressa: só guarda a junção
    pending && pending.printedAt !== null ? { at: pending.printedAt, byName: pending.printed.byName, totalCents: pending.printed.totalCents, orderCounts: pending.printed.orderCounts } : null,
  );
  const [undoAsk, setUndoAsk] = useState(false);
  const [printOnClose, setPrintOnClose] = useState(false);
  // Comanda de teste (gerente): fica fora das estatísticas e pode ser apagada depois
  const [teste, setTeste] = useState(false);
  // CPF na nota (opcional): vai junto com a conta para o Resumo do dia
  const [cpf, setCpf] = useState("");
  const [cpfError, setCpfError] = useState("");
  const [cpfOpen, setCpfOpen] = useState(false);
  const [birthOpen, setBirthOpen] = useState(false);
  // Começa como as regras mandam (uma vez; depois quem fecha decide)
  const printDefaultSet = useRef(false);
  useEffect(() => {
    if (!rules || printDefaultSet.current) return;
    printDefaultSet.current = true;
    setPrintOnClose(rules.printOnClose);
  }, [rules]);
  const [busy, setBusy] = useState<"print" | "close" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState<Editing>(null);
  const [building, setBuilding] = useState(false);
  const [adding, setAdding] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);
  const closing = useRef(false);

  // Pedidos de cada comanda da conta, ao vivo
  const idKey = ids.join(",");
  useEffect(() => {
    const stops = ids.map((id) =>
      services.subscribeComandaOrders(
        id,
        (list) => setOrders((p) => ({ ...p, [id]: list })),
        (e) => {
          console.error("Erro ao ler os pedidos da comanda:", e);
          setOrdersFailed(true);
        },
      ),
    );
    return () => stops.forEach((s) => s());
    // Só quando a lista de comandas muda de verdade (idKey)
  }, [idKey, services]);

  // Divisões da mesa (Lançar → Dividir conta) que citam alguma comanda desta conta
  const [splitsBy, setSplitsBy] = useState<Record<string, TableSplit[]>>({});
  useEffect(() => {
    const stops = ids.map((id) =>
      services.subscribeTableSplits(
        id,
        (list) => setSplitsBy((p) => ({ ...p, [id]: list })),
        (e) => console.error("Erro ao ler a divisão da mesa:", e),
      ),
    );
    return () => stops.forEach((s) => s());
    // Só quando a lista de comandas muda de verdade (idKey)
  }, [idKey, services]);
  const tableSplits = useMemo(() => {
    const byId = new Map<string, TableSplit>();
    for (const id of ids) for (const s of splitsBy[id] ?? []) byId.set(s.id, s);
    return [...byId.values()].sort((a, b) => (b.sentAt ?? 0) - (a.sentAt ?? 0));
    // idKey resume ids
  }, [idKey, splitsBy]);

  useEffect(
    () =>
      services.subscribeClosingRules(setRules, (e) => {
        console.error("Erro ao ler as regras do fechamento:", e);
        setRulesFailed(true);
      }),
    [services],
  );
  useEffect(
    () =>
      services.subscribePaymentMethods(
        (list) => {
          setMethods(list);
          setMethodsFallback(false);
        },
        (e) => {
          console.error("Erro ao ler as formas de pagamento:", e);
          setMethods(DEFAULT_METHODS.filter((m) => m.active));
          setMethodsFallback(true);
        },
      ),
    [services],
  );
  // A equipe só é lida com a regra ligada (sem a leitura, a forma não aparece)
  useEffect(() => {
    if (!staffOn || !services.subscribeRepiqueStaff) return;
    return services.subscribeRepiqueStaff(setStaff, (e) => {
      console.error("Erro ao ler a equipe do Caixa:", e);
      setStaff([]);
    });
  }, [services, staffOn]);

  useEffect(() => {
    if (!undoAsk) return;
    const t = setTimeout(() => setUndoAsk(false), 4000);
    return () => clearTimeout(t);
  }, [undoAsk]);

  const selected = useMemo(() => ids.map((id) => openComandas.find((c) => c.id === id)).filter((c): c is Comanda => !!c), [idKey, openComandas]);
  // Comanda de dia anterior: quem fecha diz em que dia o pagamento entrou (o dia da conta no Caixa)
  const lateDay = payDayChoice(selected, Date.now());
  const [payDay, setPayDay] = useState<string | null>(null);
  const chosenDay = lateDay && payDay && (payDay === lateDay.comandaDay || payDay === lateDay.today) ? payDay : null;
  // Consumo do mês de cada pessoa (aviso ao escolher quem consumiu): o mês do dia de trabalho da conta
  const staffYm = (chosenDay ?? contaWorkday(selected, Date.now())).slice(0, 7);
  const staffMonth = useMemo(
    () => (services.fetchStaffMonth ? { ym: staffYm, fetch: (id: string) => services.fetchStaffMonth!(id, staffYm) } : undefined),
    [services, staffYm],
  );
  const loading = !rules || selected.some((c) => !orders[c.id]);
  const multi = selected.length > 1;

  // Ajustes que vieram com comanda de outra conta
  const lastIncoming = useRef(0);
  useEffect(() => {
    if (!incoming || incoming.nonce === lastIncoming.current) return;
    lastIncoming.current = incoming.nonce;
    if (incoming.adjustments.length) setAdjustments((list) => [...list, ...incoming.adjustments.filter((a) => !list.some((x) => x.id === a.id))]);
  }, [incoming]);
  // Uma comanda só, sem outra conta no grupo: "por comanda" não faz sentido
  const byComanda = selected.length > 1 || group.mates.length > 0;
  useEffect(() => {
    if (mode === "comanda" && !byComanda) setMode("livre");
  }, [mode, byComanda]);

  const billComandas: BillComanda[] = useMemo(
    () => selected.map((c) => ({ id: c.id, number: c.number, table: c.table, openedAt: c.openedAt ?? Date.now(), lines: billLinesFromOrders(orders[c.id] ?? []), aniversariante: c.aniversariante })),
    [selected, orders],
  );
  // Combos que juntam sozinhos: os do cadastro marcados para isso (e os antigos de Regras)
  const billRules = useMemo(() => (rules ? { ...rules, combos: combos.filter((c) => c.active) } : null), [rules, combos]);
  const bill = useMemo(() => (billRules ? computeBill(billComandas, billRules, adjustments, options) : null), [billComandas, billRules, adjustments, options]);
  const comboChoices = useMemo(
    () => (rules ? manualComboChoices(withAddedLines(billComandas, options.addedLines ?? []), rules, adjustments, options.manualCombos ?? []) : { lines: [], entradas: [] }),
    [billComandas, rules, adjustments, options.manualCombos, options.addedLines],
  );
  // Aviso no botão Montar combo: o que dá para montar e não junta sozinho
  const ready = useMemo(() => readyCombos(combos, comboChoices).map((c) => c.name), [combos, comboChoices]);
  // Combo montado na mão que não fecha mais (item saiu da conta, ganhou desconto...): sai, com aviso
  useEffect(() => {
    if (!bill || loading || !options.manualCombos?.length) return;
    const lost = options.manualCombos.filter((m) => !bill.rows.some((r) => r.manual && r.comboId === m.id));
    if (!lost.length) return;
    setOptions((o) => ({ ...o, manualCombos: (o.manualCombos ?? []).filter((m) => !lost.includes(m)) }));
    addAlert(`Combo desfeito${many ? ` na ${label}` : ""}: ${lost.map((m) => m.combo.name).join(", ")} (um item mudou na conta).`);
  }, [bill, loading, options.manualCombos, addAlert, many, label]);
  const buildCombo = (combo: AutoCombo, picks: ManualPick[]) => {
    setOptions((o) => ({ ...o, manualCombos: [...(o.manualCombos ?? []), { id: newId(), combo, picks }].slice(0, MAX_MANUAL_COMBOS) }));
    setBuilding(false);
  };
  const undoCombo = (row: BillRow) => {
    const id = row.comboId;
    if (!id) return;
    if (row.manual) setOptions((o) => ({ ...o, manualCombos: (o.manualCombos ?? []).filter((m) => m.id !== id) }));
    else setOptions((o) => ({ ...o, skipCombos: [...(o.skipCombos ?? []).filter((x) => x !== id), id] }));
  };

  const selectedIds = useMemo(() => selected.map((c) => c.id), [selected]);
  const liveMoves = useMemo(() => (bill ? cleanMoves(moves, bill.rows, selectedIds) : {}), [bill, moves, selectedIds]);
  // ── Item dividido com comanda de outra conta do grupo ──
  const outs = useMemo(() => (bill ? sharedOutOf(bill, options.shared) : []), [bill, options.shared]);
  const groupJson = JSON.stringify(group);
  useEffect(() => {
    if (!bill || loading || closing.current || (!hasShared(options) && !group.incoming.length)) return;
    const closed = new Set(group.closed);
    const r = syncShared(options.shared ?? [], {
      ids: selectedIds,
      isOpen: (id) => !closed.has(id) && openComandas.some((c) => c.id === id),
      isMate: (id) => group.mates.some((m) => m.id === id),
      isReady: (id) => group.ready.includes(id),
      incoming: group.incoming,
      rows: new Map(bill.rows.flatMap((x) => (x.share?.dir === "out" ? [[x.share.id, { key: x.key, lineId: x.lineId, to: x.share.to }] as const] : []))),
    });
    if (r.moved.length)
      setMoves((m) => {
        const next = { ...m };
        for (const x of r.moved) {
          const row = bill.rows.find((y) => y.key === x.key);
          const own = next[x.key] ?? (row?.comandaId && x.ownW > 0 ? { [row.comandaId]: x.ownW } : {});
          next[x.key] = { ...own, [x.comandaId]: x.w };
        }
        return next;
      });
    if (JSON.stringify(r.shared) === JSON.stringify(options.shared ?? [])) return;
    setOptions((o) => ({ ...o, shared: r.shared }));
    const names = [...new Set(r.undone.map((id) => bill.rows.find((x) => x.share?.id === id)?.label).filter(Boolean))];
    if (names.length) addAlert(`Divisão com a outra conta desfeita: ${names.join(", ")}.`);
    // groupJson resume group
  }, [bill, loading, options.shared, selectedIds, openComandas, groupJson, addAlert]);
  /** Pesos da linha nas comandas daqui e nas das outras contas (null = volta inteiro para cá). */
  const setShare = (row: BillRow, ownW: number, to: { mate: Mate; w: number }[] | null) =>
    setOptions((o) => {
      const list = o.shared ?? [];
      const cur = list.find((x): x is SharedOut => x.dir === "out" && x.id === row.share?.id);
      const kept = cur?.to.filter((t) => t.fixed) ?? [];
      const rest = list.filter((x) => !(x.dir === "out" && x.id === cur?.id));
      const next = [...kept, ...(to ?? []).filter((t) => t.w > 0).map((t) => ({ comandaId: t.mate.id, number: t.mate.number, w: t.w, cents: 0, serviceBaseCents: 0 }))];
      if (!next.length) return { ...o, shared: rest };
      const owner = row.comandaId ?? row.parts[0]?.comandaId ?? selectedIds[0];
      const number = selected.find((c) => c.id === owner)?.number ?? 0;
      return { ...o, shared: [...rest, { id: cur?.id ?? newId(), dir: "out", key: row.key, lineId: row.lineId, comandaId: owner, number, ownW, to: next }] };
    });

  const baseShares: SplitShare[] = useMemo(() => {
    if (!bill) return [];
    if (mode === "igual") return splitEqual(bill.totalCents, people).map((cents, i) => ({ label: `Pessoa ${i + 1}`, cents }));
    if (mode === "comanda") return splitByComanda(bill, selectedIds, liveMoves).map((cents, i) => ({ label: `Comanda ${selected[i]?.number ?? i + 1}`, cents }));
    if (mode === "itens") return splitByOwners(bill, owners, people).map((cents, i) => ({ label: `Pessoa ${i + 1}`, cents }));
    return [];
  }, [bill, mode, people, owners, selectedIds, selected, liveMoves]);
  // Alguém pagou mais que a parte: a sobra sai das outras (Igual divide de novo o resto)
  const split = useMemo(() => adjustSharesForPayments(baseShares, payments, mode), [baseShares, payments, mode]);
  const shares = split.shares;

  const paid = paidCents(payments);
  const total = bill?.totalCents ?? 0;
  const remaining = Math.max(0, total - paid);
  const overpaid = Math.max(0, paid - total);
  // Conta impressa fica salva sozinha: sair não perde nada
  // Algo que quem fecha mudou (fica salvo "em montagem" mesmo com uma comanda só)
  const hasChanges =
    adjustments.length > 0 ||
    payments.length > 0 ||
    (options.addedLines?.length ?? 0) > 0 ||
    (options.manualCombos?.length ?? 0) > 0 ||
    (options.skipCombos?.length ?? 0) > 0 ||
    hasShared(options) ||
    !options.service ||
    !options.autoCombos ||
    options.consumo === false;
  const dirty = !pendingId && hasChanges;
  const addLines = (lines: Omit<AddedLine, "id">[]) =>
    setOptions((o) => ({ ...o, addedLines: [...(o.addedLines ?? []), ...lines.map((l) => ({ ...l, id: newId() }))].slice(0, MAX_ADDED_LINES) }));
  // O que já está na conta, do mais pedido ao menos (Pôr na conta começa por aqui)
  const inBill = useMemo(() => {
    const n = new Map<number, number>();
    for (const l of billComandas.flatMap((c) => c.lines)) if (l.kind === "item" && l.code > 0) n.set(l.code, (n.get(l.code) ?? 0) + l.qty);
    return [...n.entries()].sort((a, b) => b[1] - a[1]).map(([code]) => code);
  }, [billComandas]);
  const templates = useMemo(
    () => (rules?.discounts ?? []).filter((t) => t.active).map((t) => ({ t, applied: adjustments.filter((a) => isFromTemplate(a, t)).length })),
    [rules, adjustments],
  );
  const toggleTemplate = (t: DiscountTemplate) => {
    if (adjustments.some((a) => isFromTemplate(a, t))) {
      setAdjustments((list) => list.filter((a) => !isFromTemplate(a, t)));
      return;
    }
    // Só o que está solto na conta: item dentro de combo continua no combo
    const fresh = applyTemplate(t, withAddedLines(billComandas, options.addedLines ?? []), adjustments, codeCategory, myName, newId, bill ? looseUnits(bill) : undefined);
    if (!fresh.length) return addAlert(`Nada nesta conta para o desconto ${t.name} (${templateScope(t)}), ou os itens já têm ajuste.`);
    setAdjustments((list) => [...list, ...fresh]);
  };
  const removeAdded = (row: BillRow) => {
    const id = addedLineId(row.lineId);
    setOptions((o) => ({ ...o, addedLines: (o.addedLines ?? []).filter((x) => x.id !== id) }));
    setAdjustments((list) => list.filter((a) => !(a.target.kind === "linha" && a.target.lineId === row.lineId)));
  };
  // Consumo da equipe não paga serviço: escolheu Descontar do repique numa conta sem
  // outro pagamento e sem dividir, o serviço sai (e volta se trocar de forma antes de lançar)
  const staffAutoOff = useRef(false);
  // Sem internet a conta não fecha (a gravação precisa do banco): aviso só quando cai
  const online = useOnline();
  const staffMethodChanged = (on: boolean) => {
    if (on && options.service && !payments.length && mode === "livre") {
      staffAutoOff.current = true;
      setOptions((o) => ({ ...o, service: false }));
      addAlert("Consumo da equipe: serviço retirado da conta.");
    } else if (!on && staffAutoOff.current && !payments.length) {
      staffAutoOff.current = false;
      setOptions((o) => ({ ...o, service: true }));
    }
  };
  const canFinish = !!bill && !loading && selected.length > 0 && paid === total && busy === null;
  const printSector = findSector(sectors, rules?.billSector) ?? sectors[0] ?? "Bar";
  const numberOf = (comandaId: string | null) => (multi && comandaId ? (selected.find((c) => c.id === comandaId)?.number ?? null) : null);

  const printRows = (paidWith?: { payments: Payment[]; shares: SplitShare[] }) =>
    bill ? billPrintRows(printableFromBill(bill), { serviceOn: options.service, shares: mode === "livre" ? undefined : (paidWith?.shares ?? shares), payments: paidWith?.payments }) : [];

  // ── Conta impressa: salva ao imprimir; depois, cada mudança grava sozinha ──
  const grupoFields = () => (grupo ? { grupo, grupoN } : { grupo: "", grupoN: 0 });
  const pendingState = () => ({
    comandaIds: selected.map((c) => c.id),
    numbers: selected.map((c) => c.number),
    tables: [...new Set(selected.map((c) => c.table))],
    options,
    adjustments,
    split: { mode, people, owners: ownersToList(owners), moves: movesToList(liveMoves) },
    payments,
    ...grupoFields(),
  });
  // Em montagem, a prévia (total e linhas) também vai: muda com pedido novo
  const draftSnapshot = () => (bill ? { ...splitSourceFrom(bill), byName: myName, orderCounts: Object.fromEntries(selected.map((c) => [c.id, orders[c.id]?.length ?? c.orderCount])) } : null);
  const stateJson = JSON.stringify([pendingState(), printed ? null : (draftSnapshot() ?? null)]);
  const lastSaved = useRef<string | null>(null);
  const saveNow = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!pendingId || !selected.length || closing.current || loading) return;
    if (lastSaved.current === null) {
      // Primeira vez: o que veio do banco já está gravado (a não ser o grupo, se a mesa foi separada agora)
      lastSaved.current = stateJson;
      if ((pending?.grupo ?? "") === (grupo ?? "") && (!grupo || pending?.grupoN === grupoN)) return;
    } else if (stateJson === lastSaved.current) return;
    const id = pendingId;
    const snap = printed ? null : draftSnapshot();
    const data = { ...pendingState(), ...(snap ? { printed: snap } : {}) };
    const json = stateJson;
    const run = () => {
      saveNow.current = null;
      if (closing.current) return;
      lastSaved.current = json;
      services.updatePendingConta(id, data).catch((e) => {
        console.error("Erro ao salvar a conta impressa:", e);
        setNotice("Não foi possível salvar as mudanças da conta. Confira a internet.");
      });
    };
    saveNow.current = run;
    const t = setTimeout(run, 600);
    return () => clearTimeout(t);
    // pendingState lê o mesmo que stateJson
  }, [stateJson, pendingId]);
  // Saiu da tela antes de gravar: grava na saída
  useEffect(() => () => saveNow.current?.(), []);

  const docFor = () =>
    bill
      ? pendingDocFrom({
          treino: selected.every((c) => c.treino),
          comandas: selected.map((c) => ({ id: c.id, number: c.number, table: c.table, orderCount: orders[c.id]?.length ?? c.orderCount })),
          options,
          adjustments,
          split: { mode, people, owners, moves: liveMoves },
          payments,
          bill,
          byName: myName,
          grupo,
          grupoN,
        })
      : null;

  // Juntou comandas (ou a mesa foi separada), ou mudou algo na conta: fica salva "em montagem"
  // (o Ao vivo mostra juntas, o garçom vê a conta junta, e nada do que foi feito se perde)
  const creatingDraft = useRef(false);
  useEffect(() => {
    if (pendingId || printed || closing.current || creatingDraft.current || loading || !bill || !selected.length) return;
    if (selected.length < 2 && !grupo && !hasChanges) return;
    const doc = docFor();
    if (!doc) return;
    creatingDraft.current = true;
    const json = stateJson;
    services
      .saveDraftConta(doc)
      .then((id) => {
        // O que mudou enquanto gravava sai na próxima gravação
        lastSaved.current = json;
        setPendingId(id);
      })
      .catch((e) => console.error("Erro ao guardar a conta junta:", e))
      .finally(() => (creatingDraft.current = false));
    // Só quando junta, separa, muda a primeira coisa (ou termina de carregar); o resto grava pelo efeito acima
  }, [selected.length, pendingId, printed, loading, !!bill, grupo, hasChanges]);
  // Voltou a ser uma comanda só, fora de grupo, sem nada mudado (sem imprimir): a conta em montagem some
  useEffect(() => {
    if (!pendingId || printed || selected.length !== 1 || grupo || hasChanges || closing.current) return;
    const id = pendingId;
    saveNow.current = null;
    lastSaved.current = null;
    setPendingId(null);
    services.deletePendingConta(id).catch((e) => console.error("Erro ao separar a conta:", e));
  }, [selected.length, pendingId, printed, grupo, hasChanges]);

  // Mudou desde a impressão: pedido novo (ou comanda juntada depois) e o total
  const changedSince = printed ? selected.filter((c) => !(c.id in printed.orderCounts) || (orders[c.id]?.length ?? c.orderCount) !== printed.orderCounts[c.id]).map((c) => c.number) : [];
  const lostSince = printed ? Object.keys(printed.orderCounts).filter((id) => !selected.some((c) => c.id === id)).length : 0;
  const totalChanged = !!printed && !!bill && !loading && bill.totalCents !== printed.totalCents;
  const changed = changedSince.length > 0 || totalChanged || lostSince > 0;

  // Divisões que já não mudam: a outra conta fechou (ou saiu da tela)
  const fixedShares = (options.shared ?? []).filter((x) => (x.dir === "out" ? x.to.some((t) => t.fixed) : !group.mates.some((m) => m.id === x.fromId)));
  // A casca sabe o que precisa (títulos, imprimir todas, sair)
  const summary: ContaSummary = {
    numbers: selected.map((c) => c.number),
    totalCents: total,
    remainingCents: remaining,
    paidCents: paid,
    hasPayments: payments.length > 0,
    printed: !!printed,
    changed,
    ready: !!bill && !loading,
    dirty,
    teste: canDiscount && teste,
    outs,
    fixed: fixedShares.length > 0,
    fixedIds: [...new Set(fixedShares.map((x) => x.comandaId))],
  };
  const summaryJson = JSON.stringify(summary);
  useEffect(() => {
    onSummary(slot.key, summary);
    // summaryJson resume o resumo
  }, [summaryJson, slot.key, onSummary]);

  async function undoPrinted() {
    if (!pendingId) return;
    if (!undoAsk) return setUndoAsk(true);
    setUndoAsk(false);
    try {
      saveNow.current = null;
      await services.deletePendingConta(pendingId);
      setPendingId(null);
      setPrinted(null);
      lastSaved.current = null;
      addAlert("Conta impressa desfeita. As comandas continuam abertas.");
    } catch (e) {
      console.error("Erro ao desfazer a conta impressa:", e);
      addAlert("Não foi possível desfazer. Confira a internet.");
    }
  }

  async function print() {
    if (!bill || loading || busy) return;
    setBusy("print");
    try {
      // Salva como conta impressa (aguardando pagamento) antes de imprimir
      const doc = docFor()!;
      try {
        saveNow.current = null;
        const id = await services.savePrintedConta(pendingId, doc);
        lastSaved.current = stateJson;
        setPendingId(id);
        setPrinted({ at: Date.now(), byName: myName, totalCents: bill.totalCents, orderCounts: doc.printed.orderCounts });
      } catch (e) {
        console.error("Erro ao salvar a conta impressa:", e);
        addAlert("A conta vai para a impressora, mas não ficou salva como impressa (confira a internet).");
      }
      await services.printConta({ sector: printSector, numbers: selected.map((c) => c.number), tables: selected.map((c) => c.table), rows: printRows() });
      addAlert(`${many ? `${label} enviada` : "Conta enviada"} para a impressora (${printSector}). Fica salva aguardando o pagamento.`);
    } catch (e) {
      console.error("Erro ao imprimir a conta:", e);
      addAlert(`Não foi possível mandar ${many ? `a ${label}` : "a conta"} para a impressora.`);
    } finally {
      setBusy(null);
    }
  }

  /** Fecha a conta; devolve o motivo se não fechou. `all`: vindo do Fechar todas (a forma do que falta, e sem um aviso por conta). */
  async function finish(all?: { method: CashMethod | null; print: boolean }): Promise<string | null> {
    const fail = (text: string) => {
      setError(text);
      return text;
    };
    if (!bill || !rules || loading) return fail("Ainda carregando os pedidos.");
    if (busy) return "A conta está ocupada. Tente de novo.";
    if (overpaid > 0) return fail(`Os pagamentos passam do total em ${formatBRL(overpaid)}. Tire um pagamento.`);
    // Fechar todas: o que falta entra agora, na forma escolhida (só fica se a conta fechar)
    const pays = all?.method ? [...payments, ...fillPayments(remaining, shares, payments, all.method, newId)] : payments;
    const paidShares = all?.method ? adjustSharesForPayments(baseShares, pays, mode).shares : shares;
    const left = Math.max(0, total - paidCents(pays));
    if (left > 0) return fail(`Falta registrar ${formatBRL(left)} em pagamentos.`);
    if (!online) return fail("Sem internet: a conta só fecha com a conexão de volta. Nada foi gravado.");
    if (lateDay && !chosenDay) return fail(`Comanda de ${dayLabel(lateDay.comandaDay)}: escolha em que dia o pagamento entrou.`);
    const cpfBad = cpfProblem(cpf);
    if (cpfBad) {
      setCpfError(cpfBad);
      return fail(`CPF na nota: ${cpfBad.toLowerCase()}. Corrija ou apague.`);
    }
    setBusy("close");
    setError("");
    closing.current = true;
    onClosing(slot.key, true);
    try {
      const doc = contaDocFrom({
        bill,
        treino: selected.every((c) => c.treino),
        teste: canDiscount && teste,
        cpf,
        comandas: selected,
        // Dia de trabalho da comanda; de dia anterior, o dia em que o pagamento entrou (escolhido)
        workday: chosenDay ?? contaWorkday(selected, Date.now()),
        ...(chosenDay && lateDay ? { comandaWorkday: lateDay.comandaDay } : {}),
        options,
        rules: billRules ?? rules,
        adjustments,
        split: { mode, shares: mode === "livre" ? [] : paidShares },
        payments: pays,
        closedBy: "",
        closedByName: "",
      });
      const contaId = await services.closeConta({ comandas: selected.map((c) => ({ ...c, orderCount: orders[c.id]?.length ?? c.orderCount })), doc, pendingId });
      // A divisão da mesa destas comandas já não serve (se falhar, só fica sobrando)
      for (const t of tableSplits) void services.deleteTableSplit(t.id).catch((e) => console.error("Erro ao apagar a divisão da mesa:", e));
      if (all ? all.print : printOnClose) {
        await services
          .printConta({ sector: printSector, numbers: selected.map((c) => c.number), tables: selected.map((c) => c.table), rows: printRows({ payments: pays, shares: paidShares }), contaId })
          .catch((e) => {
            console.error("Erro ao imprimir a conta fechada:", e);
            addAlert("A conta fechou, mas a impressão falhou. Dá para reimprimir na aba Contas.");
          });
      }
      const what = many ? `${label} fechada` : "Conta fechada";
      if (!all) addAlert(canDiscount && teste ? `${many ? `${label}: conta` : "Conta"} de teste fechada: ${formatBRL(bill.totalCents)} (fora das estatísticas).` : `${what}: ${formatBRL(bill.totalCents)}.`);
      onClosed(slot.key, { totalCents: bill.totalCents, numbers: selected.map((c) => c.number) });
      return null;
    } catch (e) {
      console.error("Erro ao fechar a conta:", e);
      closing.current = false;
      onClosing(slot.key, false);
      setBusy(null);
      return fail(errorText(e));
    }
  }

  useImperativeHandle(ref, () => ({
    print,
    methods: () => (payMethods ?? []).filter((m) => m.id !== STAFF_METHOD_ID),
    printOnClose: () => printOnClose,
    settle: (method: CashMethod | null, printAfter: boolean) => finish({ method, print: printAfter }),
    take: (comandaId: string) => {
      const lineIds = new Set(billLinesFromOrders(orders[comandaId] ?? []).map((l) => l.id));
      const mine = (a: Adjustment) => (a.target.kind === "entrada" && a.target.comandaId === comandaId) || (a.target.kind === "linha" && lineIds.has(a.target.lineId));
      const out = adjustments.filter(mine);
      if (out.length) setAdjustments((list) => list.filter((a) => !mine(a)));
      return out;
    },
    discard: async () => {
      closing.current = true;
      saveNow.current = null;
      if (pendingId) await services.deletePendingConta(pendingId).catch((e) => console.error("Erro ao apagar a conta vazia:", e));
    },
  }));

  /** O que a divisão da mesa traz, já somado ao que foi lançado aqui (o que veio da mesa entra uma vez só). */
  function fromTable(split: TableSplit) {
    const r = importTableSplit(
      split,
      payMethods ?? [],
      selected.map((c) => ({ id: c.id, number: c.number })),
    );
    const others = tableSplits.filter((s) => s.id !== split.id).flatMap((s) => s.payments);
    return { ...r, merged: mergeImported(payments, r.payments, others) };
  }
  /** Como a conta ficaria: total com os 10% como na mesa, e o que estaria pago. */
  function tableSplitPreview(split: TableSplit) {
    if (!bill || !billRules) return null;
    const totalCents = split.service === undefined || split.service === options.service ? bill.totalCents : computeBill(billComandas, billRules, adjustments, { ...options, service: split.service }).totalCents;
    return { totalCents, paidCents: paidCents(fromTable(split).merged) };
  }
  function applyTableSplit(split: TableSplit) {
    if (!payMethods) return;
    const r = fromTable(split);
    setMode(r.mode === "comanda" && !byComanda ? "livre" : r.mode);
    setPeople(Math.max(2, r.people));
    setOwners(r.owners);
    setMoves(r.moves);
    const service = r.service;
    if (service !== undefined) setOptions((o) => ({ ...o, service }));
    setPayments(r.merged);
    setError("");
    if (r.unmatched.length)
      addAlert(
        `Sem forma de pagamento ativa no Caixa para ${[...new Set(r.unmatched.map((u) => CASH_KINDS.find((k) => k.id === u.kind)?.label ?? u.kind))].join(", ")}: lance na mão (${r.unmatched.map((u) => `${formatBRL(u.amountCents)} de ${u.person}`).join("; ")}).`,
      );
  }

  function applyAdjust(a: { mode: AdjustMode; amount: number; qty: number; reason: string }) {
    if (!editing) return;
    const existing = editing.kind === "conta" ? null : editing.row.adjustment;
    const target: Adjustment["target"] =
      editing.kind === "linha" ? { kind: "linha", lineId: editing.row.lineId ?? "", qty: a.qty } : editing.kind === "entrada" ? { kind: "entrada", comandaId: editing.row.comandaId ?? "" } : { kind: "conta" };
    const adj: Adjustment = { id: existing?.id ?? newId(), target, mode: a.mode, amount: a.amount, reason: a.reason, byName: myName };
    setAdjustments((list) => (existing ? list.map((x) => (x.id === existing.id ? adj : x)) : [...list, adj]));
    setEditing(null);
  }

  // Atalhos: só a conta escolhida
  const free = active && !editing && !building && !adding;
  useShortcut("fechar.adicionar", () => setAdding(true), free && !!bill);
  useShortcut("fechar.fechar", () => void finish(), free);
  useShortcut("fechar.servico", () => setOptions((o) => ({ ...o, service: !o.service })), free);
  useShortcut("fechar.combos", () => setOptions((o) => ({ ...o, autoCombos: !o.autoCombos })), free);
  useShortcut("fechar.montar", () => setBuilding(true), free && !!bill && combos.length > 0);
  useShortcut("fechar.consumo", () => setOptions((o) => ({ ...o, consumo: o.consumo === false })), free && !!bill?.consumo.ruleOn);
  useShortcut("fechar.desconto", () => setEditing({ kind: "conta" }), free && canDiscount);
  useShortcut(
    "fechar.valor",
    () => {
      amountRef.current?.focus();
      amountRef.current?.select();
    },
    free,
  );
  useShortcut("fechar.imprimir", () => void print(), free);
  const printKey = useShortcutLabel("fechar.imprimir");
  const finishKey = useShortcutLabel("fechar.fechar");

  const freeUnits = (lineId: string | null) => (bill?.rows ?? []).filter((r) => r.lineId === lineId && !r.adjustment).reduce((s, r) => s + r.qty, 0);

  // ── Avisos do topo (conta escolhida) ──
  const top = (
    <>
      {printed && (
        <div className="mx-auto mt-2 flex max-w-6xl flex-col gap-1.5">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-primary-gold/70">
            <span className="text-amber-200">
              Impressa{printed.at ? ` às ${new Date(printed.at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : ""}
              {printed.byName && ` por ${printed.byName}`}
            </span>
            <button
              type="button"
              onClick={() => void undoPrinted()}
              className={`cursor-pointer rounded px-1.5 py-0.5 underline-offset-2 hover:underline ${undoAsk ? "bg-invalid-color/15 font-semibold text-invalid-color" : "text-primary-gold/65"}`}
            >
              {undoAsk ? "Desfazer mesmo? (as comandas continuam abertas)" : "Desfazer"}
            </button>
          </p>
          {changed && (
            <p role="alert" className="rounded-lg border border-orange-300/35 bg-orange-300/[0.07] px-2.5 py-1.5 text-xs text-orange-200">
              Mudou desde a impressão
              {changedSince.length > 0 && `: pedido novo na ${changedSince.length === 1 ? "comanda" : "comandas"} ${changedSince.join(", ")}`}
              {lostSince > 0 && !changedSince.length && ": comanda saiu da conta"}
              {totalChanged && bill && ` (impressa: ${formatBRL(printed.totalCents)} · agora: ${formatBRL(bill.totalCents)})`}. Imprima de novo antes de cobrar ({printKey}).
            </p>
          )}
        </div>
      )}
      {notice && (
        <p role="alert" className="mx-auto mt-1.5 max-w-6xl text-xs text-orange-300">
          {notice}
        </p>
      )}
    </>
  );

  // ── Quem paga o quê: na área grande; no celular, uma aba por vez ──
  const board = mode === "comanda" || mode === "itens";
  const view = tab === "divisao" && !board ? "consumo" : tab;
  const TABS = [["consumo", "Consumo"], ...(board ? [["divisao", "Quem paga"]] : []), ["pagar", "Pagamento"]] as [typeof tab, string][];
  const tabBar = (
    <div role="tablist" aria-label="Partes do fechamento" className={`sticky top-0 z-20 -mt-1 grid auto-cols-fr grid-flow-col gap-1 rounded-xl border border-primary-gold/15 bg-[#14110e] p-1 ${board ? "" : "lg:hidden"}`}>
      {TABS.map(([id, text]) => (
        <button key={id} type="button" role="tab" aria-selected={view === id} onClick={() => setTab(id)} className={`min-h-10 cursor-pointer rounded-lg px-2 text-sm font-semibold transition-colors ${id === "pagar" ? "lg:hidden" : ""} ${view === id ? "bg-primary-gold/20 text-primary-gold" : "text-primary-gold/70 hover:text-primary-gold"} ${id === "consumo" && view === "pagar" ? "lg:bg-primary-gold/20 lg:text-primary-gold" : ""}`}>
          {text}
        </button>
      ))}
    </div>
  );
  const cols = mode === "comanda" ? selected.map((c) => ({ id: c.id, label: String(c.number) })) : Array.from({ length: people }, (_, i) => ({ id: String(i), label: String(i + 1) }));
  // Comandas das outras contas do grupo (e as que já fecharam depois de pagar uma parte)
  const outside: Mate[] =
    mode === "comanda"
      ? [...group.mates, ...[...new Map((bill?.rows ?? []).flatMap((r) => (r.share?.to ?? []).filter((t) => t.fixed).map((t) => [t.comandaId, { id: t.comandaId, number: t.number, conta: 0 }] as const))).values()]]
      : [];
  const boardView = bill && board && (
    <SplitBoard
      outside={outside.map((m) => ({ id: m.id, label: String(m.number), name: m.conta ? `Conta ${m.conta}` : "fechada" }))}
      outsideOf={(r) => {
        const of = outside.map((m) => r.share?.to.find((t) => t.comandaId === m.id));
        return { weights: of.map((t) => t?.w ?? 0), amounts: of.map((t) => t?.cents ?? 0), fixed: outside.map((m, i) => of[i]?.fixed === true || !m.conta) };
      }}
      rows={mode === "comanda" ? [...bill.rows].sort((a, b) => (rowOwner(a, selectedIds) ?? 99) - (rowOwner(b, selectedIds) ?? 99)) : bill.rows}
      columns={cols}
      totals={baseShares.map((s) => s.cents)}
      units={mode === "comanda"}
      groupOf={mode === "comanda" ? (r) => { const o = rowOwner(r, selectedIds); return o === null ? "Da conta toda" : `Da ${selected[o]?.number}`; } : undefined}
      help={mode === "comanda" ? (selected.length > 1 ? "Aceso é quem paga. Para dividir um item, acenda as outras comandas." : "Para dividir um item com quem está em outra conta do grupo, toque em dividir com outra conta.") : "Acenda quem consumiu cada item. Tudo aceso: o valor é dividido por todos."}
      weightsOf={(r) => {
        if (mode === "itens") {
          const who = owners[r.key] ?? [];
          return { weights: cols.map((_, i) => (!who.length || who.includes(i) ? 1 : 0)), moved: false };
        }
        const m = liveMoves[r.key];
        const o = rowOwner(r, selectedIds);
        // Ninguém daqui paga: tudo ficou com as comandas da outra conta
        const none = r.share?.dir === "out" && r.share.ownW === 0;
        return { weights: selectedIds.map((id, i) => (none ? 0 : m ? (m[id] ?? 0) : o === null ? 1 : i === o ? 1 : 0)), moved: !!m || r.share?.dir === "out" };
      }}
      onWeights={(r, w) => {
        if (mode === "itens") {
          const who = (w ?? []).flatMap((x, i) => (x ? [i] : []));
          return setOwners({ ...owners, [r.key]: who.length === cols.length ? [] : who });
        }
        const next = { ...liveMoves };
        const o = rowOwner(r, selectedIds);
        const own = w?.slice(0, selectedIds.length) ?? [];
        const ownW = own.reduce((a, b) => a + b, 0);
        if (r.share?.dir !== "in" && (r.share || w?.slice(selectedIds.length).some(Boolean))) setShare(r, ownW, w ? outside.flatMap((m, i) => (m.conta ? [{ mate: m, w: w[selectedIds.length + i] ?? 0 }] : [])) : null);
        if (!ownW || (o !== null && own.every((x, i) => (i === o ? x > 0 : !x)))) delete next[r.key];
        else next[r.key] = Object.fromEntries(selectedIds.map((id, i) => [id, own[i]] as const).filter(([, x]) => x > 0));
        setMoves(next);
      }}
      onReset={() => {
        setMoves({});
        setOptions((o) => ({ ...o, shared: (o.shared ?? []).filter((x) => x.dir === "in" || x.to.some((t) => t.fixed)) }));
      }}
      onPay={() => setTab("pagar")}
    />
  );

  // ── Pagamento (coluna da direita, conta escolhida) ──
  const side = (
    <div className={`flex flex-col gap-3 ${view === "pagar" ? "" : "max-lg:hidden"}`}>
      {tableSplits.length > 0 && (
        <TableSplitBanner
          splits={tableSplits}
          comandas={selected.map((c) => ({ id: c.id, number: c.number }))}
          preview={tableSplitPreview}
          serviceOn={options.service}
          ready={!!bill && !!payMethods && !loading}
          payments={payments}
          onUse={applyTableSplit}
          onJoin={onJoinNumber}
          joining={false}
        />
      )}
      {bill && payMethods ? (
        <PaymentArea
          ref={amountRef}
          title={many ? `Pagamento da ${label}` : "Pagamento"}
          shortcutsOn={free}
          bill={bill}
          methods={payMethods}
          staff={staff}
          staffMonth={staffMonth}
          teste={teste}
          mode={mode}
          onMode={(m) => {
            setMode(m);
            if (m === "comanda" || m === "itens") setTab("divisao");
          }}
          boardOpen={view === "divisao"}
          onBoard={() => setTab(view === "divisao" ? "consumo" : "divisao")}
          people={people}
          onPeople={setPeople}
          shares={shares}
          over={split.over}
          absorbedBy={split.absorbedBy}
          payments={payments}
          remaining={remaining}
          byComanda={byComanda}
          onStaffMethod={staffMethodChanged}
          onAdd={(p) => {
            // Pagamento lançado: o serviço que saiu pelo consumo da equipe fica fora
            staffAutoOff.current = false;
            setPayments((list) => [...list, p]);
            setError("");
          }}
          onRemove={(id) => setPayments((list) => list.filter((p) => p.id !== id))}
          onForm={(id, m) => setPayments((list) => list.map((p) => (p.id === id ? { ...p, methodId: m.id, methodName: m.name } : p)))}
        />
      ) : (
        <div className="h-40 animate-pulse rounded-2xl bg-primary-gold/5" />
      )}
      {(() => {
        const birth = !!services.setComandaAniversariante && !!bill && (bill.rows.some((r) => r.type === "entrada") || selected.some((c) => c.aniversariante));
        const marked = selected.filter((c) => c.aniversariante);
        const showCpf = cpfOpen || !!cpfError;
        const small = "flex h-10 flex-auto cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-3 text-sm transition-colors";
        const off = "border-primary-gold/15 text-primary-gold/75 hover:border-primary-gold/45 hover:text-primary-gold";
        return (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap gap-2">
              <button type="button" aria-expanded={showCpf} onClick={() => setCpfOpen((v) => !v)} className={`${small} ${cpf || showCpf ? "border-primary-gold/45 text-primary-gold" : off}`}>
                <LuIdCard size={15} aria-hidden /> {cpf && !showCpf ? <span className="font-mono tabular-nums">{cpf}</span> : "CPF na nota"}
              </button>
              {birth && (
                <button type="button" aria-expanded={birthOpen} onClick={() => setBirthOpen((v) => !v)} className={`${small} ${marked.length ? "border-pink-300/45 text-pink-100" : birthOpen ? "border-primary-gold/45 text-primary-gold" : off}`}>
                  <LuCake size={15} aria-hidden /> Aniversariante{marked.length > 0 && multi && <span className="font-mono">{marked.map((c) => c.number).join(", ")}</span>}
                </button>
              )}
            </div>
            {birth && birthOpen && <Aniversariantes comandas={selected} onToggle={(c, on) => services.setComandaAniversariante!(c.id, on)} />}
            {showCpf && (
              <div className="flex flex-col gap-1.5">
                <input
                  autoFocus
                  value={cpf}
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="000.000.000-00"
                  aria-label="CPF na nota (opcional)"
                  aria-invalid={!!cpfError}
                  aria-describedby={`close-cpf-hint-${slot.key}`}
                  onChange={(e) => {
                    setCpf(maskCpf(e.target.value));
                    setCpfError("");
                  }}
                  onBlur={() => setCpfError(cpfProblem(cpf) ?? "")}
                  className={`h-11 rounded-lg border bg-secondary-black px-3 font-mono text-base tabular-nums text-primary-gold outline-none placeholder:text-primary-gold/45 ${cpfError ? "border-orange-300/70" : "border-primary-gold/25 focus:border-primary-gold"}`}
                />
                <p id={`close-cpf-hint-${slot.key}`} className={`text-[11px] ${cpfError ? "text-orange-300" : cpf && !cpfProblem(cpf) ? "text-emerald-300/80" : "text-primary-gold/60"}`}>
                  {cpfError || (cpf && !cpfProblem(cpf) ? "CPF certo." : "Dá para pôr depois, na aba Contas.")}
                </p>
              </div>
            )}
          </div>
        );
      })()}
      {lateDay && (
        <fieldset className="flex flex-col gap-2 rounded-2xl border border-orange-300/35 bg-orange-300/[0.05] px-3.5 py-3">
          <legend className="sr-only">Em que dia o pagamento entrou</legend>
          <p className="text-sm font-semibold text-orange-100">Em que dia o pagamento entrou?</p>
          <p className="text-[11px] leading-relaxed text-orange-100/75">
            {selected.length > 1 ? "As comandas abriram" : "A comanda abriu"} em {dayLabel(lateDay.comandaDay)}. A conta entra no Caixa do dia escolhido: no dia da comanda se o cliente pagou naquele dia e só não fecharam no sistema; hoje se o pagamento foi agora.
          </p>
          <div role="radiogroup" aria-label="Dia do pagamento" className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {[
              { day: lateDay.comandaDay, label: `${dayLabel(lateDay.comandaDay)}`, hint: "dia da comanda" },
              { day: lateDay.today, label: `Hoje, ${dayLabel(lateDay.today)}`, hint: "pagou agora" },
            ].map((o) => (
              <button
                key={o.day}
                type="button"
                role="radio"
                aria-checked={chosenDay === o.day}
                onClick={() => {
                  setPayDay(o.day);
                  setError("");
                }}
                className={`flex min-h-11 cursor-pointer flex-col items-start justify-center rounded-lg border px-3 py-1.5 text-left text-sm transition-colors [overflow-wrap:anywhere] ${
                  chosenDay === o.day ? "border-primary-gold bg-primary-gold font-semibold text-primary-black" : "border-primary-gold/25 text-primary-gold/80 hover:border-primary-gold/55"
                }`}
              >
                {o.label}
                <span className={`text-[11px] font-normal ${chosenDay === o.day ? "text-primary-black/70" : "text-primary-gold/55"}`}>{o.hint}</span>
              </button>
            ))}
          </div>
        </fieldset>
      )}
      {methodsFallback && (
        <p className="text-[11px] leading-relaxed text-orange-200/80">Formas de pagamento do Caixa indisponíveis: usando a lista padrão.</p>
      )}
    </div>
  );

  // ── Rodapé (conta escolhida) ──
  const foot = (
    <>
      {!online && (
        <p role="status" className="basis-full rounded-lg border border-orange-300/40 bg-orange-300/[0.08] px-3 py-2 text-xs leading-relaxed text-orange-100">
          <strong>Sem internet.</strong> Dá para conferir a conta e cobrar; fechar só quando a conexão voltar (os pagamentos lançados aqui continuam na tela).
        </p>
      )}
      <div className="flex flex-col leading-tight">
        <span className="text-xl font-bold text-primary-gold tabular-nums">
          {many && <span className="mr-1.5 text-xs font-semibold uppercase tracking-wider text-primary-gold/60 max-sm:block max-sm:text-[10px]">{label}</span>}
          {formatBRL(total)}
        </span>
        <span className={`text-xs tabular-nums empty:hidden ${overpaid ? "text-orange-300" : remaining === 0 ? "text-emerald-300" : "text-primary-gold/70"}`}>
          {overpaid ? `Pago a mais: ${formatBRL(overpaid)}` : remaining === 0 ? "Tudo pago" : paid > 0 ? `Falta ${formatBRL(remaining)}` : ""}
        </span>
      </div>
      {error && (
        <p role="alert" className="order-last basis-full text-sm text-orange-300 sm:order-none sm:basis-auto sm:flex-1">
          {error}
        </p>
      )}
      <div className="ml-auto flex items-center gap-2">
        <QuietMenu label="Mais opções" className={`flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl border transition-colors ${teste ? "border-violet-300/60 text-violet-200" : "border-primary-gold/15 text-primary-gold/75 hover:border-primary-gold/45"}`} button={<LuEllipsis size={18} aria-hidden />}>
          {() => (
            <>
              <MenuCheck on={printOnClose} label="Imprimir ao fechar" hint="A via com os pagamentos" onToggle={() => setPrintOnClose((v) => !v)} />
              {canDiscount && <MenuCheck on={teste} label="Conta de teste" hint="Fica fora das vendas e do total do dia" onToggle={() => setTeste((v) => !v)} />}
            </>
          )}
        </QuietMenu>
        <button
          type="button"
          disabled={!bill || loading || busy !== null}
          onClick={() => void print()}
          aria-label={many ? `Imprimir a ${label}` : "Imprimir a conta"}
          title={printed ? "Imprimir de novo" : "Imprimir"}
          className="relative flex h-11 min-w-11 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-primary-gold/25 text-sm text-primary-gold/85 transition-colors hover:border-primary-gold disabled:opacity-40 sm:px-4"
        >
          {busy === "print" ? <LuLoaderCircle size={16} className="animate-spin" /> : <LuPrinter size={16} />}
          <span className="max-sm:hidden">{printed ? "Imprimir de novo" : "Imprimir"}</span>
          <Key>{printKey}</Key>
        </button>
      </div>
      <button
        type="button"
        disabled={!canFinish}
        onClick={() => void finish()}
        aria-label={many ? `Fechar a ${label}` : "Fechar conta"}
        className="relative flex h-11 cursor-pointer items-center gap-2 rounded-xl bg-primary-gold px-4 text-sm font-bold text-primary-black transition hover:brightness-105 disabled:cursor-not-allowed disabled:bg-primary-gold/15 disabled:text-primary-gold/55 sm:px-5"
      >
        {busy === "close" ? <LuLoaderCircle size={15} className="animate-spin" /> : null}
        Fechar<span className="-ml-1 max-sm:hidden">{many ? `a ${label}` : "a conta"}</span>
        <Key>{finishKey}</Key>
      </button>
    </>
  );

  const lines =
    loading || !bill ? (
      <div className="flex flex-col gap-2" aria-busy="true">
        <div className="h-14 animate-pulse rounded-xl bg-primary-gold/5" />
        <div className="h-14 animate-pulse rounded-xl bg-primary-gold/5" />
        <div className="h-32 animate-pulse rounded-2xl bg-primary-gold/5" />
      </div>
    ) : (
      <BillLines
        bill={bill}
        numberOf={numberOf}
        canAdjust={canDiscount}
        onAdjust={(row) => setEditing({ kind: row.type === "entrada" ? "entrada" : "linha", row })}
        serviceOn={options.service}
        onToggleService={() => setOptions((o) => ({ ...o, service: !o.service }))}
        combosOn={options.autoCombos}
        hasCombos={!!billRules?.combos.length}
        onToggleCombos={() => setOptions((o) => ({ ...o, autoCombos: !o.autoCombos }))}
        skippedCombos={(billRules?.combos ?? []).filter((c) => options.skipCombos?.includes(c.id))}
        onUndoCombo={undoCombo}
        onBuildCombo={combos.length ? () => setBuilding(true) : undefined}
        readyCombos={ready}
        onRestoreCombo={(id) => setOptions((o) => ({ ...o, skipCombos: (o.skipCombos ?? []).filter((x) => x !== id) }))}
        consumoOn={options.consumo !== false}
        onToggleConsumo={() => setOptions((o) => ({ ...o, consumo: o.consumo === false }))}
        onContaDiscount={() => setEditing({ kind: "conta" })}
        onRemoveContaAdjustment={(id) => setAdjustments((list) => list.filter((a) => a.id !== id))}
        onAddToBill={() => setAdding(true)}
        onRemoveAdded={removeAdded}
        onUndoShare={(row) => setShare(row, 1, null)}
        templates={templates}
        onToggleTemplate={toggleTemplate}
      />
    );

  // Comanda de teste marcada: o aviso fica no topo, explicando o que muda
  const testNotice = teste ? (
    <div role="note" className="flex flex-wrap items-start gap-x-3 gap-y-2 rounded-xl border border-dashed border-violet-300/55 bg-[repeating-linear-gradient(135deg,rgba(196,181,253,0.08)_0_10px,transparent_10px_20px)] px-3.5 py-3 text-xs leading-relaxed text-violet-100/90">
      <LuFlaskConical size={15} aria-hidden className="mt-0.5 shrink-0 text-violet-200" />
      <p className="min-w-0 flex-1">
        <strong className="font-semibold text-violet-100">Comanda de teste.</strong> Não conta como venda: fica fora do total do dia, do Resumo e das estatísticas, e não leva consumo da
        equipe para o repique. Depois, dá para apagar em Pedidos → Contas.
      </p>
      <button
        type="button"
        onClick={() => setTeste(false)}
        className="shrink-0 cursor-pointer rounded-lg border border-violet-300/40 px-2.5 py-1 text-[11px] font-semibold text-violet-100 transition-colors hover:border-violet-300/80 hover:bg-violet-300/10"
      >
        Não é teste
      </button>
    </div>
  ) : null;

  return (
    <>
      {many ? (
        <section
          aria-label={`${label}: comandas ${selected.map((c) => c.number).join(", ")}`}
          hidden={!active}
          className={active ? "flex flex-col gap-3" : "hidden"}
        >
          {(ordersFailed || rulesFailed) && (
            <p className="rounded-xl border border-orange-300/30 px-3 py-2 text-xs text-orange-200">
              {rulesFailed ? "Não foi possível ler as regras do fechamento." : "Não foi possível ler os pedidos."} Confira a internet e se as regras do banco foram publicadas.
            </p>
          )}
          {testNotice}
          {tabBar}
          {view === "divisao" ? boardView : <div className={view === "pagar" ? "max-lg:hidden" : ""}>{lines}</div>}
        </section>
      ) : (
        <>
          {(ordersFailed || rulesFailed) && (
            <p className="rounded-xl border border-orange-300/30 px-3 py-2 text-xs text-orange-200">
              {rulesFailed ? "Não foi possível ler as regras do fechamento." : "Não foi possível ler os pedidos."} Confira a internet e se as regras do banco foram publicadas.
            </p>
          )}
          {testNotice}
          {tabBar}
          {view === "divisao" ? boardView : <div className={view === "pagar" ? "max-lg:hidden" : ""}>{lines}</div>}
        </>
      )}

      {active && targets.top && createPortal(top, targets.top)}
      {active && targets.side && createPortal(side, targets.side)}
      {active && targets.foot && createPortal(foot, targets.foot)}
      {active && teste && createPortal(<TestAura />, document.body)}

      {adding && (
        <AddToBill menu={menu} codeCategory={codeCategory} inBill={inBill} room={MAX_ADDED_LINES - (options.addedLines?.length ?? 0)} comandas={selected.map((c) => ({ id: c.id, number: c.number }))} byName={myName} onAdd={addLines} onClose={() => setAdding(false)} />
      )}
      {building && bill && (
        <ComboBuilder combos={combos} choices={comboChoices} multi={multi} onApply={buildCombo} onClose={() => setBuilding(false)} />
      )}
      {editing && bill && (
        <AdjustSheet
          title={editing.kind === "conta" ? `Desconto na ${many ? label : "conta"} toda` : `${editing.row.qty}x ${editing.row.label}`}
          subtitle={editing.kind === "conta" ? `Subtotal ${formatBRL(bill.subtotalCents)}` : editing.kind === "entrada" ? "Entrada (ex.: aniversariante não paga)" : `${formatBRL(wholeGross(editing.row) / editing.row.qty)} cada`}
          kind={editing.kind}
          unitCents={editing.kind === "conta" ? bill.subtotalCents - bill.contaDiscountCents : editing.kind === "entrada" ? wholeGross(editing.row) : wholeGross(editing.row) / editing.row.qty}
          maxQty={editing.kind === "linha" ? (editing.row.adjustment ? editing.row.qty + freeUnits(editing.row.lineId) : editing.row.qty) : 1}
          existing={editing.kind === "conta" ? null : editing.row.adjustment}
          onApply={applyAdjust}
          onRemove={
            editing.kind !== "conta" && editing.row.adjustment
              ? () => {
                  const id = editing.row.adjustment?.id;
                  setAdjustments((list) => list.filter((a) => a.id !== id));
                  setEditing(null);
                }
              : undefined
          }
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}
