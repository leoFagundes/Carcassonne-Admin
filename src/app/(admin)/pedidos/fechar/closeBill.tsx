"use client";

/**
 * Fechar a conta (Pedidos → Ao vivo), em tela cheia por cima da página: a conta
 * já com entrada, combos automáticos, desconto por consumo e serviço; juntar
 * comandas; ajustes do gerente; dividir; pagamentos; imprimir e fechar.
 * Teclado: Esc sai (duas vezes se já tem ajuste ou pagamento). Atalhos que dá
 * para trocar (ajuda: "?"): Alt+J juntar comanda; Alt+S serviço; Alt+C combos;
 * Alt+O desconto na conta (Alt+D é do navegador); Alt+V valor do pagamento;
 * Alt+P imprimir a conta; Ctrl+Enter fechar.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { LuLoaderCircle, LuPlus, LuPrinter, LuReceiptText, LuX } from "react-icons/lu";
import { useAlert } from "@/contexts/alertProvider";
import { DEFAULT_METHODS } from "@/caixa/defaults";
import type { CashMethod } from "@/caixa/types";
import { billLinesFromOrders, computeBill, splitByOwners, splitEqual, type AdjustMode, type Adjustment, type BillComanda, type BillRow } from "@/pedidos/bill";
import type { ClosingRules } from "@/pedidos/closingRules";
import { contaWorkday, dayLabel, sameWorkday, workdayDate } from "@/pedidos/workday";
import { findSector } from "@/pedidos/config";
import { billPrintRows, contaDocFrom, MAX_COMANDAS_PER_CONTA, paidCents, printableFromBill, type Payment, type SplitMode, type SplitShare } from "@/pedidos/contas";
import { parseComandaInput, type Comanda, type ComandaOrder } from "@/pedidos/orders";
import { formatBRL } from "@/rental/money";
import type { subscribeComandaOrders } from "@/services/repositories/ComandaRepository";
import type { closeConta, printConta, subscribeClosingRules, subscribePaymentMethods } from "@/services/repositories/ContaRepository";
import AdjustSheet from "./adjustSheet";
import BillLines from "./billLines";
import PaymentsPanel from "./paymentsPanel";
import SplitPanel from "./splitPanel";
import { useShortcut, useShortcutLabel } from "../shortcuts";

/** O que a tela usa do banco (a página passa o de verdade). */
export type CloseServices = {
  subscribeComandaOrders: typeof subscribeComandaOrders;
  subscribeClosingRules: typeof subscribeClosingRules;
  subscribePaymentMethods: typeof subscribePaymentMethods;
  closeConta: typeof closeConta;
  printConta: typeof printConta;
};

type Props = {
  first: Comanda;
  /** Comandas abertas, ao vivo (para juntar e para saber se alguma fechou em outro lugar). */
  openComandas: Comanda[];
  sectors: string[];
  services: CloseServices;
  canDiscount: boolean;
  /** Nome de quem está fechando (vai nos ajustes). */
  myName: string;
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

export default function CloseBill({ first, openComandas, sectors, services, canDiscount, myName, onClose }: Props) {
  const { addAlert } = useAlert();
  const [ids, setIds] = useState<string[]>([first.id]);
  const [orders, setOrders] = useState<Record<string, ComandaOrder[]>>({});
  const [ordersFailed, setOrdersFailed] = useState(false);
  const [rules, setRules] = useState<ClosingRules | null>(null);
  const [rulesFailed, setRulesFailed] = useState(false);
  const [methods, setMethods] = useState<CashMethod[] | null>(null);
  const [methodsFallback, setMethodsFallback] = useState(false);
  const [adjustments, setAdjustments] = useState<Adjustment[]>([]);
  const [options, setOptions] = useState({ service: true, autoCombos: true });
  const [mode, setMode] = useState<SplitMode>("livre");
  const [people, setPeople] = useState(2);
  const [owners, setOwners] = useState<Record<string, number[]>>({});
  const [payments, setPayments] = useState<Payment[]>([]);
  const [prefill, setPrefill] = useState<{ cents: number; person: string; nonce: number } | null>(null);
  const [printOnClose, setPrintOnClose] = useState(false);
  const [busy, setBusy] = useState<"print" | "close" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState<Editing>(null);
  const [join, setJoin] = useState("");
  const [joinError, setJoinError] = useState("");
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
  const bill = useMemo(() => (rules ? computeBill(billComandas, rules, adjustments, options) : null), [billComandas, rules, adjustments, options]);

  const shares: SplitShare[] = useMemo(() => {
    if (!bill) return [];
    if (mode === "igual") return splitEqual(bill.totalCents, people).map((cents, i) => ({ label: `Pessoa ${i + 1}`, cents }));
    if (mode === "comanda") return bill.byComanda.map((b) => ({ label: `Comanda ${b.number}`, cents: b.totalCents }));
    if (mode === "itens") return splitByOwners(bill, owners, people).map((cents, i) => ({ label: `Pessoa ${i + 1}`, cents }));
    return [];
  }, [bill, mode, people, owners]);

  const paid = paidCents(payments);
  const total = bill?.totalCents ?? 0;
  const remaining = Math.max(0, total - paid);
  const overpaid = Math.max(0, paid - total);
  const paidBy = useMemo(() => {
    const out: Record<string, number> = {};
    for (const p of payments) if (p.person) out[p.person] = (out[p.person] ?? 0) + p.amountCents;
    return out;
  }, [payments]);
  const dirty = adjustments.length > 0 || payments.length > 0;
  const canFinish = !!bill && !loading && selected.length > 0 && paid === total && busy === null;
  const printSector = findSector(sectors, rules?.billSector) ?? sectors[0] ?? "Bar";
  const numberOf = (comandaId: string | null) => (multi && comandaId ? (selected.find((c) => c.id === comandaId)?.number ?? null) : null);

  const printRows = (withPayments: boolean) =>
    bill ? billPrintRows(printableFromBill(bill), { serviceOn: options.service, shares: mode === "livre" ? undefined : shares, payments: withPayments ? payments : undefined }) : [];

  async function print() {
    if (!bill || busy) return;
    setBusy("print");
    try {
      await services.printConta({ sector: printSector, numbers: selected.map((c) => c.number), tables: selected.map((c) => c.table), rows: printRows(false) });
      addAlert(`Conta enviada para a impressora (${printSector}).`);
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
    setBusy("close");
    setError("");
    closing.current = true;
    try {
      const doc = contaDocFrom({
        bill,
        treino: selected.every((c) => c.treino),
        comandas: selected,
        // Dia de trabalho da comanda (fechar no dia seguinte não muda o dia da conta)
        workday: contaWorkday(selected, Date.now()),
        options,
        rules,
        adjustments,
        split: { mode, shares: mode === "livre" ? [] : shares },
        payments,
        closedBy: "",
        closedByName: "",
      });
      const contaId = await services.closeConta({ comandas: selected.map((c) => ({ ...c, orderCount: orders[c.id]?.length ?? c.orderCount })), doc });
      if (printOnClose) {
        await services
          .printConta({ sector: printSector, numbers: selected.map((c) => c.number), tables: selected.map((c) => c.table), rows: printRows(true), contaId })
          .catch((e) => {
            console.error("Erro ao imprimir a conta fechada:", e);
            addAlert("A conta fechou, mas a impressão falhou. Dá para reimprimir na aba Contas.");
          });
      }
      addAlert(`Conta fechada: ${formatBRL(bill.totalCents)}.`);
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
    if (!c) return setJoinError(`Nenhuma comanda aberta com o número ${parsed.number}.`);
    if (ids.includes(c.id)) return setJoinError(`A comanda ${c.number} já está na conta.`);
    if (ids.length >= MAX_COMANDAS_PER_CONTA) return setJoinError(`No máximo ${MAX_COMANDAS_PER_CONTA} comandas numa conta.`);
    if (!sameWorkday([...selected, c]) && c.openedAt !== null)
      return setJoinError(`A comanda ${c.number} é de ${dayLabel(workdayDate(c.openedAt))}: não junta com comandas de outro dia.`);
    setIds((list) => [...list, c.id]);
    setJoin("");
    setJoinError("");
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

  // Esc (fixo) sai; os atalhos valem fora das gavetas
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e: KeyboardEvent) => {
    if (editing || e.key !== "Escape") return;
    e.preventDefault();
    if (dirty && !confirmExit) return setConfirmExit(true);
    return onClose();
  };
  const free = !editing;
  useShortcut("fechar.fechar", () => void finish(), free);
  useShortcut("fechar.juntar", () => joinRef.current?.focus(), free);
  useShortcut("fechar.servico", () => setOptions((o) => ({ ...o, service: !o.service })), free);
  useShortcut("fechar.combos", () => setOptions((o) => ({ ...o, autoCombos: !o.autoCombos })), free);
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
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const freeUnits = (lineId: string | null) => (bill?.rows ?? []).filter((r) => r.lineId === lineId && !r.adjustment).reduce((s, r) => s + r.qty, 0);

  return (
    <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="close-title" className="fixed inset-0 z-50 flex flex-col bg-primary-black outline-none">
      <header className="shrink-0 border-b border-primary-gold/15 bg-[#120f0c] px-3 py-2.5 sm:px-5">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2">
          <LuReceiptText size={20} className="text-primary-gold/70" aria-hidden />
          <h1 id="close-title" className="text-lg font-semibold text-primary-gold">
            Fechar conta
          </h1>
          {selected.some((c) => c.treino) && <span className="rounded bg-sky-400/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-widest text-sky-300">treino</span>}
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
              }}
              inputMode="numeric"
              autoComplete="off"
              placeholder="Juntar comanda"
              aria-label="Juntar outra comanda (número)"
              className="w-28 bg-transparent text-sm text-primary-gold outline-none placeholder:text-primary-gold/35"
            />
            <kbd className="hidden rounded border border-primary-gold/20 px-1 text-[10px] text-primary-gold/40 lg:inline">{joinKey}</kbd>
          </form>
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
        {(joinError || notice) && (
          <p role="alert" className="mx-auto mt-1.5 max-w-6xl text-xs text-orange-300">
            {joinError || notice}
          </p>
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
                  hasCombos={!!rules?.combos.some((c) => c.active)}
                  onToggleCombos={() => setOptions((o) => ({ ...o, autoCombos: !o.autoCombos }))}
                  onContaDiscount={() => setEditing({ kind: "conta" })}
                  onRemoveContaAdjustment={(id) => setAdjustments((list) => list.filter((a) => a.id !== id))}
                />
              )}
              {!canDiscount && <p className="text-[11px] text-primary-gold/40">Desconto, cortesia e cancelar item: só quem tem a permissão &ldquo;Dar desconto e cortesia&rdquo;.</p>}
            </div>

            <div className="flex flex-col gap-3">
              {bill && (
                <SplitPanel
                  bill={bill}
                  mode={mode}
                  onMode={setMode}
                  people={people}
                  onPeople={setPeople}
                  owners={owners}
                  onOwners={setOwners}
                  shares={shares}
                  paidBy={paidBy}
                  onPay={(s) => setPrefill({ cents: s.cents, person: s.label, nonce: Date.now() })}
                  comandaCount={selected.length}
                />
              )}
              {methods ? (
                <PaymentsPanel
                  ref={amountRef}
                  methods={methods}
                  payments={payments}
                  remaining={remaining}
                  prefill={prefill}
                  onAdd={(p) => {
                    setPayments((list) => [...list, p]);
                    setError("");
                  }}
                  onRemove={(id) => setPayments((list) => list.filter((p) => p.id !== id))}
                />
              ) : (
                <div className="h-40 animate-pulse rounded-2xl bg-primary-gold/5" />
              )}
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
                className="flex h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-primary-gold/30 px-3 text-sm text-primary-gold/85 transition-colors hover:border-primary-gold disabled:opacity-40"
              >
                {busy === "print" ? <LuLoaderCircle size={15} className="animate-spin" /> : <LuPrinter size={15} />} Imprimir conta
                <kbd className="hidden rounded border border-primary-gold/20 px-1 text-[10px] text-primary-gold/40 lg:inline">{printKey}</kbd>
              </button>
              <label className="flex h-11 cursor-pointer items-center gap-2 px-1 text-xs text-primary-gold/65">
                <input type="checkbox" checked={printOnClose} onChange={(e) => setPrintOnClose(e.target.checked)} className="h-4 w-4 accent-[#e6c56b]" />
                Imprimir ao fechar
              </label>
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
