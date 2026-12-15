"use client";

/**
 * Fechar a conta (Pedidos → Ao vivo), em tela cheia por cima da página: a conta
 * já com entrada, combos automáticos, desconto por consumo e serviço; juntar
 * comandas; ajustes do gerente; dividir; pagamentos; imprimir e fechar.
 * Teclado: Esc sai (duas vezes se já tem ajuste ou pagamento). Atalhos que dá
 * para trocar (ajuda: "?"): Alt+J juntar comanda; Alt+S serviço; Alt+C combos;
 * Alt+M montar combo; Alt+U desconto por consumo; Alt+O desconto na conta (Alt+D é do navegador); Alt+V valor do pagamento;
 * Alt+P imprimir a conta; Ctrl+Enter fechar.
 * Divisão levada da Calculadora (garçom na mesa): aviso "Divisão da mesa…
 * Usar", que preenche a divisão e os pagamentos; ao fechar, ela é apagada.
 */
import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { LuLoaderCircle, LuPlus, LuPrinter, LuReceiptText, LuUnlink, LuX } from "react-icons/lu";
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
} from "@/pedidos/bill";
import type { AutoCombo, ClosingRules } from "@/pedidos/closingRules";
import { manualComboChoices, MAX_MANUAL_COMBOS, type ManualPick } from "@/pedidos/manualCombo";
import { contaWorkday, dayLabel, sameWorkday, workdayDate } from "@/pedidos/workday";
import { findSector } from "@/pedidos/config";
import { cpfProblem, maskCpf } from "@/pedidos/cpfNota";
import { billPrintRows, contaDocFrom, MAX_COMANDAS_PER_CONTA, paidCents, printableFromBill, type Payment, type SplitMode, type SplitShare } from "@/pedidos/contas";
import { parseComandaInput, type Comanda, type ComandaOrder } from "@/pedidos/orders";
import { formatBRL } from "@/rental/money";
import type { openEmptyComanda, subscribeComandaOrders } from "@/services/repositories/ComandaRepository";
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
  updatePendingConta,
} from "@/services/repositories/ContaRepository";
import { cleanMoves, movesToList, splitByComanda, type ComandaMoves } from "@/pedidos/comandaSplit";
import { ownersToList, pendingDocFrom, splitSourceFrom, type PendingConta } from "@/pedidos/pendingConta";
import { importTableSplit, type TableSplit } from "@/pedidos/tableSplit";
import { kindMethods } from "@/pedidos/payKinds";
import type { deleteTableSplit, subscribeTableSplits } from "@/services/repositories/TableSplitRepository";
import { CASH_KINDS } from "@/caixa/types";
import { applyTemplate, freeUnits as looseUnits, isFromTemplate, templateScope, type DiscountTemplate } from "@/pedidos/discountTemplates";
import AddToBill, { type MenuPick } from "./addToBill";
import AdjustSheet from "./adjustSheet";
import BillLines from "./billLines";
import ComboBuilder from "./comboBuilder";
import { LayerContext, useLayerKeys } from "../../lancar/layers";
import PaymentArea from "./paymentArea";
import TableSplitBanner from "./tableSplitBanner";
import { useShortcut, useShortcutLabel } from "../shortcuts";

/** O que a tela usa do banco (a página passa o de verdade). */
export type CloseServices = {
  subscribeComandaOrders: typeof subscribeComandaOrders;
  subscribeClosingRules: typeof subscribeClosingRules;
  subscribePaymentMethods: typeof subscribePaymentMethods;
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
  deleteTableSplit: typeof deleteTableSplit;
};

type Props = {
  first: Comanda;
  /** Já juntar estas também (atalho "1001,1002" ou a mesa). */
  alsoJoin?: Comanda[];
  /** Comandas abertas, ao vivo (para juntar e para saber se alguma fechou em outro lugar). */
  openComandas: Comanda[];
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
  /** Conta impressa (aguardando pagamento) desta comanda: retoma como estava. */
  pending?: PendingConta | null;
  /** 2+ comandas: abre as Contas da mesa com elas (cada uma ganha o número da conta). */
  onSeparate?: (list: Comanda[]) => void;
  onClose: () => void;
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

export default function CloseBill({ first, alsoJoin = [], openComandas, sectors, services, canDiscount, myName, combos, menu, codeCategory, pending = null, onSeparate, onClose }: Props) {
  const { addAlert } = useAlert();
  // Conta impressa: começa com as comandas dela que ainda estão abertas
  const [ids, setIds] = useState<string[]>(() => {
    const open = pending ? pending.comandaIds.filter((id) => openComandas.some((c) => c.id === id)) : [];
    const base = open.includes(first.id) ? open : [first.id, ...open];
    return [...base, ...alsoJoin.map((c) => c.id).filter((id) => !base.includes(id))].slice(0, MAX_COMANDAS_PER_CONTA);
  });
  const [orders, setOrders] = useState<Record<string, ComandaOrder[]>>({});
  const [ordersFailed, setOrdersFailed] = useState(false);
  const [rules, setRules] = useState<ClosingRules | null>(null);
  const [rulesFailed, setRulesFailed] = useState(false);
  const [methods, setMethods] = useState<CashMethod[] | null>(null);
  const [methodsFallback, setMethodsFallback] = useState(false);
  // Regra "só o tipo": Dinheiro, Crédito, Débito, Pix (a forma é separada no Caixa)
  const payMethods = useMemo(() => (methods && rules?.payByKind ? kindMethods(methods) : methods), [methods, rules?.payByKind]);
  const [adjustments, setAdjustments] = useState<Adjustment[]>(pending?.adjustments ?? []);
  const [options, setOptions] = useState<BillOptions>(pending?.options ?? { service: true, autoCombos: true, consumo: true, skipCombos: [] });
  const [mode, setMode] = useState<SplitMode>(pending?.split.mode ?? "livre");
  const [people, setPeople] = useState(pending?.split.people ?? 2);
  const [owners, setOwners] = useState<Record<string, number[]>>(pending?.split.owners ?? {});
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
  const [join, setJoin] = useState("");
  const [joinError, setJoinError] = useState("");
  // Número sem comanda aberta: oferece abrir só com a entrada (não pediu nada)
  const [emptyOffer, setEmptyOffer] = useState<number | null>(null);
  const [openingEmpty, setOpeningEmpty] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const joinRef = useRef<HTMLInputElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const closing = useRef(false);

  useEffect(() => box.current?.focus({ preventScroll: true }), []);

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

  // Divisões da mesa (Calculadora) que citam alguma comanda desta conta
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
  }, [ids, splitsBy]);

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

  // Comanda fechada em outro lugar sai da conta (com aviso)
  useEffect(() => {
    if (closing.current) return;
    const gone = ids.filter((id) => !openComandas.some((c) => c.id === id));
    if (!gone.length) return;
    setIds((list) => list.filter((id) => !gone.includes(id)));
    setNotice(gone.length === 1 ? "Uma comanda desta conta foi fechada em outro lugar e saiu da conta." : `${gone.length} comandas desta conta foram fechadas em outro lugar e saíram da conta.`);
  }, [openComandas, ids]);

  useEffect(() => {
    if (!undoAsk) return;
    const t = setTimeout(() => setUndoAsk(false), 4000);
    return () => clearTimeout(t);
  }, [undoAsk]);
  useEffect(() => {
    if (!confirmExit) return;
    const t = setTimeout(() => setConfirmExit(false), 3500);
    return () => clearTimeout(t);
  }, [confirmExit]);

  const selected = useMemo(() => ids.map((id) => openComandas.find((c) => c.id === id)).filter((c): c is Comanda => !!c), [ids, openComandas]);
  const loading = !rules || selected.some((c) => !orders[c.id]);
  const multi = selected.length > 1;

  const billComandas: BillComanda[] = useMemo(
    () => selected.map((c) => ({ id: c.id, number: c.number, table: c.table, openedAt: c.openedAt ?? Date.now(), lines: billLinesFromOrders(orders[c.id] ?? []) })),
    [selected, orders],
  );
  // Combos que juntam sozinhos: os do cadastro marcados para isso (e os antigos de Regras)
  const billRules = useMemo(() => (rules ? { ...rules, combos: combos.filter((c) => c.active) } : null), [rules, combos]);
  const bill = useMemo(() => (billRules ? computeBill(billComandas, billRules, adjustments, options) : null), [billComandas, billRules, adjustments, options]);
  const comboChoices = useMemo(
    () => (rules ? manualComboChoices(withAddedLines(billComandas, options.addedLines ?? []), rules, adjustments, options.manualCombos ?? []) : { lines: [], entradas: [] }),
    [billComandas, rules, adjustments, options.manualCombos, options.addedLines],
  );
  // Combo montado na mão que não fecha mais (item saiu da conta, ganhou desconto...): sai, com aviso
  useEffect(() => {
    if (!bill || loading || !options.manualCombos?.length) return;
    const lost = options.manualCombos.filter((m) => !bill.rows.some((r) => r.manual && r.comboId === m.id));
    if (!lost.length) return;
    setOptions((o) => ({ ...o, manualCombos: (o.manualCombos ?? []).filter((m) => !lost.includes(m)) }));
    addAlert(`Combo desfeito: ${lost.map((m) => m.combo.name).join(", ")} (um item mudou na conta).`);
  }, [bill, loading, options.manualCombos, addAlert]);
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
  const shares: SplitShare[] = useMemo(() => {
    if (!bill) return [];
    if (mode === "igual") return splitEqual(bill.totalCents, people).map((cents, i) => ({ label: `Pessoa ${i + 1}`, cents }));
    if (mode === "comanda") return splitByComanda(bill, selectedIds, liveMoves).map((cents, i) => ({ label: `Comanda ${selected[i]?.number ?? i + 1}`, cents }));
    if (mode === "itens") return splitByOwners(bill, owners, people).map((cents, i) => ({ label: `Pessoa ${i + 1}`, cents }));
    return [];
  }, [bill, mode, people, owners, selectedIds, selected, liveMoves]);

  const paid = paidCents(payments);
  const total = bill?.totalCents ?? 0;
  const remaining = Math.max(0, total - paid);
  const overpaid = Math.max(0, paid - total);
  // Conta impressa fica salva sozinha: sair não perde nada
  const dirty = !pendingId && (adjustments.length > 0 || payments.length > 0 || (options.addedLines?.length ?? 0) > 0);
  const addLine = (l: Omit<AddedLine, "id">) => {
    if ((options.addedLines?.length ?? 0) >= MAX_ADDED_LINES) return addAlert(`No máximo ${MAX_ADDED_LINES} itens postos no fechamento.`);
    setOptions((o) => ({ ...o, addedLines: [...(o.addedLines ?? []), { ...l, id: newId() }] }));
  };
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
  const canFinish = !!bill && !loading && selected.length > 0 && paid === total && busy === null;
  const printSector = findSector(sectors, rules?.billSector) ?? sectors[0] ?? "Bar";
  const numberOf = (comandaId: string | null) => (multi && comandaId ? (selected.find((c) => c.id === comandaId)?.number ?? null) : null);

  const printRows = (withPayments: boolean) =>
    bill ? billPrintRows(printableFromBill(bill), { serviceOn: options.service, shares: mode === "livre" ? undefined : shares, payments: withPayments ? payments : undefined }) : [];

  // ── Conta impressa: salva ao imprimir; depois, cada mudança grava sozinha ──
  const pendingState = () => ({
    comandaIds: selected.map((c) => c.id),
    numbers: selected.map((c) => c.number),
    tables: [...new Set(selected.map((c) => c.table))],
    options,
    adjustments,
    split: { mode, people, owners: ownersToList(owners), moves: movesToList(liveMoves) },
    payments,
  });
  // Em montagem, a prévia (total e linhas) também vai: muda com pedido novo
  const draftSnapshot = () => (bill ? { ...splitSourceFrom(bill), byName: myName, orderCounts: Object.fromEntries(selected.map((c) => [c.id, orders[c.id]?.length ?? c.orderCount])) } : null);
  const stateJson = JSON.stringify([pendingState(), printed ? null : (draftSnapshot() ?? null)]);
  const lastSaved = useRef<string | null>(null);
  const saveNow = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!pendingId || !selected.length || closing.current || loading) return;
    if (lastSaved.current === null) {
      lastSaved.current = stateJson;
      return;
    }
    if (stateJson === lastSaved.current) return;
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
        setNotice("Não foi possível salvar as mudanças da conta impressa. Confira a internet.");
      });
    };
    saveNow.current = run;
    const t = setTimeout(run, 600);
    return () => clearTimeout(t);
    // pendingState lê o mesmo que stateJson
  }, [stateJson, pendingId]);
  // Saiu da tela antes de gravar: grava na saída
  useEffect(() => () => saveNow.current?.(), []);

  // Juntou comandas: a conta fica salva "em montagem" (o Ao vivo mostra juntas, o garçom vê a conta junta)
  const creatingDraft = useRef(false);
  useEffect(() => {
    if (pendingId || printed || closing.current || creatingDraft.current || loading || !bill || selected.length < 2) return;
    creatingDraft.current = true;
    const json = stateJson;
    services
      .saveDraftConta(
        pendingDocFrom({
          treino: selected.every((c) => c.treino),
          comandas: selected.map((c) => ({ id: c.id, number: c.number, table: c.table, orderCount: orders[c.id]?.length ?? c.orderCount })),
          options,
          adjustments,
          split: { mode, people, owners, moves: liveMoves },
          payments,
          bill,
          byName: myName,
        }),
      )
      .then((id) => {
        // O que mudou enquanto gravava sai na próxima gravação
        lastSaved.current = json;
        setPendingId(id);
      })
      .catch((e) => console.error("Erro ao guardar a conta junta:", e))
      .finally(() => (creatingDraft.current = false));
    // Só quando junta (ou termina de carregar); o resto grava pelo efeito acima
  }, [selected.length, pendingId, printed, loading, !!bill]);
  // Voltou a ser uma comanda só (sem imprimir): a conta em montagem some
  useEffect(() => {
    if (!pendingId || printed || selected.length !== 1 || closing.current) return;
    const id = pendingId;
    saveNow.current = null;
    lastSaved.current = null;
    setPendingId(null);
    services.deletePendingConta(id).catch((e) => console.error("Erro ao separar a conta:", e));
  }, [selected.length, pendingId, printed]);

  // Mudou desde a impressão: pedido novo (ou comanda juntada depois) e o total
  const changedSince = printed ? selected.filter((c) => !(c.id in printed.orderCounts) || (orders[c.id]?.length ?? c.orderCount) !== printed.orderCounts[c.id]).map((c) => c.number) : [];
  const totalChanged = !!printed && !!bill && !loading && bill.totalCents !== printed.totalCents;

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
    if (!bill || busy) return;
    setBusy("print");
    try {
      // Salva como conta impressa (aguardando pagamento) antes de imprimir
      const doc = pendingDocFrom({
        treino: selected.every((c) => c.treino),
        comandas: selected.map((c) => ({ id: c.id, number: c.number, table: c.table, orderCount: orders[c.id]?.length ?? c.orderCount })),
        options,
        adjustments,
        split: { mode, people, owners, moves: liveMoves },
        payments,
        bill,
        byName: myName,
      });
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
      await services.printConta({ sector: printSector, numbers: selected.map((c) => c.number), tables: selected.map((c) => c.table), rows: printRows(false) });
      addAlert(`Conta enviada para a impressora (${printSector}). Fica salva aguardando o pagamento.`);
    } catch (e) {
      console.error("Erro ao imprimir a conta:", e);
      addAlert("Não foi possível mandar a conta para a impressora.");
    } finally {
      setBusy(null);
    }
  }

  async function finish() {
    if (!bill || !rules || busy) return;
    if (loading) return setError("Ainda carregando os pedidos.");
    if (overpaid > 0) return setError(`Os pagamentos passam do total em ${formatBRL(overpaid)}. Tire um pagamento.`);
    if (remaining > 0) return setError(`Falta registrar ${formatBRL(remaining)} em pagamentos.`);
    const cpfBad = cpfProblem(cpf);
    if (cpfBad) {
      setCpfError(cpfBad);
      return setError(`CPF na nota: ${cpfBad.toLowerCase()}. Corrija ou apague.`);
    }
    setBusy("close");
    setError("");
    closing.current = true;
    try {
      const doc = contaDocFrom({
        bill,
        treino: selected.every((c) => c.treino),
        teste: canDiscount && teste,
        cpf,
        comandas: selected,
        // Dia de trabalho da comanda (fechar no dia seguinte não muda o dia da conta)
        workday: contaWorkday(selected, Date.now()),
        options,
        rules: billRules ?? rules,
        adjustments,
        split: { mode, shares: mode === "livre" ? [] : shares },
        payments,
        closedBy: "",
        closedByName: "",
      });
      const contaId = await services.closeConta({ comandas: selected.map((c) => ({ ...c, orderCount: orders[c.id]?.length ?? c.orderCount })), doc, pendingId });
      // A divisão da mesa destas comandas já não serve (se falhar, só fica sobrando)
      for (const t of tableSplits) void services.deleteTableSplit(t.id).catch((e) => console.error("Erro ao apagar a divisão da mesa:", e));
      if (printOnClose) {
        await services
          .printConta({ sector: printSector, numbers: selected.map((c) => c.number), tables: selected.map((c) => c.table), rows: printRows(true), contaId })
          .catch((e) => {
            console.error("Erro ao imprimir a conta fechada:", e);
            addAlert("A conta fechou, mas a impressão falhou. Dá para reimprimir na aba Contas.");
          });
      }
      addAlert(canDiscount && teste ? `Conta de teste fechada: ${formatBRL(bill.totalCents)} (fora das estatísticas).` : `Conta fechada: ${formatBRL(bill.totalCents)}.`);
      onClose();
    } catch (e) {
      console.error("Erro ao fechar a conta:", e);
      closing.current = false;
      setError(errorText(e));
      setBusy(null);
    }
  }

  function addComanda() {
    const parsed = parseComandaInput(join);
    if (!parsed) return setJoinError("Digite o número da comanda.");
    const c = openComandas.find((x) => x.number === parsed.number);
    if (!c) {
      // Enter de novo no mesmo número: abre só com a entrada
      if (emptyOffer === parsed.number) return void openEmpty(parsed.number);
      setEmptyOffer(parsed.number);
      return setJoinError(`A comanda ${parsed.number} não está aberta (não pediu nada).`);
    }
    if (ids.includes(c.id)) return setJoinError(`A comanda ${c.number} já está na conta.`);
    if (ids.length >= MAX_COMANDAS_PER_CONTA) return setJoinError(`No máximo ${MAX_COMANDAS_PER_CONTA} comandas numa conta.`);
    if (!sameWorkday([...selected, c]) && c.openedAt !== null)
      return setJoinError(`A comanda ${c.number} é de ${dayLabel(workdayDate(c.openedAt))}: não junta com comandas de outro dia.`);
    setIds((list) => [...list, c.id]);
    setJoin("");
    setJoinError("");
  }

  async function openEmpty(number: number) {
    if (openingEmpty) return;
    if (ids.length >= MAX_COMANDAS_PER_CONTA) return setJoinError(`No máximo ${MAX_COMANDAS_PER_CONTA} comandas numa conta.`);
    if (!sameWorkday([...selected, { number, openedAt: Date.now() }])) return setJoinError("Esta conta é de outro dia: não dá para juntar uma comanda aberta agora.");
    setOpeningEmpty(true);
    try {
      const id = await services.openEmptyComanda({ number, table: selected[0]?.table ?? first.table });
      if (ids.includes(id)) return setJoinError(`A comanda ${number} já está na conta.`);
      setIds((list) => [...list, id]);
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

  function applyTableSplit(split: TableSplit) {
    if (!payMethods) return;
    const r = importTableSplit(
      split,
      payMethods,
      selected.map((c) => ({ id: c.id, number: c.number })),
      newId,
    );
    setMode(r.mode === "comanda" && selected.length < 2 ? "livre" : r.mode);
    setPeople(Math.max(2, r.people));
    setOwners(r.owners);
    setMoves(r.moves);
    setPayments(r.payments);
    setError("");
    if (r.unmatched.length)
      addAlert(
        `Sem forma de pagamento ativa no Caixa para ${[...new Set(r.unmatched.map((u) => CASH_KINDS.find((k) => k.id === u.kind)?.label ?? u.kind))].join(", ")}: lance na mão (${r.unmatched.map((u) => `${formatBRL(u.amountCents)} de ${u.person}`).join("; ")}).`,
      );
  }

  function joinNumber(number: number) {
    const c = openComandas.find((x) => x.number === number);
    if (!c) return void openEmpty(number);
    if (ids.includes(c.id)) return;
    if (ids.length >= MAX_COMANDAS_PER_CONTA) return addAlert(`No máximo ${MAX_COMANDAS_PER_CONTA} comandas numa conta.`);
    if (!sameWorkday([...selected, c]) && c.openedAt !== null) return addAlert(`A comanda ${c.number} é de ${dayLabel(workdayDate(c.openedAt))}: não junta com comandas de outro dia.`);
    setIds((list) => [...list, c.id]);
  }

  function removeComanda(id: string) {
    const lineIds = new Set(billLinesFromOrders(orders[id] ?? []).map((l) => l.id));
    setAdjustments((list) => list.filter((a) => !(a.target.kind === "entrada" && a.target.comandaId === id) && !(a.target.kind === "linha" && lineIds.has(a.target.lineId))));
    setIds((list) => list.filter((x) => x !== id));
    setMode((m) => (m === "comanda" && ids.length <= 2 ? "livre" : m));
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

  // Esc (fixo) sai, com a tela por cima (gaveta aberta: Esc fecha a gaveta); Tab fica na tela
  const layer = useContext(LayerContext);
  useLayerKeys(layer, box, () => {
    if (dirty && !confirmExit) return setConfirmExit(true);
    onClose();
  });
  const free = !editing && !building && !adding;
  useShortcut("fechar.adicionar", () => setAdding(true), free && !!bill);
  useShortcut("fechar.fechar", () => void finish(), free);
  useShortcut("fechar.juntar", () => joinRef.current?.focus(), free);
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
  const joinKey = useShortcutLabel("fechar.juntar");
  const printKey = useShortcutLabel("fechar.imprimir");
  const finishKey = useShortcutLabel("fechar.fechar");

  const freeUnits = (lineId: string | null) => (bill?.rows ?? []).filter((r) => r.lineId === lineId && !r.adjustment).reduce((s, r) => s + r.qty, 0);

  return (
    <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="close-title" className="fixed inset-0 z-50 flex flex-col bg-primary-black outline-none">
      <header className="shrink-0 border-b border-primary-gold/15 bg-[#120f0c] px-3 py-2.5 sm:px-5">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2">
          <LuReceiptText size={20} className="text-primary-gold/70" aria-hidden />
          <h1 id="close-title" className="text-lg font-semibold text-primary-gold">
            Fechar conta
          </h1>
          <ul className="flex flex-wrap items-center gap-1.5" aria-label="Comandas na conta">
            {selected.map((c) => (
              <li key={c.id} className="flex h-9 items-center gap-1.5 rounded-lg border border-primary-gold/25 bg-secondary-black/70 pl-2.5 pr-1 text-sm">
                <span className="font-mono font-bold text-primary-gold">{c.number}</span>
                <span className="text-xs text-primary-gold/50">mesa {c.table}</span>
                {selected.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => removeComanda(c.id)}
                    aria-label={`Tirar a comanda ${c.number} da conta`}
                    className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-primary-gold/45 hover:bg-invalid-color/10 hover:text-invalid-color"
                  >
                    <LuX size={13} />
                  </button>
                ) : (
                  <span className="w-1" />
                )}
              </li>
            ))}
          </ul>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              addComanda();
            }}
            className="flex h-9 items-center gap-1 rounded-lg border border-dashed border-primary-gold/30 pl-2 pr-1 focus-within:border-primary-gold"
          >
            <LuPlus size={14} className="text-primary-gold/50" aria-hidden />
            <input
              ref={joinRef}
              value={join}
              onChange={(e) => {
                setJoin(e.target.value.replace(/[^\d.,]/g, ""));
                setJoinError("");
                setEmptyOffer(null);
              }}
              inputMode="numeric"
              autoComplete="off"
              placeholder="Juntar comanda"
              aria-label="Juntar outra comanda (número)"
              className="w-28 bg-transparent text-sm text-primary-gold outline-none placeholder:text-primary-gold/35"
            />
            <kbd className="hidden rounded border border-primary-gold/20 px-1 text-[10px] text-primary-gold/40 lg:inline">{joinKey}</kbd>
          </form>
          {onSeparate && selected.length > 1 && !payments.length && (
            <button
              type="button"
              onClick={() => onSeparate(selected)}
              title="Cada comanda ganha o número da conta em que vai pagar"
              className="flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-primary-gold/25 px-2.5 text-xs font-semibold text-primary-gold/75 transition-colors hover:border-primary-gold hover:text-primary-gold"
            >
              <LuUnlink size={13} aria-hidden /> Separar em contas
            </button>
          )}
          <button
            type="button"
            onClick={() => (dirty && !confirmExit ? setConfirmExit(true) : onClose())}
            className={`ml-auto flex h-9 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-sm transition-colors ${
              confirmExit ? "bg-invalid-color/15 font-semibold text-invalid-color" : "text-primary-gold/60 hover:text-primary-gold"
            }`}
          >
            {confirmExit ? "Sair sem fechar? Esc de novo" : "Sair"} <kbd className="hidden rounded border border-current/30 px-1 text-[10px] opacity-60 sm:inline">Esc</kbd>
          </button>
        </div>
        {printed && (
          <div className="mx-auto mt-2 flex max-w-6xl flex-col gap-1.5">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-primary-gold/70">
              <span className="rounded bg-amber-300/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-widest text-amber-200">Conta impressa</span>
              {printed.at ? `às ${new Date(printed.at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : ""}
              {printed.byName && ` por ${printed.byName}`} · aguardando pagamento ({formatBRL(printed.totalCents)}). Mudanças aqui ficam salvas.
              <button
                type="button"
                onClick={() => void undoPrinted()}
                className={`cursor-pointer rounded px-1.5 py-0.5 underline-offset-2 hover:underline ${undoAsk ? "bg-invalid-color/15 font-semibold text-invalid-color" : "text-primary-gold/50"}`}
              >
                {undoAsk ? "Desfazer mesmo? (as comandas continuam abertas)" : "Desfazer conta impressa"}
              </button>
            </p>
            {(changedSince.length > 0 || totalChanged) && (
              <p role="alert" className="rounded-lg border border-orange-300/35 bg-orange-300/[0.07] px-2.5 py-1.5 text-xs text-orange-200">
                Mudou desde a impressão
                {changedSince.length > 0 && `: pedido novo na ${changedSince.length === 1 ? "comanda" : "comandas"} ${changedSince.join(", ")}`}
                {totalChanged && bill && ` (impressa: ${formatBRL(printed.totalCents)} · agora: ${formatBRL(bill.totalCents)})`}. Imprima de novo antes de cobrar ({printKey}).
              </p>
            )}
          </div>
        )}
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
                Juntar a {emptyOffer} só com a entrada <span className="font-normal text-primary-gold/50">(Enter)</span>
              </button>
            )}
          </div>
        )}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {!selected.length ? (
          <div className="mx-auto flex max-w-md flex-col items-center gap-3 px-4 py-16 text-center text-sm text-primary-gold/60">
            Esta conta não tem mais comandas abertas.
            <button type="button" onClick={onClose} className="h-10 cursor-pointer rounded-lg border border-primary-gold/30 px-4 text-primary-gold">
              Voltar
            </button>
          </div>
        ) : (
          <div className="mx-auto grid max-w-6xl gap-4 p-3 sm:p-5 lg:grid-cols-[minmax(0,1fr)_380px]">
            <div className="flex min-w-0 flex-col gap-3">
              {(ordersFailed || rulesFailed) && (
                <p className="rounded-xl border border-orange-300/30 px-3 py-2 text-xs text-orange-200">
                  {rulesFailed ? "Não foi possível ler as regras do fechamento." : "Não foi possível ler os pedidos."} Confira a internet e se as regras do banco foram publicadas.
                </p>
              )}
              {loading || !bill ? (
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
                  onRestoreCombo={(id) => setOptions((o) => ({ ...o, skipCombos: (o.skipCombos ?? []).filter((x) => x !== id) }))}
                  consumoOn={options.consumo !== false}
                  onToggleConsumo={() => setOptions((o) => ({ ...o, consumo: o.consumo === false }))}
                  onContaDiscount={() => setEditing({ kind: "conta" })}
                  onRemoveContaAdjustment={(id) => setAdjustments((list) => list.filter((a) => a.id !== id))}
                  onAddToBill={() => setAdding(true)}
                  onRemoveAdded={removeAdded}
                  templates={templates}
                  onToggleTemplate={toggleTemplate}
                />
              )}
              {!canDiscount && <p className="text-[11px] text-primary-gold/40">Desconto, cortesia e cancelar item: só quem tem a permissão &ldquo;Dar desconto e cortesia&rdquo;.</p>}
            </div>

            <div className="flex flex-col gap-3">
              {tableSplits.length > 0 && (
                <TableSplitBanner
                  splits={tableSplits}
                  comandas={selected.map((c) => ({ id: c.id, number: c.number }))}
                  billTotal={bill?.totalCents ?? null}
                  ready={!!bill && !!payMethods && !loading}
                  hasPayments={payments.length > 0}
                  onUse={applyTableSplit}
                  onJoin={joinNumber}
                  joining={openingEmpty}
                />
              )}
              {bill && payMethods ? (
                <PaymentArea
                  ref={amountRef}
                  bill={bill}
                  methods={payMethods}
                  mode={mode}
                  onMode={setMode}
                  people={people}
                  onPeople={setPeople}
                  owners={owners}
                  onOwners={setOwners}
                  comandas={selected.map((c) => ({ id: c.id, number: c.number }))}
                  moves={liveMoves}
                  onMoves={setMoves}
                  shares={shares}
                  payments={payments}
                  remaining={remaining}
                  comandaCount={selected.length}
                  onAdd={(p) => {
                    setPayments((list) => [...list, p]);
                    setError("");
                  }}
                  onRemove={(id) => setPayments((list) => list.filter((p) => p.id !== id))}
                />
              ) : (
                <div className="h-40 animate-pulse rounded-2xl bg-primary-gold/5" />
              )}
              <div className="flex flex-col gap-1.5 rounded-2xl border border-primary-gold/12 bg-secondary-black/40 px-3.5 py-3">
                <label htmlFor="close-cpf" className="flex items-baseline justify-between gap-2 text-sm font-semibold text-primary-gold/85">
                  CPF na nota <span className="text-[11px] font-normal text-primary-gold/40">opcional</span>
                </label>
                <input
                  id="close-cpf"
                  value={cpf}
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="000.000.000-00"
                  aria-invalid={!!cpfError}
                  aria-describedby="close-cpf-hint"
                  onChange={(e) => {
                    setCpf(maskCpf(e.target.value));
                    setCpfError("");
                  }}
                  onBlur={() => setCpfError(cpfProblem(cpf) ?? "")}
                  className={`h-10 rounded-lg border bg-secondary-black px-3 font-mono text-base tabular-nums text-primary-gold outline-none placeholder:text-primary-gold/25 sm:text-sm ${cpfError ? "border-orange-300/70" : "border-primary-gold/25 focus:border-primary-gold"}`}
                />
                <p id="close-cpf-hint" className={`text-[11px] ${cpfError ? "text-orange-300" : cpf && !cpfProblem(cpf) ? "text-emerald-300/80" : "text-primary-gold/40"}`}>
                  {cpfError || (cpf && !cpfProblem(cpf) ? "CPF certo. Sai no Resumo do dia (aba Contas)." : "Se o cliente pedir. Dá para pôr depois, na aba Contas.")}
                </p>
              </div>
              {methodsFallback && (
                <p className="text-[11px] leading-relaxed text-orange-200/80">Formas de pagamento do Caixa indisponíveis: usando a lista padrão. Publique as regras do banco para usar as do Caixa.</p>
              )}
            </div>
          </div>
        )}
      </div>

      {selected.length > 0 && (
        <footer className="shrink-0 border-t border-primary-gold/15 bg-[#120f0c] px-3 pt-2.5 sm:px-5" style={{ paddingBottom: "max(0.625rem, env(safe-area-inset-bottom))" }}>
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-2">
            <div className="flex flex-col leading-tight">
              <span className="text-xl font-bold text-primary-gold tabular-nums">{formatBRL(total)}</span>
              <span className={`text-xs tabular-nums ${overpaid ? "text-orange-300" : remaining === 0 ? "text-emerald-300" : "text-primary-gold/55"}`}>
                {overpaid ? `Pago a mais: ${formatBRL(overpaid)}` : remaining === 0 ? "Tudo pago" : `Falta ${formatBRL(remaining)}`}
              </span>
            </div>
            {error && (
              <p role="alert" className="order-last basis-full text-sm text-orange-300 sm:order-none sm:basis-auto sm:flex-1">
                {error}
              </p>
            )}
            {/* Celular: total e "Fechar conta" na primeira linha; imprimir embaixo */}
            <div className="order-2 flex basis-full items-center gap-2 sm:order-none sm:ml-auto sm:basis-auto">
              <button
                type="button"
                disabled={!bill || loading || busy !== null}
                onClick={() => void print()}
                className="flex h-11 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl border border-primary-gold/30 px-3 text-sm text-primary-gold/85 transition-colors hover:border-primary-gold disabled:opacity-40"
              >
                {busy === "print" ? <LuLoaderCircle size={15} className="animate-spin" /> : <LuPrinter size={15} />}{" "}
                <span className="sm:hidden">{printed ? "Reimprimir" : "Imprimir"}</span>
                <span className="hidden sm:inline">{printed ? "Imprimir de novo" : "Imprimir conta"}</span>
                <kbd className="hidden rounded border border-primary-gold/20 px-1 text-[10px] text-primary-gold/40 lg:inline">{printKey}</kbd>
              </button>
              <label className="flex h-11 cursor-pointer items-center gap-2 whitespace-nowrap px-1 text-xs text-primary-gold/65">
                <input type="checkbox" checked={printOnClose} onChange={(e) => setPrintOnClose(e.target.checked)} className="h-4 w-4 accent-[#e6c56b]" />
                Imprimir ao fechar
              </label>
              {canDiscount && (
                <label title="Fica fora das estatísticas e do total do dia; dá para apagar depois na aba Contas" className="flex h-11 cursor-pointer items-center gap-2 whitespace-nowrap px-1 text-xs text-primary-gold/45">
                  <input type="checkbox" checked={teste} onChange={(e) => setTeste(e.target.checked)} className="h-4 w-4 accent-[#e6c56b]" />
                  Teste
                </label>
              )}
            </div>
            <button
              type="button"
              disabled={!canFinish}
              onClick={() => void finish()}
              className="order-1 ml-auto flex h-11 cursor-pointer items-center gap-2 rounded-xl bg-gradient-to-b from-[#f0d382] to-primary-gold px-5 text-sm font-semibold text-primary-black shadow-[0_10px_26px_-12px_rgba(230,197,107,0.6)] transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-40 sm:order-none sm:ml-0"
            >
              {busy === "close" ? <LuLoaderCircle size={15} className="animate-spin" /> : null}
              Fechar conta <span className="hidden font-normal opacity-60 sm:inline">{finishKey}</span>
            </button>
          </div>
        </footer>
      )}

      {adding && (
        <AddToBill menu={menu} comandas={selected.map((c) => ({ id: c.id, number: c.number }))} byName={myName} onAdd={addLine} onClose={() => setAdding(false)} />
      )}
      {building && bill && (
        <ComboBuilder combos={combos} choices={comboChoices} multi={multi} onApply={buildCombo} onClose={() => setBuilding(false)} />
      )}
      {editing && bill && (
        <AdjustSheet
          title={editing.kind === "conta" ? "Desconto na conta toda" : `${editing.row.qty}x ${editing.row.label}`}
          subtitle={editing.kind === "conta" ? `Subtotal ${formatBRL(bill.subtotalCents)}` : editing.kind === "entrada" ? "Entrada (ex.: aniversariante não paga)" : `${formatBRL(editing.row.grossCents / editing.row.qty)} cada`}
          kind={editing.kind}
          unitCents={editing.kind === "conta" ? bill.subtotalCents - bill.contaDiscountCents : editing.kind === "entrada" ? editing.row.grossCents : editing.row.grossCents / editing.row.qty}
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
    </div>
  );
}
